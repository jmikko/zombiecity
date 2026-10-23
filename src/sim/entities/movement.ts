import type { WorldGrid } from '../world/chunk_manager';
import type { Actor } from './actor';
import { edgeBlocksMovement, tileWalkable } from '../world/tile_flags';
import { TileFlags } from '../../core/types';
import { clamp } from '../../core/vec';
import { stairProgress, positionAtProgress, isAxisNS, type StairRun } from '../world/stairs';

const MAX_SUBSTEP = 0.1;
const RESOLVE_ITERATIONS = 2;

interface Segment { ax: number; ay: number; bx: number; by: number; }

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
  a.pos.x += dx;
  resolve(world, a, px, py);
  const qx = a.pos.x;
  a.pos.y += dy;
  resolve(world, a, qx, py);
  tryEnterStairs(world, a);
}

/** Collect blocking segments around the actor on its level. */
function gatherSegments(world: WorldGrid, a: Actor, out: Segment[]): void {
  out.length = 0;
  const z = a.level;
  const x0 = Math.floor(a.pos.x - a.radius) - 1;
  const x1 = Math.floor(a.pos.x + a.radius) + 1;
  const y0 = Math.floor(a.pos.y - a.radius) - 1;
  const y1 = Math.floor(a.pos.y + a.radius) + 1;
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (edgeBlocksMovement(world, tx, ty, z, 'N')) out.push({ ax: tx, ay: ty, bx: tx + 1, by: ty });
      if (edgeBlocksMovement(world, tx, ty, z, 'W')) out.push({ ax: tx, ay: ty, bx: tx, by: ty + 1 });
      if (!tileWalkable(world, tx, ty, z)) {
        out.push({ ax: tx, ay: ty, bx: tx + 1, by: ty });
        out.push({ ax: tx, ay: ty + 1, bx: tx + 1, by: ty + 1 });
        out.push({ ax: tx, ay: ty, bx: tx, by: ty + 1 });
        out.push({ ax: tx + 1, ay: ty, bx: tx + 1, by: ty + 1 });
      }
    }
  }
}

const scratch: Segment[] = [];

function resolve(world: WorldGrid, a: Actor, prevX: number, prevY: number): void {
  gatherSegments(world, a, scratch);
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
  for (let i = 0; i < world.stairs.length; i++) {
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

/** Is a circle at (x, y) on `level` free of walls/obstacles? (spawn checks) */
export function isPositionFree(world: WorldGrid, x: number, y: number, level: number, radius: number): boolean {
  const probe: Actor = {
    id: -1, kind: 'ZOMBIE', pos: { x, y, z: level }, level, stairRun: -1, facing: { x: 0, y: 1 },
    stance: 'STAND', radius, vel: { x: 0, y: 0 }, push: { x: 0, y: 0 }, proneTimer: 0, dead: false,
  };
  if (!tileWalkable(world, Math.floor(x), Math.floor(y), level)) return false;
  resolve(world, probe, x, y);
  return Math.abs(probe.pos.x - x) < 1e-6 && Math.abs(probe.pos.y - y) < 1e-6;
}
