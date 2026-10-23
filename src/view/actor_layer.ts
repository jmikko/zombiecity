import { Container, Graphics } from 'pixi.js';
import { worldToScreen } from '../core/iso_math';
import type { Simulation } from '../sim/sim_loop';
import type { Actor } from '../sim/entities/actor';
import { viewLevel, isProne } from '../sim/entities/actor';
import type { Human } from '../sim/game_state';
import { ZOMBIES } from '../data/zombies_registry';
import { weaponOf } from '../data/items_registry';
import { furnitureDef } from '../data/furniture_registry';
import { depthActor, depthCorpse } from './depth_sorter';
import { shade } from './color';
import { TileFlags } from '../core/types';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { shadowScreen, type Sun } from './light/shadows';
import { CharacterArt, LAYERS, type Layer } from './art/character_art';
import { weaponArtFor, type WeaponArt } from './art/weapon_art';
import { advancePhase, canonicalDir, dir8, selectPose, swingProgress, type PoseFrame } from './anim/pose';
import { humanLook, zombieLook, NPC_SHIRTS, PLAYER_SHIRT, type Appearance } from './anim/looks';
import { ATTACK_WINDUP } from '../sim/ai/zombie_modes';

/**
 * Dynamic actors (player, NPCs, zombies, corpses) as layered procedural
 * characters. Non-player actors render only while their tile is VISIBLE.
 */
interface View {
  root: Container;
  body: Container;
  shadow: Graphics;
  wBack: Graphics;
  wFront: Graphics;
  parts: Record<Layer, Graphics>;
  extra: Graphics;
  look: Appearance;
  phase: number;
  lx: number;
  ly: number;
  swingDur: number;
}

/** Lighting hook: tint multiplier (0xRRGGBB) for an actor standing at (x, y, z). */
export type ActorLight = (x: number, y: number, z: number) => number;

export class ActorLayer {
  private views = new Map<number, View>();
  private seenThisFrame = new Set<number>();
  readonly art = new CharacterArt();

  private world: WorldGrid | null = null;
  private sun: Sun = { dx: 0, dy: 0, len: 0, alpha: 0 };

