import { Container, Graphics } from 'pixi.js';
import { DepthLayer } from '../core/iso_math';
import type { Simulation } from '../sim/sim_loop';
import type { Actor } from '../sim/entities/actor';
import { viewLevel, isProne } from '../sim/entities/actor';
import type { Human } from '../sim/game_state';
import { ZOMBIES } from '../data/zombies_registry';
import { weaponOf } from '../data/items_registry';
import { burntVariant, furnitureDef, furnitureByKey } from '../data/furniture_registry';
import { VEHICLE_DRAWS, drawSedan } from './art/furniture_vehicles';
import type { VehicleState } from '../sim/entities/vehicle';
import { shade } from './color';
import { TileFlags } from '../core/types';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { shadowScreen, type Sun } from './light/shadows';
import { CharacterArt, LAYERS, type Layer } from './art/character_art';
import { weaponArtFor, type WeaponArt } from './art/weapon_art';
import { advancePhase, canonicalDir, dir8, selectPose, swingProgress, type PoseFrame } from './anim/pose';
import { charColor, humanLook, zombieLook, NPC_SHIRTS, PLAYER_SHIRT, type Appearance } from './anim/looks';
import { ATTACK_WINDUP } from '../sim/ai/zombie_modes';
import { ActorDecor, humanMarks, markedSkin, zombieMarks, type ActorMarks } from './actor_decor';
import { AnimalLayer } from './animal_layer';
import { rotateVector, rotatedDepthKey, worldToRotatedScreen, type ViewAngle } from './view_rotation';

const CARDINAL_SCREEN_ANGLES = [Math.atan2(16, 32), Math.atan2(16, -32), Math.atan2(-16, -32), Math.atan2(-16, 32)];

interface View {
  root: Container;
  body: Container;
  shadow: Graphics;
  wBack: Graphics;
  wFront: Graphics;
  parts: Record<Layer, Graphics>;
  extra: Graphics;
  deco: Container;
  look: Appearance;
  phase: number;
  lx: number;
  ly: number;
  swingDur: number;
}

export type ActorLight = (x: number, y: number, z: number) => number;

export class ActorLayer {
  private views = new Map<number, View>();
  private vehicleViews = new Map<number, { root: Container; gfx: Graphics }>();
  private seenThisFrame = new Set<number>();
  private seenVehiclesThisFrame = new Set<number>();
  readonly art = new CharacterArt();
  private readonly decor = new ActorDecor();
  private animals = new AnimalLayer((l) => this.containerFor(l));

  private world: WorldGrid | null = null;
  private sun: Sun = { dx: 0, dy: 0, len: 0, alpha: 0 };

  constructor(private containerFor: (level: number) => Container) {}

  private viewFor(a: Actor, look: () => Appearance): View {
    let v = this.views.get(a.id);
    if (!v) {
      const root = new Container();
      const body = new Container();
      const shadow = new Graphics(this.art.shadow);
      const mk = (): Graphics => new Graphics();
      const parts = Object.fromEntries(LAYERS.map((l) => [l, mk()])) as Record<Layer, Graphics>;
      const wBack = mk();
      const wFront = mk();
      body.addChild(wBack, ...LAYERS.map((l) => parts[l]), wFront);
      const extra = mk();
      root.addChild(shadow, body, extra);
      v = { root, body, shadow, wBack, wFront, parts, extra, deco: this.decor.make(body), look: look(), phase: 0, lx: a.pos.x, ly: a.pos.y, swingDur: 0 };
      this.views.set(a.id, v);
    }
    this.seenThisFrame.add(a.id);
    v.root.visible = true;
    return v;
  }

