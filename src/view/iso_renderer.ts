import { Application, Container } from 'pixi.js';
import type { Vec2 } from '../core/types';
import { worldToScreen, screenToWorld } from '../core/iso_math';
import { ambientLight } from '../core/clock';
import type { Simulation } from '../sim/sim_loop';
import { viewLevel } from '../sim/entities/actor';
import { flashlightActive } from '../sim/entities/rest_and_light';
import { TextureBank } from './textures';
import { TileLayer } from './tile_layer';
import { ActorLayer } from './actor_layer';
import { CombatOverlay } from './combat_overlay';
import { HazardLayer } from './hazard_layer';
import { DebugOverlay } from './debug_overlay';
import { WeatherLayer } from './weather_layer';
import { computeCutaway, type Cutaway } from './cutaway';
import { makeSorted } from './depth_sorter';
import { voidColor } from './lighting_mask';

/**
 * PixiJS v8 application: camera (follow + zoom), the depth-sorted scene of
 * tiles and actors, multi-floor cutaway and overlays.
 */
export class IsoRenderer {
  readonly app = new Application();
  private bank!: TextureBank;
  private camera = new Container();
  private scene = new Container();
  private overlay = new Container();
  private combatLayer = new Container();
  private debugLayer = new Container();
  private tiles!: TileLayer;
  private actors!: ActorLayer;
  private combat: CombatOverlay | null = null;
  private hazards: HazardLayer | null = null;
  readonly debug = new DebugOverlay(this.debugLayer);
  private weather!: WeatherLayer;
  private cam: Vec2 = { x: 0, y: 0 };
  private rebuildKey = '';
  zoom = 1;
  cut: Cutaway = { active: false, level: 0, buildingId: 0, px: 0, py: 0 };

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
    makeSorted(this.scene);
    this.overlay.addChild(this.combatLayer, this.debugLayer);
    this.camera.addChild(this.scene, this.overlay);
    this.app.stage.addChild(this.camera);
    this.weather = new WeatherLayer(this.app.stage);
    this.tiles = new TileLayer(this.scene, this.bank);
    this.actors = new ActorLayer(this.scene);
  }

  get rendererName(): string {
    return this.app.renderer.name;
  }

  /** Bind (or re-bind after a load) a simulation. */
  bind(sim: Simulation): void {
    this.combat?.destroy();
    this.combat = new CombatOverlay(this.combatLayer, sim);
    this.hazards ??= new HazardLayer(this.combatLayer);
    const a = sim.state.player.actor;
    const p = worldToScreen(a.pos.x, a.pos.y, a.pos.z);
    this.cam = { x: p.x, y: p.y - 20 };
    this.rebuildKey = '';
  }

  /** Cursor (canvas CSS pixels) projected onto the world plane of floor `level`. */
  screenToWorldAt(cx: number, cy: number, level: number): Vec2 {
    const lx = (cx - this.camera.x) / this.zoom;
    const ly = (cy - this.camera.y) / this.zoom;
    return screenToWorld(lx, ly, level);
  }

  render(sim: Simulation, dt: number): void {
    const s = sim.state;
    const a = s.player.actor;
    const target = worldToScreen(a.pos.x, a.pos.y, a.pos.z);
    const k = 1 - Math.exp(-dt * 10);
    this.cam.x += (target.x - this.cam.x) * k;
    this.cam.y += (target.y - 20 - this.cam.y) * k;
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    this.camera.scale.set(this.zoom);
    this.camera.x = Math.round(w / 2 - this.cam.x * this.zoom);
    this.camera.y = Math.round(h / 2 - this.cam.y * this.zoom);

    const lvl = viewLevel(a);
    this.cut = computeCutaway(s.world, a.pos.x, a.pos.y, lvl);
    const ambient = ambientLight(s.clock);
    const margin = 96;
    const minSX = (0 - this.camera.x) / this.zoom - margin;
    const maxSX = (w - this.camera.x) / this.zoom + margin;
    const minSY = (0 - this.camera.y) / this.zoom - margin;
    const maxSY = (h - this.camera.y) / this.zoom + margin;
    const key = [
      sim.worldVersion, Math.floor(minSX / 128), Math.floor(minSY / 64), Math.floor(maxSX / 128), Math.floor(maxSY / 64),
      this.cut.active, this.cut.level, this.cut.buildingId, Math.round(ambient * 40),
      Math.floor(a.pos.x * 2), Math.floor(a.pos.y * 2),
      flashlightActive(s.player) ? Math.round(Math.atan2(a.facing.y, a.facing.x) * 12) : 'off',
    ].join('|');
    if (key !== this.rebuildKey) {
      this.rebuildKey = key;
      this.tiles.rebuild(s.world, {
        cut: this.cut, ambient,
        beam: flashlightActive(s.player) ? { x: a.pos.x, y: a.pos.y, z: lvl, fx: a.facing.x, fy: a.facing.y } : null,
        minSX: minSX - 128, maxSX: maxSX + 128, minSY: minSY - 64, maxSY: maxSY + 64,
      });
    }
    this.actors.update(sim, ambient, lvl);
    this.combat?.update(sim, dt);
    this.hazards?.update(sim, dt);
    this.debug.update(sim);
    this.weather.update(sim, dt, w, h);
  }

  destroy(): void {
    this.tiles.destroy();
    this.actors.destroy();
    this.combat?.destroy();
    this.debug.destroy();
    this.weather.destroy();
    this.bank.destroy();
    this.app.destroy(true, { children: true, texture: true });
  }
}