  /** `containerFor(level)` is the depth-sorted object layer of that storey. */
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
      v = { root, body, shadow, wBack, wFront, parts, extra, look: look(), phase: 0, lx: a.pos.x, ly: a.pos.y, swingDur: 0 };
      this.views.set(a.id, v);
    }
    this.seenThisFrame.add(a.id);
    v.root.visible = true;
    return v;
  }

  update(sim: Simulation, viewLvl: number, sun: Sun, lightAt: ActorLight): void {
    this.seenThisFrame.clear();
    const s = sim.state;
    this.world = s.world;
    this.sun = sun;
    const p = s.player;
    this.drawHuman(p, humanLook(p.actor.id, PLAYER_SHIRT, null), lightAt, true);
    for (const n of s.npcs) {
      if (!this.shown(sim, n.actor, viewLvl)) continue;
      const style = NPC_SHIRTS[n.hostile ? 'HOSTILE_RAIDER' : n.archetype];
      this.drawHuman(n, humanLook(n.actor.id, style?.shirt ?? null, style?.marker ?? null), lightAt, false);
    }
    for (const z of s.zombies) {
      if (!this.shown(sim, z.actor, viewLvl)) continue;
      const def = ZOMBIES[z.type];
      const v = this.viewFor(z.actor, () => zombieLook(z.actor.id, z.type, 0x9aa37e));
      const lunge = z.attackWindup > 0 ? 1 - z.attackWindup / ATTACK_WINDUP : -1;
      const pose = this.pose(v, z.actor, {
        zombie: true, crawler: def.permanentlyProne && !z.actor.dead, swing: -1, lunge,
        firearm: 'none', carrying: false, screaming: z.ai.mode === 'SCREAM',
      });
      this.paint(v, z.actor, pose, 'none', lightAt);
      if (z.ai.mode === 'SCREAM') v.extra.circle(0, -48, 14).stroke({ width: 2, color: 0xffe066, alpha: 0.6 });
    }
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
    if (lvl > viewLvl) return false;
    return sim.isVisible(a.pos.x, a.pos.y, lvl);
  }

  /** Advance gait phase from distance moved and pick the pose frame. */
  private pose(v: View, a: Actor, extra: { zombie: boolean; crawler: boolean; swing: number; lunge: number; firearm: 'none' | 'pistol' | 'long'; carrying: boolean; screaming: boolean }): PoseFrame {
    const moved = Math.hypot(a.pos.x - v.lx, a.pos.y - v.ly);
    v.lx = a.pos.x;
    v.ly = a.pos.y;
    if (moved < 1) v.phase = advancePhase(v.phase, moved, extra.zombie ? 0.9 : 1.15);
    return selectPose({
      ...extra, dead: a.dead, lying: isProne(a), stance: a.stance, speed: Math.hypot(a.vel.x, a.vel.y), phase: v.phase,
    });
  }

  private drawHuman(h: Human, look: Appearance, lightAt: ActorLight, isPlayer: boolean): void {
    const a = h.actor;
    const v = this.viewFor(a, () => look);
    v.look = look;
    const sw = swingProgress(h.combat.windup, h.combat.cooldown, v.swingDur);
    v.swingDur = h.combat.windup > 0 ? sw.duration : h.combat.cooldown > 0 ? v.swingDur : 0;
    const w = weaponOf(h.equipped);
    const kind = weaponArtFor(h.equipped);
    const firearm = w.kind !== 'FIREARM' ? 'none' : kind === 'shotgun' ? 'long' : 'pistol';
    const carrying = isPlayer && !!(h as { carrying?: unknown }).carrying;
    const pose = this.pose(v, a, { zombie: false, crawler: false, swing: sw.progress, lunge: -1, firearm, carrying, screaming: false });
    this.paint(v, a, pose, a.dead ? 'none' : kind, lightAt);
    const g = v.extra;
    if (look.marker !== null && !a.dead) g.ellipse(0, 0, 10, 5).stroke({ width: 1.5, color: look.marker, alpha: 0.7 });
    if (isPlayer && !a.dead && a.stance !== 'PRONE') {
      const fx = (a.facing.x - a.facing.y) * 16 * 1.3;
      const fy = (a.facing.x + a.facing.y) * 8 * 1.3;
      g.moveTo(fx * 0.55, fy * 0.55).lineTo(fx, fy).stroke({ width: 2, color: 0xffffff, alpha: 0.55 });
    }
    const carried = (h as { carrying?: { furnitureId: number } | null }).carrying;
    if (isPlayer && carried) {
      const color = furnitureDef(carried.furnitureId)?.color ?? 0x8b6a3e;
      g.rect(-13, -68, 26, 16).fill(shade(color, ((lightAt(a.pos.x, a.pos.y, a.pos.z) >> 8) & 255) / 255)).stroke({ width: 1.5, color: 0x1a1410 });
    }
  }

  /** Swap shared frame contexts into the actor's layers and tint them. */
  private paint(v: View, a: Actor, pf: PoseFrame, weapon: WeaponArt, lightAt: ActorLight): void {
    const sp = worldToScreen(a.pos.x, a.pos.y, a.pos.z);
    v.root.x = sp.x;
    v.root.y = sp.y;
    v.root.zIndex = a.dead ? depthCorpse(a.pos.x, a.pos.y, a.level) : depthActor(a.pos.x, a.pos.y, a.level);
    const layer = this.containerFor(a.level);
    if (v.root.parent !== layer) layer.addChild(v.root);
    const cd = canonicalDir(dir8(a.facing.x, a.facing.y));
    v.body.scale.x = cd.mirror ? -1 : 1;
    const look = v.look;
    const light = lightAt(a.pos.x, a.pos.y, a.pos.z);
    const mul = (c: number): number => {
      const r = (((c >> 16) & 255) * ((light >> 16) & 255)) / 255;
      const g = (((c >> 8) & 255) * ((light >> 8) & 255)) / 255;
      const b = ((c & 255) * (light & 255)) / 255;
      return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
    };
    const colors: Record<Layer, number> = { pants: look.pants, shirt: look.shirt, skin: look.skin, hair: look.hairColor, detail: 0xffffff };
    for (const l of LAYERS) {
      const g = v.parts[l];
      g.context = this.art.layer(look, pf.pose, pf.frame, cd.dir, l);
      g.tint = mul(colors[l]);
    }
    const front = this.art.weaponFront(look, pf.pose, pf.frame, cd.dir);
    const wctx = this.art.weapon(look, pf.pose, pf.frame, cd.dir, weapon);
    v.wFront.context = wctx;
    v.wBack.context = wctx;
    v.wFront.visible = front;
    v.wBack.visible = !front;
    v.wFront.tint = v.wBack.tint = light;
    this.orientShadow(v, a, pf.pose === 'lie' || pf.pose === 'dead' || pf.pose === 'crawl');
    v.extra.clear();
  }

  /** Round contact blob indoors / at night; stretched away from the sun outdoors by day. */
  private orientShadow(v: View, a: Actor, lying: boolean): void {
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
    const d = shadowScreen(this.sun, this.sun.len * 1.4);
    const len = Math.hypot(d.x, d.y);
    sh.rotation = Math.atan2(d.y, d.x);
    sh.position.set(d.x * 0.45, d.y * 0.45);
    sh.scale.set(size * Math.max(1, (len + 14) / 26), size * 0.75);
    sh.alpha = 0.6 + this.sun.alpha;
  }

  destroy(): void {
    for (const v of this.views.values()) v.root.destroy({ children: true, context: false });
    this.views.clear();
    this.art.destroy();
  }
}