  update(sim: Simulation, viewLvl: number, sun: Sun, lightAt: ActorLight, angle: ViewAngle = 0): void {
    this.seenThisFrame.clear();
    this.seenVehiclesThisFrame.clear();
    const s = sim.state;
    this.world = s.world;
    this.sun = sun;
    const p = s.player;
    if (p.inVehicleId === null && !p.hiding) {
      this.drawHuman(p, humanLook(p.actor.id, PLAYER_SHIRT, null), lightAt, true, angle);
    }
    for (const n of s.npcs) {
      if (n.inVehicleId !== null || !this.shown(sim, n.actor, viewLvl)) continue;
      const style = NPC_SHIRTS[n.hostile ? 'HOSTILE_RAIDER' : n.archetype];
      this.drawHuman(n, humanLook(n.actor.id, style?.shirt ?? null, style?.marker ?? null), lightAt, false, angle);
    }
    for (const z of s.zombies) {
      if (!this.shown(sim, z.actor, viewLvl)) continue;
      const def = ZOMBIES[z.type];
      const v = this.viewFor(z.actor, () => zombieLook(z.actor.id, z.type, 0x9aa37e, z.outfit));
      const lunge = z.attackWindup > 0 ? 1 - z.attackWindup / ATTACK_WINDUP : -1;
      const pose = this.pose(v, z.actor, {
        zombie: true, crawler: def.permanentlyProne && !z.actor.dead, swing: -1, lunge,
        firearm: 'none', carrying: false, screaming: z.ai.mode === 'SCREAM',
      });
      this.paint(v, z.actor, pose, 'none', lightAt, angle, z.scorch ?? 0, zombieMarks(z, v.look));
      if (z.ai.mode === 'SCREAM') v.extra.circle(0, -48, 14).stroke({ width: 2, color: 0xffe066, alpha: 0.6 });
    }
    this.animals.update(sim, viewLvl, lightAt, angle);
    if (s.vehicles) {
      for (const v of s.vehicles) {
        if (Math.round(v.z) > viewLvl || !sim.isVisible(v.x, v.y, Math.round(v.z))) continue;
        this.drawVehicle(v, lightAt, angle);
      }
    }
    for (const [id, v] of this.views) {
      if (this.seenThisFrame.has(id)) continue;
      v.root.visible = false;
      if (!s.zombies.some((z) => z.actor.id === id) && !s.npcs.some((n) => n.actor.id === id) && s.player.actor.id !== id) {
        v.root.destroy({ children: true, context: false });
        this.views.delete(id);
      }
    }
    for (const [id, vv] of this.vehicleViews) {
      if (this.seenVehiclesThisFrame.has(id)) continue;
      vv.root.visible = false;
      if (!s.vehicles?.some((v) => v.id === id)) {
        vv.root.destroy({ children: true });
        this.vehicleViews.delete(id);
      }
    }
  }

  private drawVehicle(v: VehicleState, lightAt: ActorLight, angle: ViewAngle): void {
    let vv = this.vehicleViews.get(v.id);
    if (!vv) {
      const root = new Container();
      const gfx = new Graphics();
      root.addChild(gfx);
      const container = this.containerFor(Math.max(0, Math.min(3, Math.round(v.z))));
      container.addChild(root);
      vv = { root, gfx };
      this.vehicleViews.set(v.id, vv);
    }
    this.seenVehiclesThisFrame.add(v.id);
    vv.root.visible = true;

    const p = worldToRotatedScreen(v.x, v.y, v.z, angle);
    vv.root.x = p.x;
    vv.root.y = p.y;
    const frac = ((v.x - Math.floor(v.x)) + (v.y - Math.floor(v.y))) / 2;
    vv.root.zIndex = rotatedDepthKey(v.x, v.y, v.z, DepthLayer.FURNITURE, angle, frac);
    const container = this.containerFor(Math.max(0, Math.min(3, Math.round(v.z))));
    if (vv.root.parent !== container) container.addChild(vv.root);

    vv.gfx.clear();
    const model = v.type === 'POLICE_CRUISER' ? 'CAR_POLICE' : v.type === 'VAN' ? 'VAN' : (v.type === 'PICKUP' || v.type === 'ARMY_TRUCK') ? 'TRUCK' : 'CAR';
    const fKey = v.parts.body.condition <= 0 ? burntVariant(model).key : model;
    const def = furnitureByKey(fKey);
    const draw = VEHICLE_DRAWS[fKey] ?? drawSedan;
    const tint = lightAt(v.x, v.y, v.z);

    // Continuous 2.5D visual orientation matching car's exact heading
    const camDir = rotateVector(Math.cos(v.angle), Math.sin(v.angle), angle);
    const screenHeading = Math.atan2((camDir.u + camDir.v) * 16, (camDir.u - camDir.v) * 32);

    let bestK: ViewAngle = 0;
    let minDiff = Infinity;
    let bestDelta = 0;
    for (let k = 0; k < 4; k++) {
      const diff = Math.atan2(Math.sin(screenHeading - CARDINAL_SCREEN_ANGLES[k]!), Math.cos(screenHeading - CARDINAL_SCREEN_ANGLES[k]!));
      if (Math.abs(diff) < minDiff) { minDiff = Math.abs(diff); bestK = k as ViewAngle; bestDelta = diff; }
    }

    // Pivot around the vehicle's ground center (0, 16)
    vv.gfx.pivot.set(0, 16);
    vv.gfx.position.set(0, 0);
    vv.gfx.rotation = bestDelta;

    draw(vv.gfx, def, (col) => shade(col, ((tint >> 16) & 0xff) / 255), bestK);
    if (v.sirenOn) {
      const flash = Math.floor(Date.now() / 180) % 2 === 0;
      vv.gfx.circle(flash ? -4 : 4, -14, 5).fill({ color: flash ? 0xff2222 : 0x2266ff, alpha: 0.9 });
      vv.gfx.circle(flash ? -4 : 4, -14, 12).fill({ color: flash ? 0xff3333 : 0x4488ff, alpha: 0.35 });
      vv.gfx.ellipse(0, 16, 26, 13).fill({ color: flash ? 0xff1111 : 0x1144ff, alpha: 0.18 });
    }
  }

