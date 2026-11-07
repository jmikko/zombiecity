import { Container, Graphics } from 'pixi.js';
import { DepthLayer } from '../core/iso_math';
import type { Simulation } from '../sim/sim_loop';
import type { Actor } from '../sim/entities/actor';
import { viewLevel, isProne } from '../sim/entities/actor';
import type { Human } from '../sim/game_state';
import { ZOMBIES } from '../data/zombies_registry';
import { weaponOf } from '../data/items_registry';
import { furnitureDef } from '../data/furniture_registry';
import { VehicleLayer } from './vehicle_layer';
import { shade } from './color';
import { TileFlags } from '../core/types';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { shadowScreen, type Sun } from './light/shadows';
import { RIM_TINT, rimStrength } from './light/light_math';
import { HitReactions } from './anim/hit_react';
import { findHuman, findZombie } from '../sim/game_state';
import { CharacterArt, LAYERS, type Layer } from './art/character_art';
import { weaponArtFor, type WeaponArt } from './art/weapon_art';
import { advancePhase, canonicalDir, dir8, selectPose, swingProgress, type PoseFrame } from './anim/pose';
import { charColor, humanLook, risenLook, zombieLook, NPC_SHIRTS, PLAYER_SHIRT, type Appearance } from './anim/looks';
import { ATTACK_WINDUP } from '../sim/ai/zombie_modes';
import { ActorDecor, humanMarks, markedSkin, zombieMarks, type ActorMarks } from './actor_decor';
import { AnimalLayer } from './animal_layer';
import { rotateVector, rotatedDepthKey, worldToRotatedScreen, type ViewAngle } from './view_rotation';

interface View {
  root: Container;
  body: Container;
  shadow: Graphics;
  contact: Graphics;
  wBack: Graphics;
  wFront: Graphics;
  parts: Record<Layer, Graphics>;
  rim: Container;
  rimParts: Record<Layer, Graphics>;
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
  private seenThisFrame = new Set<number>();
  readonly art = new CharacterArt();
  private readonly decor = new ActorDecor();
  private animals = new AnimalLayer((l) => this.containerFor(l));
  private vehicles = new VehicleLayer((l) => this.containerFor(l));
  /** Knock-back + flash when struck (world-space direction, converted per view angle when drawn). */
  readonly hits = new HitReactions();
  /** NPC ids whose bodies have risen (their human corpse is not drawn). */
  private readonly risen = new Set<number>();

  private world: WorldGrid | null = null;
  private lastTick = -1;
  /** Seconds since the previous frame in sim time (hit reactions freeze while the game is paused). */
  private frameDt(sim: Simulation): number {
    const t = sim.state.tick, dt = this.lastTick < 0 ? 0 : Math.max(0, Math.min(0.1, (t - this.lastTick) / 60));
    this.lastTick = t;
    return dt;
  }
  private sun: Sun = { dx: 0, dy: 0, len: 0, alpha: 0 };

  constructor(private containerFor: (level: number) => Container) {}

  private viewFor(a: Actor, look: () => Appearance): View {
    let v = this.views.get(a.id);
    if (!v) {
      const root = new Container();
      const body = new Container();
      const shadow = new Graphics(this.art.shadow);
      const contact = new Graphics(this.art.shadow); // tight dark footprint under the feet, whatever the sun does
      const mk = (): Graphics => new Graphics();
      const parts = Object.fromEntries(LAYERS.map((l) => [l, mk()])) as Record<Layer, Graphics>;
      const wBack = mk();
      const wFront = mk();
      // Rim light: the same silhouette in a cool sky tint, nudged up-left behind the body, so figures read in the dark.
      const rim = new Container();
      const rimParts = Object.fromEntries(LAYERS.map((l) => [l, mk()])) as Record<Layer, Graphics>;
      rim.addChild(...LAYERS.map((l) => rimParts[l]));
      rim.position.set(-1.3, -1.1);
      body.addChild(rim, wBack, ...LAYERS.map((l) => parts[l]), wFront);
      const extra = mk();
      root.addChild(shadow, contact, body, extra);
      v = { root, body, shadow, contact, wBack, wFront, parts, rim, rimParts, extra, deco: this.decor.make(body), look: look(), phase: 0, lx: a.pos.x, ly: a.pos.y, swingDur: 0 };
      this.views.set(a.id, v);
    }
    this.seenThisFrame.add(a.id);
    v.root.visible = true;
    return v;
  }

