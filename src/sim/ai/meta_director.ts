import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { Horde } from '../game_state';
import { allocId } from '../game_state';
import { HORDE_ATTRACT_RADIUS, type SoundEvent } from '../events';
import { ZOMBIE_TYPES, ZOMBIES, type ZombieType } from '../../data/zombies_registry';
import { isNode } from './pathfinder';
import { spawnZombie } from '../spawn_entities';
import { investigate } from './zombie_fsm';
import { clamp, dist } from '../../core/vec';
import { TileFlags } from '../../core/types';

/**
 * Off-screen macro simulation. Hordes are abstract clusters living outside
 * the map; loud noises (radius >= 30) and meta-events (sirens, helicopters)
 * pull them in, and on reaching the map edge they materialise as real
 * zombies on the nearest street-edge tiles, investigating the noise.
 */

export const HORDE_SPEED = 1.4;            // tiles / sim second
export const HORDE_PULL_FACTOR = 2.5;      // hordes within radius * factor respond
export const MAX_ACTIVE_ZOMBIES = 160;
export const HORDE_MIN_OFFSET = 10;
export const HORDE_MAX_OFFSET = 26;

export function createHorde(ctx: SimContext, count: number): Horde {
  const w = ctx.state.world;
  const rng = ctx.state.rng;
  const side = rng.int(0, 3);
  const off = rng.range(HORDE_MIN_OFFSET, HORDE_MAX_OFFSET);
  const along = rng.range(0.1, 0.9);
  const pos = side === 0 ? { x: along * w.width, y: -off }
    : side === 1 ? { x: w.width + off, y: along * w.height }
    : side === 2 ? { x: along * w.width, y: w.height + off }
    : { x: -off, y: along * w.height };
  return { id: allocId(ctx.state), x: pos.x, y: pos.y, count, target: null };
}

function onSound(ctx: SimContext, s: SoundEvent): void {
  if (s.radius < HORDE_ATTRACT_RADIUS) return;
  for (const h of ctx.state.director.hordes) {
    if (dist(h.x, h.y, s.origin.x, s.origin.y) <= s.radius * HORDE_PULL_FACTOR) {
      h.target = { ...s.origin };
    }
  }
}

export function attachDirector(ctx: SimContext): void {
  ctx.bus.on('SOUND_EMITTED', (s) => onSound(ctx, s));
}

function insideMap(ctx: SimContext, x: number, y: number): boolean {
  const w = ctx.state.world;
  return x >= 0 && y >= 0 && x < w.width && y < w.height;
}

/** Walkable outdoor tile on the map border nearest to (x, y), preferring roads. */
export function edgeEntryTile(ctx: SimContext, x: number, y: number): { x: number; y: number } | null {
  const w = ctx.state.world;
  const cx = clamp(Math.floor(x), 0, w.width - 1);
  const cy = clamp(Math.floor(y), 0, w.height - 1);
  let best: { x: number; y: number; d: number } | null = null;
  const consider = (tx: number, ty: number): void => {
    if (!isNode(w, tx, ty, 0) || w.has(tx, ty, 0, TileFlags.INTERIOR_TILE)) return;
    const d = dist(cx, cy, tx, ty);
    if (!best || d < best.d) best = { x: tx, y: ty, d };
  };
  for (let i = 0; i < w.width; i++) { consider(i, 0); consider(i, w.height - 1); }
  for (let j = 0; j < w.height; j++) { consider(0, j); consider(w.width - 1, j); }
  const b = best as { x: number; y: number; d: number } | null;
  return b ? { x: b.x, y: b.y } : null;
}

function activeZombies(ctx: SimContext): number {
  let n = 0;
  for (const z of ctx.state.zombies) if (!z.actor.dead) n++;
  return n;
}

function pickType(ctx: SimContext): ZombieType {
  return ctx.state.rng.weighted(ZOMBIE_TYPES, (t) => ZOMBIES[t].spawnWeight);
}

function materialize(ctx: SimContext, h: Horde): void {
  const entry = edgeEntryTile(ctx, h.x, h.y);
  if (!entry || !h.target) return;
  const room = Math.max(0, MAX_ACTIVE_ZOMBIES - activeZombies(ctx));
  const n = Math.min(h.count, room);
  const rng = ctx.state.rng;
  for (let i = 0; i < n; i++) {
    const z = spawnZombie(ctx.state, pickType(ctx), {
      x: entry.x + 0.5 + rng.range(-0.3, 0.3), y: entry.y + 0.5 + rng.range(-0.3, 0.3), z: 0,
    }, false);
    investigate(z, h.target.x + rng.range(-2, 2), h.target.y + rng.range(-2, 2), h.target.z, 0.8);
  }
  ctx.bus.emit('HORDE_MATERIALIZED', { hordeId: h.id, count: n, at: { x: entry.x, y: entry.y, z: 0 } });
  if (n > 0) message(ctx, `You hear a horde of ${n} approaching from the ${compass(ctx, entry.x, entry.y)}...`, 'danger');
  h.count -= n;
}

function compass(ctx: SimContext, x: number, y: number): string {
  const w = ctx.state.world;
  const dx = x - w.width / 2;
  const dy = y - w.height / 2;
  // Screen-aligned: world -y-x is up (north on screen).
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'east' : 'west';
  return dy > 0 ? 'south' : 'north';
}

function metaEvent(ctx: SimContext): void {
  const w = ctx.state.world;
  const rng = ctx.state.rng;
  const kind = rng.chance(0.5) ? 'SIREN' : 'HELICOPTER';
  const origin = { x: rng.range(4, w.width - 4), y: rng.range(4, w.height - 4), z: 0 };
  ctx.bus.emit('META_EVENT', { kind, origin });
  message(ctx, kind === 'SIREN' ? 'A distant siren wails across town...' : 'A helicopter thunders overhead!', 'warn');
  emitSound(ctx, origin, 'META_EVENT', -1);
}

export function updateDirector(ctx: SimContext, dt: number): void {
  const d = ctx.state.director;
  const t = ctx.state.clock.totalSeconds;
  for (const h of d.hordes) {
    if (!h.target || h.count <= 0) continue;
    const dx = h.target.x - h.x;
    const dy = h.target.y - h.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.5) { h.target = null; continue; }
    const step = Math.min(len, HORDE_SPEED * dt);
    h.x += (dx / len) * step;
    h.y += (dy / len) * step;
    if (insideMap(ctx, h.x, h.y)) materialize(ctx, h);
  }
  d.hordes = d.hordes.filter((h) => h.count > 0);
  if (t >= d.nextRespawnAt) {
    d.nextRespawnAt = t + 3 * 3600;
    if (d.hordes.length < 3) d.hordes.push(createHorde(ctx, ctx.state.rng.int(5, 10)));
  }
  if (t >= d.nextEventAt) {
    d.nextEventAt = t + ctx.state.rng.range(5, 9) * 3600;
    metaEvent(ctx);
  }
}
