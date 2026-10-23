import { TileFlags } from '../../core/types';
import type { WorldGrid } from '../world/chunk_manager';
import { tileWalkable, edgeBetween, edgeStructure, barricadeHp, isEdgeOpen, isLocked } from '../world/tile_flags';
import { runLanding, runTop, type StairRun } from '../world/stairs';
import { BinaryHeap } from './binary_heap';
import { furnitureDef } from '../../data/furniture_registry';

/**
 * 3D A* over tiles (x, y, floor). 8-connected on a floor with no corner
 * cutting; floors connect through stair runs (top tile <-> landing).
 * Zombies may path *through* closed doors/windows/barricades at a bash cost;
 * humans may open doors.
 */
export interface PathOptions {
  canBash: boolean;
  canOpenDoors: boolean;
  canPickLocks?: boolean;    // treat locked doors as openable (analysis / lock-capable agents)
  maxNodes: number;
  allowPartial: boolean;
}

export const ZOMBIE_PATH: PathOptions = { canBash: true, canOpenDoors: false, maxNodes: 5000, allowPartial: true };
export const HUMAN_PATH: PathOptions = { canBash: false, canOpenDoors: true, maxNodes: 5000, allowPartial: true };

interface Buffers { g: Float32Array; from: Int32Array; stamp: Uint32Array; closed: Uint32Array; gen: number; }
const cache = new WeakMap<WorldGrid, Buffers>();

function buffers(world: WorldGrid): Buffers {
  let b = cache.get(world);
  const n = world.width * world.height * world.levels;
  if (!b || b.g.length !== n) {
    b = { g: new Float32Array(n), from: new Int32Array(n), stamp: new Uint32Array(n), closed: new Uint32Array(n), gen: 0 };
    cache.set(world, b);
  }
  b.gen++;
  return b;
}

/** Can a pathing agent stand on this tile? (stairwell openings are not nodes) */
export function isNode(world: WorldGrid, x: number, y: number, z: number): boolean {
  return tileWalkable(world, x, y, z) && !world.has(x, y, z, TileFlags.STAIRS_DOWN);
}

/** Extra cost for a zombie to smash through movable furniture standing in its way. */
export const FURNITURE_BASH_COST = 10;

/** Indoor furniture on solid floor that a bashing agent may path through (by destroying it). */
export function bashableFurniture(world: WorldGrid, x: number, y: number, z: number): boolean {
  if (!world.has(x, y, z, TileFlags.BLOCKS_MOVEMENT) || !world.has(x, y, z, TileFlags.SOLID_FLOOR)) return false;
  const d = furnitureDef(world.get('furnitureId', x, y, z));
  return !!d && !d.outdoor && !d.fixed;
}

/** Cost to cross between two orthogonal neighbours (Infinity = impassable). */
export function crossingCost(world: WorldGrid, ax: number, ay: number, bx: number, by: number, z: number, o: PathOptions): number {
  const e = edgeBetween(ax, ay, bx, by, z);
  if (!e) return Infinity;
  const kind = edgeStructure(world, e.x, e.y, z, e.edge);
  if (kind === 'NONE') return 1;
  if (kind === 'WALL') return Infinity;
  const planks = barricadeHp(world, e.x, e.y, z, e.edge);
  if (planks > 0) return o.canBash ? 4 + planks / 4 : Infinity;
  if (isEdgeOpen(world, e.x, e.y, z, e.edge)) return 1;
  const locked = kind === 'DOOR' && isLocked(world, e.x, e.y, z, e.edge);
  if (kind === 'DOOR') return o.canOpenDoors && (!locked || o.canPickLocks) ? 1.5 : o.canBash ? 7 : Infinity;
  return o.canBash ? 5 : Infinity;
}

const DIRS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

function heuristic(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy) + Math.abs(az - bz);
}

