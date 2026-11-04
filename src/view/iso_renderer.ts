import { Application, Container, UPDATE_PRIORITY } from 'pixi.js';
import { TileFlags, type Vec2, type Vec3 } from '../core/types';
import { screenToWorld } from '../core/iso_math';
import { ambientLight, getTimeOfDay } from '../core/clock';
import type { Simulation } from '../sim/sim_loop';
import { viewLevel } from '../sim/entities/actor';
import { flashlightActive, BEAM_CONE_DEG, BEAM_RANGE, FLASHLIGHT_LIGHT } from '../sim/entities/rest_and_light';
import { visionRange, VISION_CONE_DEG, AWARENESS_RADIUS } from '../sim/world/fov';
import { traitBonus } from '../sim/entities/skills_tracker';
import { headlightsActive } from '../sim/entities/vehicle_extras';
import { TextureBank } from './textures';
import { TileLayer, type LevelNodes } from './tile_layer';
import { ActorLayer } from './actor_layer';
import { CombatOverlay } from './combat_overlay';
import { BuildOverlay } from './build_overlay';
import { HazardLayer } from './hazard_layer';
import { WireLayer } from './wire_layer';
import { CropLayer } from './crop_layer';
import type { PlacingView } from './placement_mode';
import { DebugOverlay } from './debug_overlay';
import { computeCutaway, type Cutaway } from './cutaway';
import { makeSorted } from './depth_sorter';
import { voidColor } from './lighting_mask';
import { LightMap, bakeLightDiamond } from './light/light_map';
import { ShadowBank, sunBucket } from './light/shadows';
import { flickerFactor, gradeColor, lampLevel, sunShadow, visibleTint, type LightRig, type PointLight } from './light/light_math';
import { poweredLookup, powerSignature } from './light/power_lookup';
import { graffitiSource } from './graffiti_source';
import { FrameStats } from './frame_stats';
import { seasonPhase } from './art/flora';
import { FxLayer, type FxLevel } from './fx/fx_layer';
import { WeatherLayer } from './fx/weather_layer';
import { AtmosphereLayer } from './atmosphere_layer';
import { ScenePolish } from './scene_polish';
import { isIndoors } from '../sim/entities/body_temperature';
import { cameraToWorld, nextAngle, VIEW_ANGLE_NAMES, worldToRotatedScreen, type ViewAngle } from './view_rotation';

const LEVELS = 4, DEG = Math.PI / 180;
const MAX_FIRE_LIGHTS = 40;
const FIRE_LIGHT_RANGE = 40;

/**
 * PixiJS v8 application: camera (follow + zoom), one container per storey
 * (ground + light map + depth-sorted objects), multi-floor cutaway and overlays.
 */
export class IsoRenderer {
  readonly app = new Application();
  private bank!: TextureBank;
  private shadows!: ShadowBank;
  private camera = new Container();
  private scene = new Container();
  readonly overlay = new Container();
  private combatLayer = new Container();
  private debugLayer = new Container();
  private levels: LevelNodes[] = [];
  private tiles!: TileLayer;
  private actors!: ActorLayer;
  fx!: FxLayer;
  weather!: WeatherLayer;
  atmosphere!: AtmosphereLayer;
  private polish!: ScenePolish;
  private tileVersion = 0;
  private combat: CombatOverlay | null = null;
  private build: BuildOverlay | null = null;
  private hazards: HazardLayer | null = null;
  private wires: WireLayer | null = null;
  private crops: CropLayer | null = null;
  cursorWorld: Vec2 | null = null;
  /** Ghost of what the player is placing (set by PlacementMode each frame). */
  placing: PlacingView | null = null;
  readonly debug = new DebugOverlay(this.debugLayer);
  readonly stats = new FrameStats();
  private cam: Vec2 = { x: 0, y: 0 };
  private snapCam = false;
  private rebuildKey = '';
  private flicker = 1;
  private muzzleFlash: { x: number; y: number; z: number; t: number } | null = null;
  zoom = 1; viewAngle: ViewAngle = 0;
  freeCam: Vec3 | null = null; // photo mode's free camera target; null follows the player
  cut: Cutaway = { active: false, level: 0, buildingId: 0, px: 0, py: 0, pu: 0, pv: 0, nearBuildingId: 0, occluders: [] };

