import { SIM_DT } from '../../core/clock';
import { TileFlags } from '../../core/types';
import type { SimContext } from '../context';
import type { GameState, NpcState, ZombieState } from '../game_state';
import { allocId } from '../game_state';
import { CHUNK_SIZE } from './chunk_manager';
import { furnitureDef } from '../../data/furniture_registry';
import { ZOMBIES } from '../../data/zombies_registry';
import { countyPlan, SECTOR_CHUNKS, SECTOR_SIZE } from './county/county_plan';
import { generateSector, type SectorResult } from './county/sector_gen';
import { difficultyOf } from '../settings';
import { addBarrel } from './environment';
import { createNpc, spawnZombie } from '../spawn_entities';
import { investigate } from '../ai/zombie_fsm';
import { isNode } from '../ai/pathfinder';
import { HORDE_ATTRACT_RADIUS } from '../events';
import type { FrozenChunk, StreamState } from './stream_types';
import type { NpcArchetype } from '../game_state';
import { outfitAt } from './outfits';
import { escalateSpawnType } from './escalation';

/**
 * World streaming for the county map. Sectors are generated deterministically
 * as the player approaches; only chunks near the player are simulated. Zombies,
 * survivors and containers in other chunks are parked ("frozen") in compact
 * form and come back when the player returns. Loud noises wake parked zombies
 * within earshot, who then walk toward the noise as abstract migrants and
 * materialise when they reach the simulated area.
 */

export const GEN_RADIUS = 3;        // chunks: generate sectors overlapping this window around the player
export const ACTIVE_RADIUS = 2;     // chunks simulated around the player (Chebyshev)
export const KEEP_RADIUS = 3;       // ... kept active until farther than this (hysteresis)
export const UNLOAD_RADIUS = 6;     // chunk memory parked in encoded form beyond this
export const STREAM_INTERVAL = 20;  // ticks between streaming passes
const UNLOAD_INTERVAL = 600;
export const MIGRANT_SPEED = 1.1;   // tiles / sim second
const MIGRANT_HEARING = 0.6;        // parked zombies hear loud noises at this share of the radius

export function createStreamState(homeSector: number): StreamState {
  return { generated: [], active: [], frozen: {}, migrants: [], homeSector };
}

function chunkOfPos(x: number, y: number): [number, number] {
  return [Math.floor(x / CHUNK_SIZE), Math.floor(y / CHUNK_SIZE)];
}

function insertSorted(arr: number[], v: number): void {
  let i = 0;
  while (i < arr.length && (arr[i] as number) < v) i++;
  if (arr[i] !== v) arr.splice(i, 0, v);
}

function frozenAt(st: StreamState, chunk: number): FrozenChunk {
  const k = String(chunk);
  let f = st.frozen[k];
  if (!f) { f = { zombies: [], npcs: [], containers: [] }; st.frozen[k] = f; }
  return f;
}

/** Copy a freshly generated sector into the state (containers, buildings, parked zombies, survivors). */
export function adoptSector(state: GameState, res: SectorResult): void {
  const st = state.stream as StreamState;
  const w = state.world;
  for (const c of res.containers) {
    const def = furnitureDef(w.get('furnitureId', c.x, c.y, c.z));
    state.containers.push({ id: allocId(state), x: c.x, y: c.y, z: c.z, name: def?.container ?? def?.name ?? 'Container', items: c.loot.map((s) => ({ ...s })), searched: false });
  }
  for (const b of res.buildings) state.buildings.push({ id: b.id, kind: b.kind, rect: b.rect, floors: b.floors });
  for (const z of res.zombieSpawns) {
    const [cx, cy] = chunkOfPos(z.x, z.y);
    const type = escalateSpawnType(state, z.type as keyof typeof ZOMBIES, z.x, z.y);
    frozenAt(st, w.chunkIndex(cx, cy)).zombies.push({ type, x: z.x, y: z.y, z: z.z, hp: ZOMBIES[type].hp, dormant: z.dormant, outfit: outfitAt(state, z.x, z.y) });
  }
  for (const f of res.features) {
    if (f.key === 'GENERATOR') state.env.generators.push({ x: f.x, y: f.y, z: f.z, fuel: 0, on: false, noise: 0 });
    if (f.key === 'RAIN_BARREL') addBarrel(state, f.x, f.y, f.z, 4);
  }
  for (const n of res.npcSpawns) createNpc(state, { x: n.x, y: n.y, z: n.z }, n.archetype as NpcArchetype).groupId = n.groupId ?? 0;
}