  private shown(sim: Simulation, a: Actor, viewLvl: number): boolean {
    const lvl = viewLevel(a);
    return lvl <= viewLvl && sim.isVisible(a.pos.x, a.pos.y, lvl);
  }

  private pose(v: View, a: Actor, extra: { zombie: boolean; crawler: boolean; swing: number; lunge: number; firearm: 'none' | 'pistol' | 'long'; carrying: boolean; screaming: boolean }): PoseFrame {
    const moved = Math.hypot(a.pos.x - v.lx, a.pos.y - v.ly);
    v.lx = a.pos.x;
    v.ly = a.pos.y;
    if (moved < 1) v.phase = advancePhase(v.phase, moved, extra.zombie ? 0.9 : 1.15);
    return selectPose({
      ...extra, dead: a.dead, lying: isProne(a), stance: a.stance, speed: Math.hypot(a.vel.x, a.vel.y), phase: v.phase,
    });
  }

  private drawHuman(h: Human, look: Appearance, lightAt: ActorLight, isPlayer: boolean, angle: ViewAngle): void {
    const a = h.actor;
    const v = this.viewFor(a, () => look);
    v.look = look;
    const sw = swingProgress(h.combat.windup, h.combat.cooldown, v.swingDur);
    v.swingDur = h.combat.windup > 0 ? sw.duration : h.combat.cooldown > 0 ? v.swingDur : 0;
    const w = weaponOf(h.equipped);
    const kind = weaponArtFor(h.equipped);
    const firearm = w.kind !== 'FIREARM' ? 'none' : (kind === 'shotgun' || kind === 'rifle' || kind === 'machinegun' || kind === 'bow' || kind === 'crossbow') ? 'long' : 'pistol';
    const carrying = isPlayer && !!(h as { carrying?: unknown }).carrying;
    const pose = this.pose(v, a, { zombie: false, crawler: false, swing: sw.progress, lunge: -1, firearm, carrying, screaming: false });
    this.paint(v, a, pose, a.dead ? 'none' : kind, lightAt, angle, h.scorch ?? 0, humanMarks(h));
    const g = v.extra;
    if (look.marker !== null && !a.dead) g.ellipse(0, 0, 10, 5).stroke({ width: 1.5, color: look.marker, alpha: 0.7 });
    if (isPlayer && !a.dead && a.stance !== 'PRONE') {
      const fCam = rotateVector(a.facing.x, a.facing.y, angle);
      const fx = (fCam.u - fCam.v) * 16 * 1.3;
      const fy = (fCam.u + fCam.v) * 8 * 1.3;
      g.moveTo(fx * 0.55, fy * 0.55).lineTo(fx, fy).stroke({ width: 2, color: 0xffffff, alpha: 0.55 });
    }
    const carried = (h as { carrying?: { furnitureId: number } | null }).carrying;
    if (isPlayer && carried) {
      const color = furnitureDef(carried.furnitureId)?.color ?? 0x8b6a3e;
      g.rect(-13, -68, 26, 16).fill(shade(color, ((lightAt(a.pos.x, a.pos.y, a.pos.z) >> 8) & 255) / 255)).stroke({ width: 1.5, color: 0x1a1410 });
    }
  }