  get viewAngleName(): string { return VIEW_ANGLE_NAMES[this.viewAngle]; }

  rotate(delta: 1 | -1): void {
    this.viewAngle = nextAngle(this.viewAngle, delta);
    this.rebuildKey = '';
    this.snapCam = true;
  }

  async init(parent: HTMLElement): Promise<void> {
    await this.app.init({
      preference: 'webgpu',
      background: voidColor(),
      resizeTo: parent,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(2, globalThis.devicePixelRatio || 1),
    });
    parent.appendChild(this.app.canvas);
    this.bank = new TextureBank(this.app.renderer);
    this.bank.build();
    this.shadows = new ShadowBank(this.app.renderer);
    const diamond = bakeLightDiamond(this.app.renderer);
    const fxLevels: FxLevel[] = [];
    for (let z = 0; z < LEVELS; z++) {
      const root = new Container();
      const [ground, decals, objects, fx, additive] = [0, 1, 2, 3, 4].map(() => new Container());
      makeSorted(ground!);
      makeSorted(objects!);
      const light = new LightMap(this.app.renderer, diamond);
      root.addChild(ground!, decals!, light.sprite, objects!, fx!, additive!);
      this.scene.addChild(root);
      this.levels.push({ ground: ground!, objects: objects!, light });
      fxLevels.push({ fx: fx!, additive: additive!, decals: decals! });
    }
    this.fx = new FxLayer(this.app.renderer, fxLevels);
    this.weather = new WeatherLayer(this.app.renderer);
    this.atmosphere = new AtmosphereLayer(this.app.renderer);
    this.polish = new ScenePolish(this.app.renderer, this.bank, this.levels, fxLevels);
    this.overlay.addChild(this.combatLayer, this.debugLayer);
    this.camera.addChild(this.scene, this.overlay);
    this.app.stage.addChild(this.camera, this.weather.root, this.atmosphere.root);
    this.tiles = new TileLayer(this.levels, this.bank, this.shadows);
    this.actors = new ActorLayer((lvl) => (this.levels[Math.max(0, Math.min(LEVELS - 1, lvl))] as LevelNodes).objects);
    this.app.ticker.add(() => this.stats.endFrame(), undefined, UPDATE_PRIORITY.UTILITY);
  }

  get rendererName(): string { return this.app.renderer.name; }

  perfLine(): string {
    const lightBytes = this.levels.reduce((n, l) => n + l.light.bytes, 0);
    const mb = (this.bank.bytes + this.shadows.bytes + lightBytes) / (1024 * 1024);
    return `${this.stats.line()} · tex ${mb.toFixed(1)} MB (${this.bank.count}) · sprites ${this.tiles.spriteCount} · frames ${this.actors.art.size} · fx ${this.fx.particles.list.length}/${this.fx.decalCount} · ${this.weather.mode} · view ${this.viewAngleName}`;
  }

  bind(sim: Simulation): void {
    this.combat?.destroy();
    this.combat = new CombatOverlay(this.combatLayer, sim);
    this.build ??= new BuildOverlay(this.combatLayer);
    this.fx.bind(sim);
    this.hazards ??= new HazardLayer(this.combatLayer, (lvl) => (this.levels[lvl] as LevelNodes).objects);
    this.wires ??= new WireLayer(this.combatLayer);
    this.crops ??= new CropLayer((lvl) => (this.levels[lvl] as LevelNodes).objects);
    sim.bus.on('SHOT_FIRED', (e) => {
      this.muzzleFlash = { x: e.origin.x, y: e.origin.y, z: e.origin.z, t: 0.08 };
      this.rebuildKey = '';
    });
    const a = sim.state.player.actor;
    const p = worldToRotatedScreen(a.pos.x, a.pos.y, a.pos.z, this.viewAngle);
    this.cam = { x: p.x, y: p.y - 20 };
    this.rebuildKey = '';
  }

  screenToWorldAt(cx: number, cy: number, level: number): Vec2 {
    const lx = (cx - this.camera.x) / this.zoom;
    const ly = (cy - this.camera.y) / this.zoom;
    const cam = screenToWorld(lx, ly, level);
    return cameraToWorld(cam.x, cam.y, this.viewAngle);
  }

