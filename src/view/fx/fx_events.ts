import { TileFlags, type EdgeRef } from '../../core/types';
import type { Simulation } from '../../sim/sim_loop';
import type { Actor } from '../../sim/entities/actor';
import { findHuman, findZombie } from '../../sim/game_state';
import type { ParticleSim, Burst } from './particles';
import { BULLET_HOLE_VARIANTS, holeKey, type BulletHoles, type DecalKind, type DecalStore, type Shake } from './fx_state';
import { WallMat } from '../../data/materials';
import { barricadeHp, edgeStructure } from '../../sim/world/tile_flags';

/**
 * Maps simulation bus events to view effects: blood, glass, splinters, dust,
 * muzzle flashes, persistent decals and camera shake. Listens only (never
 * emits), so the sim stays deterministic. Pixi-free and unit-tested.
 */
export interface FxSinks { particles: ParticleSim; decals: DecalStore; shake: Shake; rand: () => number; holes?: BulletHoles; }

const WOODEN_WALLS: ReadonlySet<number> = new Set([WallMat.SIDING, WallMat.LOG, WallMat.FENCE]);

export function attachFx(sim: Simulation, fx: FxSinks): void {
  const s = sim.state;
  const bus = sim.bus;
  const pid = (): number => s.player.actor.id;
  const actorOf = (id: number): Actor | null => findHuman(s, id)?.actor ?? findZombie(s, id)?.actor ?? null;
  const seen = (x: number, y: number, z: number): boolean => sim.isVisible(x, y, Math.round(z));
  const burst = (b: Omit<Burst, 'spread' | 'dir'> & Partial<Pick<Burst, 'spread' | 'dir'>>): void => {
    if (seen(b.x, b.y, b.z)) fx.particles.emit({ dir: 0, spread: Math.PI * 2, ...b });
  };
  const decal = (kind: DecalKind, x: number, y: number, z: number, scale = 1): void => {
    const lz = Math.round(z);
    if (!s.world.has(Math.floor(x), Math.floor(y), lz, TileFlags.SOLID_FLOOR)) return;
    fx.decals.add({ kind, x, y, z: lz, scale: scale * (0.8 + fx.rand() * 0.4), rot: fx.rand() < 0.5 ? 1 : -1, variant: Math.floor(fx.rand() * 3) });
  };
  const blood = (target: Actor, from: Actor | null, count: number, splat: boolean): void => {
    const dir = from ? Math.atan2(target.pos.y - from.pos.y, target.pos.x - from.pos.x) : fx.rand() * Math.PI * 2;
    burst({ kind: 'BLOOD', x: target.pos.x, y: target.pos.y, z: target.pos.z, h: 26, count, dir, spread: 1.6, speed: [0.6, 2.2], up: [10, 90], size: [0.6, 1.3] });
    if (splat) decal('BLOOD_SPLAT', target.pos.x + Math.cos(dir) * 0.35, target.pos.y + Math.sin(dir) * 0.35, target.pos.z);
  };
  const edgeMid = (e: EdgeRef): { x: number; y: number } => (e.edge === 'N' ? { x: e.x + 0.5, y: e.y } : { x: e.x, y: e.y + 0.5 });
  const edgeSeen = (e: EdgeRef): boolean => seen(e.x, e.y, e.z) || seen(e.edge === 'N' ? e.x : e.x - 1, e.edge === 'N' ? e.y - 1 : e.y, e.z);

  bus.on('MELEE_HIT', (e) => {
    const t = actorOf(e.targetId);
    if (t) blood(t, actorOf(e.attackerId), e.killed ? 16 : 9, true);
  });
  bus.on('SHOT_HIT', (e) => {
    const t = actorOf(e.targetId);
    if (t) blood(t, actorOf(e.shooterId), e.killed ? 14 : 8, true);
  });
  bus.on('STOMP', (e) => {
    const t = actorOf(e.targetId);
    if (!t) return;
    burst({ kind: 'BLOOD', x: t.pos.x, y: t.pos.y, z: t.pos.z, h: 4, count: 10, speed: [0.4, 1.4], up: [30, 80], size: [0.6, 1.2] });
    decal('BLOOD_SPLAT', t.pos.x, t.pos.y, t.pos.z, 1.2);
  });
  bus.on('SHOT_FIRED', (e) => {
    const o = e.origin;
    const x = o.x + Math.cos(e.angle) * 0.45;
    const y = o.y + Math.sin(e.angle) * 0.45;
    burst({ kind: 'FLASH', x, y, z: o.z, h: 24, count: 1, speed: [0, 0], up: [0, 0], size: [1, 1.2] });
    burst({ kind: 'SMOKE', x, y, z: o.z, h: 24, count: 4, dir: e.angle, spread: 1.2, speed: [0.1, 0.5], up: [4, 16], size: [0.25, 0.4] });
    if (e.shooterId === pid()) fx.shake.add(0.28);
  });
  bus.on('BULLET_IMPACT', (e) => {
    const ed = e.edge;
    const along = Math.min(0.92, Math.max(0.08, ed.edge === 'N' ? e.x - ed.x : e.y - ed.y));
    const h = 22 + fx.rand() * 26;
    fx.holes?.add(holeKey(ed.x, ed.y, ed.z, ed.edge), { along, h, fromX: e.fromX, fromY: e.fromY, variant: Math.floor(fx.rand() * BULLET_HOLE_VARIANTS) });
    // A puff off the face the bullet hit: splinters from wood, plaster / brick dust otherwise.
    const px = e.x + (e.fromX + 0.5 - e.x) * 0.15;
    const py = e.y + (e.fromY + 0.5 - e.y) * 0.15;
    const mat = s.world.get(ed.edge === 'N' ? 'northId' : 'westId', ed.x, ed.y, ed.z);
    const wood = edgeStructure(s.world, ed.x, ed.y, ed.z, ed.edge) === 'DOOR' || barricadeHp(s.world, ed.x, ed.y, ed.z, ed.edge) > 0 || WOODEN_WALLS.has(mat);
    const dir = Math.atan2(e.fromY + 0.5 - e.y, e.fromX + 0.5 - e.x);
    if (wood) burst({ kind: 'SPLINTER', x: px, y: py, z: ed.z, h, count: 4, dir, spread: 1.4, speed: [0.3, 1], up: [10, 40], size: [0.4, 0.7] });
    burst({ kind: 'DUST', x: px, y: py, z: ed.z, h, count: wood ? 2 : 4, dir, spread: 1.2, speed: [0.1, 0.4], up: [2, 10], size: [0.2, 0.32] });
  });
  bus.on('WOUND_INFLICTED', (e) => {
    const v = actorOf(e.victimId);
    if (v) blood(v, null, 6, false);
    if (e.victimId === pid()) fx.shake.add(0.45);
  });
  bus.on('ZOMBIE_KILLED', (e) => {
    const z = findZombie(s, e.zombieId);
    if (z) decal('BLOOD_POOL', z.actor.pos.x, z.actor.pos.y, z.actor.pos.z);
  });
  bus.on('ACTOR_DIED', (e) => {
    const h = findHuman(s, e.actorId);
    if (h) decal('BLOOD_POOL', h.actor.pos.x, h.actor.pos.y, h.actor.pos.z);
  });
  bus.on('EDGE_BROKEN', (e) => {
    const m = edgeMid(e.edge);
    const z = e.edge.z;
    const side = (k: number): [number, number] => (e.edge.edge === 'N' ? [m.x, m.y + k] : [m.x + k, m.y]);
    if (edgeSeen(e.edge)) {
      if (e.kind === 'WINDOW') {
        fx.particles.emit({ kind: 'GLASS', x: m.x, y: m.y, z, h: 52, count: 18, dir: 0, spread: Math.PI * 2, speed: [0.3, 1.5], up: [-10, 60], size: [0.6, 1.3] });
      } else {
        fx.particles.emit({ kind: 'SPLINTER', x: m.x, y: m.y, z, h: 34, count: 14, dir: 0, spread: Math.PI * 2, speed: [0.4, 1.6], up: [20, 90], size: [0.7, 1.2] });
        fx.particles.emit({ kind: 'DUST', x: m.x, y: m.y, z, h: 10, count: 5, dir: 0, spread: Math.PI * 2, speed: [0.2, 0.6], up: [4, 12], size: [0.35, 0.5] });
      }
    }
    for (const k of [0.3, -0.3]) decal(e.kind === 'WINDOW' ? 'GLASS' : 'DEBRIS', ...side(k), z);
  });
  bus.on('PLANK_NAILED', (e) => {
    const m = edgeMid(e.edge);
    burst({ kind: 'SPLINTER', x: m.x, y: m.y, z: e.edge.z, h: 30, count: 4, speed: [0.2, 0.7], up: [10, 40], size: [0.5, 0.8] });
    burst({ kind: 'DUST', x: m.x, y: m.y, z: e.edge.z, h: 24, count: 2, speed: [0.1, 0.3], up: [2, 8], size: [0.25, 0.35] });
  });
  bus.on('FURNITURE_CHANGED', (e) => {
    const x = e.x + 0.5;
    const y = e.y + 0.5;
    if (e.kind === 'BROKEN') {
      burst({ kind: 'SPLINTER', x, y, z: e.z, h: 14, count: 14, speed: [0.4, 1.4], up: [20, 80], size: [0.7, 1.3] });
      decal('DEBRIS', x, y, e.z);
    }
    const n = e.kind === 'MOVED' ? 4 : 8;
    burst({ kind: 'DUST', x, y, z: e.z, h: 3, count: n, speed: [0.5, 1.1], up: [2, 10], size: [0.3, 0.5] });
  });
}

/** Turn some landed blood droplets into small floor stains. */
export function drainLandings(particles: ParticleSim, decals: DecalStore, rand: () => number): void {
  for (const l of particles.landings) {
    if (rand() < 0.3) decals.add({ kind: 'BLOOD_DROP', x: l.x, y: l.y, z: l.z, scale: 0.8 + rand() * 0.5, rot: 1, variant: Math.floor(rand() * 2) });
  }
  particles.landings.length = 0;
}