/** Generate missing sectors near the player — nearest first, one per pass unless `all` (spreads the cost). */
function generateAround(ctx: SimContext, pcx: number, pcy: number, all: boolean): void {
  const state = ctx.state;
  const st = state.stream as StreamState;
  const plan = countyPlan(state.seed);
  const d = difficultyOf(state.settings);
  const s0x = Math.max(0, Math.floor((pcx - GEN_RADIUS) / SECTOR_CHUNKS));
  const s1x = Math.min(plan.size - 1, Math.floor((pcx + GEN_RADIUS) / SECTOR_CHUNKS));
  const s0y = Math.max(0, Math.floor((pcy - GEN_RADIUS) / SECTOR_CHUNKS));
  const s1y = Math.min(plan.size - 1, Math.floor((pcy + GEN_RADIUS) / SECTOR_CHUNKS));
  const missing: [number, number, number][] = [];
  for (let sy = s0y; sy <= s1y; sy++) {
    for (let sx = s0x; sx <= s1x; sx++) {
      if (st.generated.includes(sx + sy * plan.size)) continue;
      const dx = (sx + 0.5) * SECTOR_CHUNKS - pcx - 0.5;
      const dy = (sy + 0.5) * SECTOR_CHUNKS - pcy - 0.5;
      missing.push([dx * dx + dy * dy, sx, sy]);
    }
  }
  missing.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
  for (const [, sx, sy] of all ? missing : missing.slice(0, 1)) {
    insertSorted(st.generated, sx + sy * plan.size);
    adoptSector(state, generateSector(state.world, plan, sx, sy, { density: d.zombieDensity, lootMult: d.lootMult, wantHome: false }));
  }
}

/** Has the sector containing this chunk been generated? */
function chunkReady(state: GameState, cx: number, cy: number): boolean {
  const st = state.stream as StreamState;
  const size = countyPlan(state.seed).size;
  return st.generated.includes(Math.floor(cx / SECTOR_CHUNKS) + Math.floor(cy / SECTOR_CHUNKS) * size);
}

function thaw(ctx: SimContext, chunk: number): void {
  const state = ctx.state;
  const st = state.stream as StreamState;
  const f = st.frozen[String(chunk)];
  if (!f) return;
  delete st.frozen[String(chunk)];
  for (const z of f.zombies) {
    const zs = spawnZombie(state, z.type, { x: z.x, y: z.y, z: z.z }, z.dormant);
    zs.hp = z.hp;
    zs.outfit = z.outfit;
    zs.carried = z.carried;
    if (z.former) zs.former = z.former;
  }
  for (const n of f.npcs) state.npcs.push(n);
  for (const c of f.containers) state.containers.push(c);
}

function chunkIndexOf(state: GameState, x: number, y: number): number {
  const [cx, cy] = chunkOfPos(x, y);
  return state.world.chunkIndex(cx, cy);
}

/** Park everything standing in chunks that are not active. */
function freezeOutside(state: GameState, active: Set<number>): void {
  const st = state.stream as StreamState;
  const keepZ: ZombieState[] = [];
  for (const z of state.zombies) {
    const c = chunkIndexOf(state, z.actor.pos.x, z.actor.pos.y);
    if (active.has(c)) { keepZ.push(z); continue; }
    if (z.actor.dead) continue;
    frozenAt(st, c).zombies.push({ type: z.type, x: z.actor.pos.x, y: z.actor.pos.y, z: z.actor.level, hp: z.hp, dormant: z.ai.mode === 'DORMANT', outfit: z.outfit, carried: z.carried, former: z.former });
  }
  state.zombies = keepZ;
  const keepN: NpcState[] = [];
  for (const n of state.npcs) {
    const c = chunkIndexOf(state, n.actor.pos.x, n.actor.pos.y);
    if (active.has(c) || (n.companion && n.order === 'FOLLOW' && !n.actor.dead)) keepN.push(n);
    else frozenAt(st, c).npcs.push(n);
  }
  state.npcs = keepN;
  state.containers = state.containers.filter((cont) => {
    const c = chunkIndexOf(state, cont.x, cont.y);
    if (active.has(c)) return true;
    frozenAt(st, c).containers.push(cont);
    return false;
  });
}

/** Nearest walkable outdoor-or-indoor node around (x, y) on the ground floor. */
function landingTile(state: GameState, x: number, y: number): { x: number; y: number } | null {
  const w = state.world;
  for (let r = 0; r <= 4; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = Math.floor(x) + dx;
        const ty = Math.floor(y) + dy;
        if (isNode(w, tx, ty, 0) && !w.has(tx, ty, 0, TileFlags.STAIRS_UP)) return { x: tx, y: ty };
      }
    }
  }
  return null;
}