  private rig(sim: Simulation, ambient: number, hour: number, lvl: number): LightRig {
    const p = sim.state.player;
    const a = p.actor;
    const inVeh = p.inVehicleId !== null ? sim.state.vehicles?.find((v) => v.id === p.inVehicleId) : null;
    const headlights = !!(inVeh && headlightsActive(inVeh));
    const on = flashlightActive(p) || headlights;
    const light = on ? Math.max(ambient, FLASHLIGHT_LIGHT) : ambient;
    const fx = headlights && inVeh ? Math.cos(inVeh.angle) : a.facing.x;
    const fy = headlights && inVeh ? Math.sin(inVeh.angle) : a.facing.y;
    const bx = headlights && inVeh ? inVeh.x : a.pos.x;
    const by = headlights && inVeh ? inVeh.y : a.pos.y;
    const pointLights: PointLight[] = [];
    // The nearest few dozen fires light the scene; a wildfire's far edge does not.
    let fireLights = 0;
    for (const f of sim.state.fires) {
      if (fireLights < MAX_FIRE_LIGHTS && f.z === lvl && Math.abs(f.x - a.pos.x) + Math.abs(f.y - a.pos.y) < FIRE_LIGHT_RANGE) {
        fireLights++;
        pointLights.push({ x: f.x + 0.5, y: f.y + 0.5, z: f.z, radius: 4.5, color: [1.0, 0.55, 0.18], intensity: 0.85 });
      }
    }
    for (const c of sim.state.env.campfires) {
      if (c.remaining > 0 && Math.round(c.z) === lvl) {
        pointLights.push({ x: c.x + 0.5, y: c.y + 0.5, z: c.z, radius: 5.5, color: [1.0, 0.62, 0.22], intensity: 0.9 });
      }
    }
    for (const g of sim.state.env.generators) {
      if (g.on && Math.round(g.z) === lvl) {
        pointLights.push({ x: g.x + 0.5, y: g.y + 0.5, z: g.z, radius: 3.5, color: [0.95, 0.9, 0.5], intensity: 0.6 });
      }
    }
    if (this.muzzleFlash && Math.round(this.muzzleFlash.z) === lvl) {
      pointLights.push({ x: this.muzzleFlash.x, y: this.muzzleFlash.y, z: this.muzzleFlash.z, radius: 6.0, color: [1.0, 0.95, 0.75], intensity: 1.2 * this.fx.flashScale });
    }
    return {
      ambient,
      lamp: lampLevel(ambient),
      grade: gradeColor(hour, ambient),
      eye: { x: bx, y: by, z: lvl, fx, fy },
      range: visionRange(light, traitBonus(p.skills, 'sightBonus')),
      coneHalf: (VISION_CONE_DEG / 2) * DEG,
      awareness: AWARENESS_RADIUS,
      beam: on ? { x: bx, y: by, z: lvl, fx, fy, range: headlights ? 20 : BEAM_RANGE, half: (headlights ? 40 : BEAM_CONE_DEG / 2) * DEG, intensity: headlights ? 1.0 : this.flicker } : null,
      pointLights: pointLights.length ? pointLights : undefined,
    };
  }