  /** Subscribe hit reactions to a simulation's combat events (call once per bound sim). */
  bindHits(sim: Simulation): void {
    const st = sim.state;
    const actorOf = (id: number): Actor | null => findHuman(st, id)?.actor ?? findZombie(st, id)?.actor ?? null;
    const react = (from: number, to: number, k: number): void => {
      const a = actorOf(from), b = actorOf(to);
      if (b) this.hits.hit(to, a ? b.pos.x - a.pos.x : 0, a ? b.pos.y - a.pos.y : 1, k);
    };
    sim.bus.on('MELEE_HIT', (e) => react(e.attackerId, e.targetId, e.killed ? 1 : 0.45 + Math.min(0.45, e.damage / 4)));
    sim.bus.on('SHOT_HIT', (e) => react(e.shooterId, e.targetId, e.killed ? 1 : 0.8));
    sim.bus.on('STOMP', (e) => react(e.attackerId, e.targetId, 0.6));
  }

  update(sim: Simulation, viewLvl: number, sun: Sun, lightAt: ActorLight, angle: ViewAngle = 0): void {
    this.seenThisFrame.clear();
    const s = sim.state;
    this.world = s.world;
    this.sun = sun;
    this.hits.step(this.frameDt(sim));
    const p = s.player;
    if (p.inVehicleId === null && !p.hiding) {
      this.drawHuman(p, humanLook(p.actor.id, PLAYER_SHIRT, null), lightAt, true, angle);
    }
    this.risen.clear();
    for (const z of s.zombies) if (z.former) this.risen.add(z.former.id);
    for (const n of s.npcs) {
      if (n.inVehicleId !== null || this.risen.has(n.actor.id) || !this.shown(sim, n.actor, viewLvl)) continue;
      const style = NPC_SHIRTS[n.hostile ? 'HOSTILE_RAIDER' : n.archetype];
      this.drawHuman(n, humanLook(n.actor.id, style?.shirt ?? null, style?.marker ?? null), lightAt, false, angle);
    }
    for (const z of s.zombies) {
      if (!this.shown(sim, z.actor, viewLvl)) continue;
      const def = ZOMBIES[z.type];
      const f = z.former;
      const v = this.viewFor(z.actor, () => f ? risenLook(f.id, f.role === 'PLAYER' ? PLAYER_SHIRT : NPC_SHIRTS[f.role]?.shirt ?? null, z.type) : zombieLook(z.actor.id, z.type, 0x9aa37e, z.outfit));
      const lunge = z.attackWindup > 0 ? 1 - z.attackWindup / ATTACK_WINDUP : -1;
      const pose = this.pose(v, z.actor, {
        zombie: true, crawler: def.permanentlyProne && !z.actor.dead, swing: -1, lunge,
        firearm: 'none', carrying: false, screaming: z.ai.mode === 'SCREAM',
      });
      this.paint(v, z.actor, pose, 'none', lightAt, angle, z.scorch ?? 0, zombieMarks(z, v.look));
      if (z.ai.mode === 'SCREAM') v.extra.circle(0, -48, 14).stroke({ width: 2, color: 0xffe066, alpha: 0.6 });
      // Telegraphed lunge at you: a red ring that tightens as the strike comes (time to shove or step back).
      if (lunge >= 0 && z.ai.targetId === p.actor.id) v.extra.ellipse(0, 0, 20 - 9 * lunge, 10 - 4.5 * lunge).stroke({ width: 2.5, color: 0xff3a2a, alpha: 0.3 + 0.55 * lunge });
    }
    this.animals.update(sim, viewLvl, lightAt, angle);
    this.vehicles.update(sim, viewLvl, lightAt, angle);
    for (const [id, v] of this.views) {
      if (this.seenThisFrame.has(id)) continue;
      v.root.visible = false;
      if (!s.zombies.some((z) => z.actor.id === id) && !s.npcs.some((n) => n.actor.id === id) && s.player.actor.id !== id) {
        v.root.destroy({ children: true, context: false });
        this.views.delete(id);
      }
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
    if (moved < 1) v.phase = advancePhase(v.phase, moved, extra.zombie ? 0.78 + (a.id % 7) * 0.05 : 1.15);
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
    const hit = this.hits.pose(a.id);
    const light = hit.flash > 0 ? flashTint(lightAt(a.pos.x, a.pos.y, a.pos.z), hit.flash) : lightAt(a.pos.x, a.pos.y, a.pos.z);
    const mul = (c: number): number => {
      const r = (((c >> 16) & 255) * ((light >> 16) & 255)) / 255;
      const g = (((c >> 8) & 255) * ((light >> 8) & 255)) / 255;
      const b = ((c & 255) * (light & 255)) / 255;
      return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
    };
    const colors: Record<Layer, number> = { pants: look.pants, shirt: look.shirt, skin: markedSkin(look.skin, marks), hair: look.hairColor, detail: 0xffffff };
    const rimK = a.dead ? 0 : rimStrength(light);
    v.rim.visible = rimK > 0.03;
    v.rim.alpha = rimK * 0.9;
    for (const l of LAYERS) {
      const g = v.parts[l];
      g.context = this.art.layer(look, pf.pose, pf.frame, cd.dir, l);
      g.tint = mul(charColor(colors[l], scorch));
      if (v.rim.visible) { v.rimParts[l].context = g.context; v.rimParts[l].tint = RIM_TINT; }
    }
    const front = this.art.weaponFront(look, pf.pose, pf.frame, cd.dir);
    const wctx = this.art.weapon(look, pf.pose, pf.frame, cd.dir, weapon);
    v.wFront.context = wctx;
    v.wBack.context = wctx;
    v.wFront.visible = front;
    v.wBack.visible = !front;
    v.wFront.tint = v.wBack.tint = light;
    this.decor.apply(v.deco, v.body, marks, look, pf, cd.dir, fCam.u - fCam.v, v.phase, mul(charColor(colors.skin, scorch)), light);
    if (hit.x !== 0 || hit.y !== 0) { // knock-back on top of the injury / illness offset set by the decor
      const hCam = rotateVector(hit.x, hit.y, angle);
      v.body.position.set(v.body.position.x + hCam.u - hCam.v, v.body.position.y + (hCam.u + hCam.v) * 0.5);
    }
    this.orientShadow(v, a, pf.pose === 'lie' || pf.pose === 'dead' || pf.pose === 'crawl', angle);
    v.extra.clear();
  }

  private orientShadow(v: View, a: Actor, lying: boolean, angle: ViewAngle): void {
    const size = lying ? 1.5 : v.look.build === 'BRUTE' ? 1.25 : 1;
    const sh = v.shadow;
    v.contact.visible = !lying;
    v.contact.scale.set(size * 0.62, size * 0.62);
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
    this.vehicles.destroy();
    this.art.destroy();
    this.decor.destroy();
  }
}

/** Blend a light tint toward a hot pinkish white by k (0..1): the flash of a landed blow. */
function flashTint(light: number, k: number): number {
  const ch = (sh: number, to: number): number => Math.round(((light >> sh) & 255) + (to - ((light >> sh) & 255)) * k * 0.75);
  return (ch(16, 255) << 16) | (ch(8, 214) << 8) | ch(0, 205);
}
