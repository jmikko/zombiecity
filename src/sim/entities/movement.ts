import type { WorldGrid } from '../world/chunk_manager';
import type { Actor } from './actor';
import { edgeBlocksMovement } from '../world/tile_flags';
import { TileFlags } from '../../core/types';
import { clamp } from '../../core/vec';
import { stairProgress, positionAtProgress, isAxisNS, type StairRun } from '../world/stairs';

const MAX_SUBSTEP = 0.1;
const RESOLVE_ITERATIONS = 2;

interface Segment { ax: number; ay: number; bx: number; by: number; }

const EDGE_N = TileFlags.WALL_NORTH | TileFlags.WINDOW_NORTH | TileFlags.DOOR_NORTH;
const EDGE_W = TileFlags.WALL_WEST | TileFlags.WINDOW_WEST | TileFlags.DOOR_WEST;
const STAND = TileFlags.SOLID_FLOOR | TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN;

/**
 * Move an actor by (dx, dy) tiles with continuous circle-vs-thin-wall
 * collision. Handles entering, climbing and leaving staircases.
 */
export function moveActor(world: WorldGrid, a: Actor, dx: number, dy: number): void {
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 1e-9) return;
  const steps = Math.max(1, Math.ceil(dist / MAX_SUBSTEP));
  const sx = dx / steps;
  const sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (a.stairRun >= 0) stairStep(world, a, sx, sy);
    else flatStep(world, a, sx, sy);
  }
}

function flatStep(world: WorldGrid, a: Actor, dx: number, dy: number): void {
  const px = a.pos.x;
  const py = a.pos.y;
  // One gather covers both axis moves: the scan keeps a tile of margin and a substep is <= 0.1 tiles.
  gatherSegments(world, a, scratch);
  a.pos.x += dx;
  resolve(world, a, px, py);
  const qx = a.pos.x;
  a.pos.y += dy;
  resolve(world, a, qx, py);
  tryEnterStairs(world, a);
}

/** Segment objects are pooled: collision runs for every actor several times per tick. */
const pool: Segment[] = [];
let used = 0;

function seg(out: Segment[], ax: number, ay: number, bx: number, by: number): void {
  let s = pool[used];
  if (!s) { s = { ax, ay, bx, by }; pool.push(s); } else { s.ax = ax; s.ay = ay; s.bx = bx; s.by = by; }
  used++;
  out.push(s);
}

/** Collect blocking segments around the actor on its level (one flags read per tile in the common case). */
function gatherSegments(world: WorldGrid, a: Actor, out: Segment[]): void {
  out.length = 0;
  used = 0;
  const z = a.level;
  const x0 = Math.floor(a.pos.x - a.radius) - 1;
  const x1 = Math.floor(a.pos.x + a.radius) + 1;
  const y0 = Math.floor(a.pos.y - a.radius) - 1;
  const y1 = Math.floor(a.pos.y + a.radius) + 1;
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const f = world.flags(tx, ty, z);
      if ((f & EDGE_N) && edgeBlocksMovement(world, tx, ty, z, 'N')) seg(out, tx, ty, tx + 1, ty);
      if ((f & EDGE_W) && edgeBlocksMovement(world, tx, ty, z, 'W')) seg(out, tx, ty, tx, ty + 1);
      const walkable = world.inBounds(tx, ty, z) && !(f & TileFlags.BLOCKS_MOVEMENT) && (f & STAND) !== 0;
      if (!walkable) {
        seg(out, tx, ty, tx + 1, ty);
        seg(out, tx, ty + 1, tx + 1, ty + 1);
        seg(out, tx, ty, tx, ty + 1);
        seg(out, tx + 1, ty, tx + 1, ty + 1);
      }
    }
  }
}

const scratch: Segment[] = [];

function resolve(world: WorldGrid, a: Actor, prevX: number, prevY: number): void {
  const r = a.radius;
  for (let it = 0; it < RESOLVE_ITERATIONS; it++) {
    let moved = false;
    for (const s of scratch) {
      const ex = s.bx - s.ax;
      const ey = s.by - s.ay;
      const t = clamp(((a.pos.x - s.ax) * ex + (a.pos.y - s.ay) * ey) / (ex * ex + ey * ey), 0, 1);
      const cx = s.ax + ex * t;
      const cy = s.ay + ey * t;
      let nx = a.pos.x - cx;
      let ny = a.pos.y - cy;
      let d = Math.sqrt(nx * nx + ny * ny);
      if (d >= r) continue;
      if (d < 1e-6) {
        // Centre exactly on the wall: push back toward the side we came from.
        nx = ey !== 0 ? Math.sign(prevX - cx) || 1 : 0;
        ny = ex !== 0 ? Math.sign(prevY - cy) || 1 : 0;
        d = 0;
      } else {
        nx /= d;
        ny /= d;
      }
      a.pos.x = cx + nx * r;
      a.pos.y = cy + ny * r;
      moved = true;
    }
    if (!moved) break;
  }
  // Absolute safety: never leave the world.
  a.pos.x = clamp(a.pos.x, r, world.width - r);
  a.pos.y = clamp(a.pos.y, r, world.height - r);
}

function tryEnterStairs(world: WorldGrid, a: Actor): void {
  const tx = Math.floor(a.pos.x);
  const ty = Math.floor(a.pos.y);
  const f = world.flags(tx, ty, a.level);
  if (!(f & (TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN))) return;
  const wantZ = f & TileFlags.STAIRS_UP ? a.level : a.level - 1;
  for (const i of world.stairsNear(tx, ty)) {
    const run = world.stairs[i] as StairRun;
    if (run.z !== wantZ) continue;
    const t = stairProgress(run, a.pos.x, a.pos.y);
    const lateralOk = isAxisNS(run) ? tx === run.x : ty === run.y;
    if (!lateralOk || t < 0 || t > 1) continue;
    a.stairRun = i;
    a.level = run.z;
    a.pos.z = run.z + t;
    return;
  }
}

function stairStep(world: WorldGrid, a: Actor, dx: number, dy: number): void {
  const run = world.stairs[a.stairRun] as StairRun;
  const ns = isAxisNS(run);
  const r = a.radius;
  const lat0 = ns ? run.x : run.y;
  const lateral = clamp((ns ? a.pos.x + dx : a.pos.y + dy), lat0 + r, lat0 + 1 - r);
  const t = stairProgress(run, a.pos.x + dx, a.pos.y + dy);
  const p = positionAtProgress(run, t, lateral);
  a.pos.x = p.x;
  a.pos.y = p.y;
  if (t > 1) {
    a.stairRun = -1;
    a.level = run.z + 1;
    a.pos.z = run.z + 1;
  } else if (t < 0) {
    a.stairRun = -1;
    a.level = run.z;
    a.pos.z = run.z;
  } else {
    a.pos.z = run.z + t;
  }
}