  render(sim: Simulation, dt: number): void {
    this.stats.beginFrame();
    if (this.muzzleFlash) {
      this.muzzleFlash.t -= dt;
      if (this.muzzleFlash.t <= 0) { this.muzzleFlash = null; this.rebuildKey = ''; }
    }
    const s = sim.state;
    const a = s.player.actor;
    const c = this.freeCam ?? a.pos, target = worldToRotatedScreen(c.x, c.y, c.z, this.viewAngle);
    if (this.snapCam) {
      this.cam.x = target.x;
      this.cam.y = target.y - 20;
      this.snapCam = false;
    } else {
      const k = 1 - Math.exp(-dt * 10);
      this.cam.x += (target.x - this.cam.x) * k;
      this.cam.y += (target.y - 20 - this.cam.y) * k;
    }
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    this.camera.scale.set(this.zoom);
    const shake = this.fx.shake.update(dt);
    this.camera.x = Math.round(w / 2 - this.cam.x * this.zoom + shake.x);
    this.camera.y = Math.round(h / 2 - this.cam.y * this.zoom + shake.y);

    const lvl = viewLevel(a);
    this.cut = computeCutaway(s.world, a.pos.x, a.pos.y, lvl, this.viewAngle);
    const ambient = ambientLight(s.clock);
    const hour = (s.clock.totalSeconds % 86400) / 3600;
    const on = flashlightActive(s.player);
    this.flicker = on ? flickerFactor(s.player.flashlightCharge, Math.random()) : 1;
    const rig = this.rig(sim, ambient, hour, lvl);
    const sun = sunShadow(hour, ambient);
    const phase = seasonPhase(getTimeOfDay(s.clock).day);
    const margin = 96;
    const minSX = (0 - this.camera.x) / this.zoom - margin;
    const maxSX = (w - this.camera.x) / this.zoom + margin;
    const minSY = (0 - this.camera.y) / this.zoom - margin;
    const maxSY = (h - this.camera.y) / this.zoom + margin;
    const key = [
      sim.worldVersion, s.fires.length, this.fx.holes.version, this.viewAngle, Math.floor(minSX / 128), Math.floor(minSY / 64), Math.floor(maxSX / 128), Math.floor(maxSY / 64),
      this.cut.active, this.cut.level, this.cut.buildingId, this.cut.occluders.join(','), Math.round(ambient * 40), Math.floor(hour * 4), phase,
      Math.floor(a.pos.x * 2), Math.floor(a.pos.y * 2), rig.lamp ? powerSignature(s) : '',
      on ? `${Math.round(Math.atan2(a.facing.y, a.facing.x) * 12)}:${this.flicker.toFixed(2)}` : 'off',
    ].join('|');
    const powered = poweredLookup(s, rig.lamp ?? 0);
    if (key !== this.rebuildKey) {
      this.rebuildKey = key;
      this.stats.beginRebuild();
      this.tiles.rebuild(s.world, {
        cut: this.cut, rig, sun, sunBucket: sunBucket(hour), angle: this.viewAngle, phase, powered, holes: this.fx.holes, marks: graffitiSource(s),
        minSX: minSX - 128, maxSX: maxSX + 128, minSY: minSY - 64, maxSY: maxSY + 64,
      });
      this.stats.endRebuild();
      this.tileVersion++;
    }
    const w0 = s.world;
    const lightAt = (x: number, y: number, z: number): number => {
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      const tz = Math.round(z);
      const interior = w0.has(tx, ty, tz, TileFlags.INTERIOR_TILE);
      return visibleTint(rig, x, y, tz, interior, interior && powered(tx, ty, tz));
    };
    this.actors.update(sim, lvl, sun, lightAt, this.viewAngle);
    this.fx.update(sim, dt, this.cut, this.tileVersion, lightAt, this.viewAngle);
    const env = s.env;
    this.weather.update(dt, w, h, isIndoors(s, s.player), ambient, env.living ? env.weather : null);
    this.polish.update(sim, dt, { rect: { minSX, maxSX, minSY, maxSY }, cut: this.cut, tileVersion: this.tileVersion, angle: this.viewAngle, phase, weather: this.weather });
    this.atmosphere.update(dt, w, h, s, ambient, hour);
    this.combat?.update(sim, dt, this.viewAngle);
    this.build?.update(sim, this.placing, this.viewAngle);
    this.hazards?.update(sim, dt, lvl, this.viewAngle, this.cut, this.tiles);
    this.wires?.update(sim, dt, lvl, this.viewAngle);
    this.crops?.update(sim, lvl, lightAt, this.viewAngle);
    this.debug.update(sim, this.viewAngle);
  }

  destroy(): void {
    this.tiles.destroy();
    this.actors.destroy();
    this.combat?.destroy();
    this.build?.destroy();
    this.debug.destroy();
    this.fx.destroy();
    this.weather.destroy(); this.polish.destroy();
    this.atmosphere.destroy();
    for (const l of this.levels) l.light.destroy();
    this.shadows.destroy();
    this.bank.destroy();
    this.app.destroy(true, { children: true, texture: true });
  }
}