/** Path from start (exclusive) to goal as flattened [x, y, z, ...], or null. */
export function findPath(
  world: WorldGrid, sx: number, sy: number, sz: number, gx: number, gy: number, gz: number, o: PathOptions,
): number[] | null {
  if (!isNode(world, sx, sy, sz) || !isNode(world, gx, gy, gz)) return null;
  const W = world.width;
  const plane = W * world.height;
  const b = buffers(world);
  const start = world.index(sx, sy, sz);
  const goal = world.index(gx, gy, gz);
  const heap = new BinaryHeap();
  b.g[start] = 0;
  b.from[start] = -1;
  b.stamp[start] = b.gen;
  heap.push(start, heuristic(sx, sy, sz, gx, gy, gz));
  let expanded = 0;
  let bestIdx = start;
  let bestH = Infinity;
  const relax = (cur: number, nx: number, ny: number, nz: number, cost: number): void => {
    const ni = nx + ny * W + nz * plane;
    if (b.closed[ni] === b.gen) return;
    const ng = (b.g[cur] as number) + cost;
    if (b.stamp[ni] === b.gen && ng >= (b.g[ni] as number)) return;
    b.stamp[ni] = b.gen;
    b.g[ni] = ng;
    b.from[ni] = cur;
    heap.push(ni, ng + heuristic(nx, ny, nz, gx, gy, gz));
  };
  while (heap.size > 0 && expanded < o.maxNodes) {
    const cur = heap.pop();
    if (b.closed[cur] === b.gen) continue;
    b.closed[cur] = b.gen;
    expanded++;
    if (cur === goal) return rebuild(b, cur, start, W, plane);
    const z = Math.floor(cur / plane);
    const rem = cur - z * plane;
    const x = rem % W;
    const y = (rem - x) / W;
    const h = heuristic(x, y, z, gx, gy, gz);
    if (h < bestH) { bestH = h; bestIdx = cur; }
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!isNode(world, nx, ny, z)) {
        // Zombies may plan straight through furniture, smashing it on arrival.
        if (o.canBash && (dx === 0 || dy === 0) && bashableFurniture(world, nx, ny, z)) {
          const c = crossingCost(world, x, y, nx, ny, z, o);
          if (c !== Infinity) relax(cur, nx, ny, z, c + FURNITURE_BASH_COST);
        }
        continue;
      }
      if (dx !== 0 && dy !== 0) {
        // Diagonal: both L-shaped routes must be fully open floor.
        if (!isNode(world, x + dx, y, z) || !isNode(world, x, y + dy, z)) continue;
        if (crossingCost(world, x, y, x + dx, y, z, o) !== 1 || crossingCost(world, x + dx, y, nx, ny, z, o) !== 1) continue;
        if (crossingCost(world, x, y, x, y + dy, z, o) !== 1 || crossingCost(world, x, y + dy, nx, ny, z, o) !== 1) continue;
        relax(cur, nx, ny, z, Math.SQRT2);
      } else {
        const c = crossingCost(world, x, y, nx, ny, z, o);
        if (c !== Infinity) relax(cur, nx, ny, z, c);
      }
    }
    for (const run of world.stairs as StairRun[]) {
      const top = runTop(run);
      const land = runLanding(run);
      if (run.z === z && top.x === x && top.y === y && isNode(world, land.x, land.y, land.z)) relax(cur, land.x, land.y, land.z, 1);
      if (land.z === z && land.x === x && land.y === y) relax(cur, top.x, top.y, run.z, 1);
    }
  }
  if (o.allowPartial && bestIdx !== start) return rebuild(b, bestIdx, start, W, plane);
  return null;
}

function rebuild(b: Buffers, end: number, start: number, W: number, plane: number): number[] {
  const nodes: number[] = [];
  for (let c = end; c !== start && c !== -1; c = b.from[c] as number) nodes.push(c);
  nodes.reverse();
  const out: number[] = [];
  for (const n of nodes) {
    const z = Math.floor(n / plane);
    const rem = n - z * plane;
    const x = rem % W;
    out.push(x, (rem - x) / W, z);
  }
  return out;
}

/** Nearest pathing node to (x, y, z) within a small radius (for unwalkable goals). */
export function nearestNode(world: WorldGrid, x: number, y: number, z: number, radius = 3): [number, number, number] | null {
  for (let r = 0; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (isNode(world, x + dx, y + dy, z)) return [x + dx, y + dy, z];
      }
    }
  }
  return null;
}