function updateMigrants(ctx: SimContext, dt: number, active: Set<number>): void {
  const state = ctx.state;
  const st = state.stream as StreamState;
  const keep = [];
  for (const m of st.migrants) {
    const dx = m.tx - m.x;
    const dy = m.ty - m.y;
    const len = Math.hypot(dx, dy);
    const step = Math.min(len, MIGRANT_SPEED * dt);
    if (len > 0) { m.x += (dx / len) * step; m.y += (dy / len) * step; }
    const c = chunkIndexOf(state, m.x, m.y);
    if (active.has(c)) {
      const t = landingTile(state, m.x, m.y);
      if (t) {
        const z = spawnZombie(state, m.type, { x: t.x + 0.5, y: t.y + 0.5, z: 0 }, false);
        z.hp = m.hp;
        z.outfit = m.outfit;
        z.carried = m.carried;
        if (m.former) z.former = m.former;
        investigate(z, m.tx, m.ty, 0, 0.8);
        continue;
      }
    }
    if (len < 2) { frozenAt(st, c).zombies.push({ type: m.type, x: m.x, y: m.y, z: 0, hp: m.hp, dormant: false, outfit: m.outfit, carried: m.carried, former: m.former }); continue; }
    keep.push(m);
  }
  st.migrants = keep;
}

/** Loud noises wake parked zombies in earshot; they start walking toward the source. */
export function attachStreaming(ctx: SimContext): void {
  ctx.bus.on('SOUND_EMITTED', (s) => {
    const st = ctx.state.stream;
    if (!st || s.radius < HORDE_ATTRACT_RADIUS) return;
    const reach = s.radius * MIGRANT_HEARING;
    const w = ctx.state.world;
    for (const key of Object.keys(st.frozen).sort((a, b) => Number(a) - Number(b))) {
      const chunk = Number(key);
      const cx = (chunk % w.chunksX) * CHUNK_SIZE + CHUNK_SIZE / 2;
      const cy = Math.floor(chunk / w.chunksX) * CHUNK_SIZE + CHUNK_SIZE / 2;
      if (Math.hypot(cx - s.origin.x, cy - s.origin.y) > reach + CHUNK_SIZE) continue;
      const f = st.frozen[key] as FrozenChunk;
      f.zombies = f.zombies.filter((z) => {
        if (z.z !== 0 || Math.hypot(z.x - s.origin.x, z.y - s.origin.y) > reach * ZOMBIES[z.type].hearing) return true;
        const rng = ctx.state.rng;
        st.migrants.push({ type: z.type, x: z.x, y: z.y, hp: z.hp, tx: s.origin.x + rng.range(-3, 3), ty: s.origin.y + rng.range(-3, 3), outfit: z.outfit, carried: z.carried, former: z.former });
        return false;
      });
    }
  });
}

/** One streaming pass: generate, (de)activate chunks, move migrants, park far chunk memory. */
export function updateStreaming(ctx: SimContext, force = false): void {
  const state = ctx.state;
  const st = state.stream;
  if (!st || (!force && state.tick % STREAM_INTERVAL !== 0)) return;
  const w = state.world;
  const p = state.player.actor.pos;
  const [pcx, pcy] = chunkOfPos(p.x, p.y);
  generateAround(ctx, pcx, pcy, force);
  const cheb = (i: number): number => Math.max(Math.abs((i % w.chunksX) - pcx), Math.abs(Math.floor(i / w.chunksX) - pcy));
  const next = new Set<number>();
  for (let cy = pcy - ACTIVE_RADIUS; cy <= pcy + ACTIVE_RADIUS; cy++) {
    for (let cx = pcx - ACTIVE_RADIUS; cx <= pcx + ACTIVE_RADIUS; cx++) {
      if (cx >= 0 && cy >= 0 && cx < w.chunksX && cy < w.chunksY && chunkReady(state, cx, cy)) next.add(w.chunkIndex(cx, cy));
    }
  }
  for (const i of st.active) if (cheb(i) <= KEEP_RADIUS) next.add(i);
  const prev = new Set(st.active);
  const sorted = [...next].sort((a, b) => a - b);
  for (const i of sorted) if (!prev.has(i)) thaw(ctx, i);
  st.active = sorted;
  freezeOutside(state, next);
  updateMigrants(ctx, STREAM_INTERVAL * SIM_DT, next);
  if (state.tick % UNLOAD_INTERVAL === 0) {
    for (const i of w.loadedChunks()) if (cheb(i) > UNLOAD_RADIUS) w.unloadChunk(i % w.chunksX, Math.floor(i / w.chunksX));
  }
}

/** Is a world position inside the simulated area? (Always true on fixed maps.) */
export function isActiveAt(state: GameState, x: number, y: number): boolean {
  const st = state.stream;
  if (!st) return true;
  return st.active.includes(chunkIndexOf(state, x, y));
}

export { SECTOR_SIZE };
