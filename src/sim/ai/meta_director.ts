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
import { isActiveAt } from '../world/streaming';
import { difficultyOf } from '../settings';
import { hottestChunkTarget } from './zombie_memory';
import { triggerAirDrop } from '../world/air_drop';

/**
 * Off-screen macro simulation. Hordes are abstract clusters living outside
 * the map; loud noises (radius >= 30) and meta-events (sirens, helicopters)
 * pull them in, and on reaching the map edge they materialise as real
 * zombies on the nearest street-edge tiles, investigating the noise.
 */

export const HORDE_SPEED = 1.4;            // tiles / sim second
export const HORDE_PULL_FACTOR = 2.5;      // hordes within radius * factor respond
export const MAX_ACTIVE_ZOMBIES = 300;
export const HORDE_MIN_OFFSET = 10;
export const HORDE_MAX_OFFSET = 26;

/** County hordes roam the whole map; they spawn at least this far from the player. */
export const COUNTY_HORDE_MIN_DIST = 140;
export const COUNTY_HORDES = 8;
const WANDER_SPEED = 0.45;

export function createHorde(ctx: SimContext, count: number): Horde {
  const w = ctx.state.world;
  const rng = ctx.state.rng;
  if (ctx.state.stream) {
    const p = ctx.state.player.actor.pos;
    let x = 0;
    let y = 0;
    for (let i = 0; i < 20; i++) {
      x = rng.range(8, w.width - 8);
      y = rng.range(8, w.height - 8);
      if (dist(x, y, p.x, p.y) >= COUNTY_HORDE_MIN_DIST) break;
    }
    return { id: allocId(ctx.state), x, y, count: Math.max(3, Math.round(count * difficultyOf(ctx.state.settings).hordeMult)), target: null };
  }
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
      h.wander = false;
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
  const custom = ctx.state.settings.custom;
  if (custom?.sprinterRatio !== undefined && ctx.state.rng.chance(custom.sprinterRatio)) {
    return 'SPRINTER';
  }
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

/** County: a roaming horde reaching the simulated area becomes real zombies where it stands. */
function materializeHere(ctx: SimContext, h: Horde): void {
  const w = ctx.state.world;
  const rng = ctx.state.rng;
  // The simulated area holds more of the dead on harder settings.
  const cap = Math.round((MAX_ACTIVE_ZOMBIES + 80) * Math.max(1, difficultyOf(ctx.state.settings).zombieDensity));
  const room = Math.max(0, cap - activeZombies(ctx));
  const n = Math.min(h.count, room);
  let placed = 0;
  for (let i = 0; i < n * 4 && placed < n; i++) {
    const tx = Math.floor(h.x + rng.range(-4, 4));
    const ty = Math.floor(h.y + rng.range(-4, 4));
    if (!isNode(w, tx, ty, 0) || w.has(tx, ty, 0, TileFlags.INTERIOR_TILE)) continue;
    const z = spawnZombie(ctx.state, pickType(ctx), { x: tx + 0.5, y: ty + 0.5, z: 0 }, false);
    if (h.target && !h.wander) investigate(z, h.target.x + rng.range(-2, 2), h.target.y + rng.range(-2, 2), h.target.z, 0.8);
    placed++;
  }
  if (placed === 0) return;
  ctx.bus.emit('HORDE_MATERIALIZED', { hordeId: h.id, count: placed, at: { x: h.x, y: h.y, z: 0 } });
  if (placed >= 4) message(ctx, `You hear a horde of ${placed} moving in from the ${compass(ctx, h.x, h.y)}...`, 'danger');
  h.count -= placed;
}

function compass(ctx: SimContext, x: number, y: number): string {
  const w = ctx.state.world;
  const ref = ctx.state.stream ? ctx.state.player.actor.pos : { x: w.width / 2, y: w.height / 2 };
  const dx = x - ref.x;
  const dy = y - ref.y;
  // Screen-aligned: world -y-x is up (north on screen).
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'east' : 'west';
  return dy > 0 ? 'south' : 'north';
}

function metaEvent(ctx: SimContext): void {
  const w = ctx.state.world;
  const rng = ctx.state.rng;
  if (ctx.state.stream && rng.chance(0.2)) {
    triggerAirDrop(ctx);
    return;
  }
  const kind = rng.chance(0.5) ? 'SIREN' : 'HELICOPTER';
  const p = ctx.state.player.actor.pos;
  const ang = rng.range(0, Math.PI * 2);
  const r = rng.range(30, 90);
  const origin = ctx.state.stream
    ? { x: clamp(p.x + Math.cos(ang) * r, 4, w.width - 4), y: clamp(p.y + Math.sin(ang) * r, 4, w.height - 4), z: 0 }
    : { x: rng.range(4, w.width - 4), y: rng.range(4, w.height - 4), z: 0 };
  ctx.bus.emit('META_EVENT', { kind, origin });
  message(ctx, kind === 'SIREN' ? 'A distant siren wails across town...' : 'A helicopter thunders overhead!', 'warn');
  emitSound(ctx, origin, 'META_EVENT', -1);
}

export function updateDirector(ctx: SimContext, dt: number): void {
  const d = ctx.state.director;
  const t = ctx.state.clock.totalSeconds;
  const county = !!ctx.state.stream;
  for (const h of d.hordes) {
    if (h.count <= 0) continue;
    if (!h.target) {
      const hot = hottestChunkTarget(ctx.state);
      if (hot && ctx.state.rng.chance(0.8)) {
        h.target = hot;
        h.wander = false;
      } else if (county) {
        // Roam: wander toward a random point a few hundred tiles away.
        const w = ctx.state.world;
        const rng = ctx.state.rng;
        h.target = { x: clamp(h.x + rng.range(-200, 200), 8, w.width - 8), y: clamp(h.y + rng.range(-200, 200), 8, w.height - 8), z: 0 };
        h.wander = true;
      }
    }
    if (!h.target) continue;
    const dx = h.target.x - h.x;
    const dy = h.target.y - h.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.5) { h.target = null; h.wander = false; continue; }
    const step = Math.min(len, (h.wander ? WANDER_SPEED : HORDE_SPEED) * dt);
    h.x += (dx / len) * step;
    h.y += (dy / len) * step;
    if (county) { if (isActiveAt(ctx.state, h.x, h.y)) materializeHere(ctx, h); } else if (insideMap(ctx, h.x, h.y)) materialize(ctx, h);
  }
  d.hordes = d.hordes.filter((h) => h.count > 0);
  if (t >= d.nextRespawnAt) {
    d.nextRespawnAt = t + 3 * 3600;
    const cap = county ? Math.round(COUNTY_HORDES * difficultyOf(ctx.state.settings).hordeMult) : 3;
    if (d.hordes.length < cap) d.hordes.push(createHorde(ctx, ctx.state.rng.int(county ? 6 : 5, county ? 14 : 10)));
  }
  if (t >= d.nextEventAt) {
    d.nextEventAt = t + ctx.state.rng.range(5, 9) * 3600;
    metaEvent(ctx);
  }
}