  private paint(v: View, a: Actor, pf: PoseFrame, weapon: WeaponArt, lightAt: ActorLight, angle: ViewAngle, scorch: number, marks: ActorMarks): void {
    const sp = worldToRotatedScreen(a.pos.x, a.pos.y, a.pos.z, angle);
    v.root.x = sp.x;
    v.root.y = sp.y;
    const frac = ((a.pos.x - Math.floor(a.pos.x)) + (a.pos.y - Math.floor(a.pos.y))) / 2;
    v.root.zIndex = a.dead
      ? rotatedDepthKey(a.pos.x, a.pos.y, a.level, DepthLayer.CORPSE, angle)
      : rotatedDepthKey(a.pos.x, a.pos.y, a.level, DepthLayer.ACTOR, angle, frac);
    const layer = this.containerFor(a.level);
    if (v.root.parent !== layer) layer.addChild(v.root);
    const fCam = rotateVector(a.facing.x, a.facing.y, angle);
    const cd = canonicalDir(dir8(fCam.u, fCam.v));
    v.body.scale.x = cd.mirror ? -1 : 1;
    const look = v.look;
    const light = lightAt(a.pos.x, a.pos.y, a.pos.z);
    const mul = (c: number): number => {
      const r = (((c >> 16) & 255) * ((light >> 16) & 255)) / 255;
      const g = (((c >> 8) & 255) * ((light >> 8) & 255)) / 255;
      const b = ((c & 255) * (light & 255)) / 255;
      return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
    };
    const colors: Record<Layer, number> = { pants: look.pants, shirt: look.shirt, skin: markedSkin(look.skin, marks), hair: look.hairColor, detail: 0xffffff };
    for (const l of LAYERS) {
      const g = v.parts[l];
      g.context = this.art.layer(look, pf.pose, pf.frame, cd.dir, l);
      g.tint = mul(charColor(colors[l], scorch));
    }
    const front = this.art.weaponFront(look, pf.pose, pf.frame, cd.dir);
    const wctx = this.art.weapon(look, pf.pose, pf.frame, cd.dir, weapon);
    v.wFront.context = wctx;
    v.wBack.context = wctx;
    v.wFront.visible = front;
    v.wBack.visible = !front;
    v.wFront.tint = v.wBack.tint = light;
    this.decor.apply(v.deco, v.body, marks, look, pf, cd.dir, fCam.u - fCam.v, v.phase, mul(charColor(colors.skin, scorch)), light);
    this.orientShadow(v, a, pf.pose === 'lie' || pf.pose === 'dead' || pf.pose === 'crawl', angle);
    v.extra.clear();
  }

  private orientShadow(v: View, a: Actor, lying: boolean, angle: ViewAngle): void {
    const size = lying ? 1.5 : v.look.build === 'BRUTE' ? 1.25 : 1;
    const sh = v.shadow;
    const outdoors = this.world ? !this.world.has(Math.floor(a.pos.x), Math.floor(a.pos.y), a.level, TileFlags.INTERIOR_TILE) : false;
    if (this.sun.alpha <= 0 || !outdoors || lying) {
      sh.rotation = 0;
      sh.position.set(0, 0);
      sh.scale.set(size, lying ? 1.3 : 1);
      sh.alpha = 1;
      return;
    }
    const sCam = rotateVector(this.sun.dx, this.sun.dy, angle);
    const sunCam: Sun = { dx: sCam.u, dy: sCam.v, len: this.sun.len, alpha: this.sun.alpha };
    const d = shadowScreen(sunCam, sunCam.len * 1.4);
    const len = Math.hypot(d.x, d.y);
    sh.rotation = Math.atan2(d.y, d.x);
    sh.position.set(d.x * 0.45, d.y * 0.45);
    sh.scale.set(size * Math.max(1, (len + 14) / 26), size * 0.75);
    sh.alpha = 0.6 + this.sun.alpha;
  }

  destroy(): void {
    for (const v of this.views.values()) v.root.destroy({ children: true, context: false });
    this.views.clear();
    for (const v of this.vehicleViews.values()) v.root.destroy({ children: true });
    this.vehicleViews.clear();
    this.art.destroy();
    this.decor.destroy();
  }
}
