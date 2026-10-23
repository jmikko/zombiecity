import { TileFlags, type EdgeRef } from '../../core/types';
import type { WorldGrid } from '../world/chunk_manager';
import type { Actor } from '../entities/actor';
import { faceToward } from '../entities/actor';
import { moveActor } from '../entities/movement';
import { edgeBetween, edgeBlocksMovement } from '../world/tile_flags';
import { normalize } from '../../core/vec';

/** Waypoint following for AI actors (paths from pathfinder.ts). */

export interface PathFollower { path: number[]; pathIdx: number; }

export type FollowStatus = 'MOVING' | 'ARRIVED' | 'BLOCKED' | 'NO_PATH';

export interface FollowResult { status: FollowStatus; edge?: EdgeRef; tile?: { x: number; y: number; z: number }; }

const ARRIVE_DIST = 0.3;

export function currentWaypoint(f: PathFollower): [number, number, number] | null {
  const i = f.pathIdx * 3;
  if (i + 2 >= f.path.length) return null;
  return [f.path[i] as number, f.path[i + 1] as number, f.path[i + 2] as number];
}

/** Step an actor along its path. Reports a blocking door/window/barricade edge. */
export function followPath(world: WorldGrid, a: Actor, f: PathFollower, speed: number, dt: number): FollowResult {
  let wp = currentWaypoint(f);
  if (!wp) return { status: f.path.length > 0 ? 'ARRIVED' : 'NO_PATH' };
  let [wx, wy, wz] = wp;
  const near = (): boolean => {
    const dx = wx + 0.5 - a.pos.x;
    const dy = wy + 0.5 - a.pos.y;
    return dx * dx + dy * dy < ARRIVE_DIST * ARRIVE_DIST && a.level === wz;
  };
  while (near()) {
    f.pathIdx++;
    wp = currentWaypoint(f);
    if (!wp) return { status: 'ARRIVED' };
    [wx, wy, wz] = wp;
  }
  const tx = Math.floor(a.pos.x);
  const ty = Math.floor(a.pos.y);
  if (a.stairRun < 0 && wz === a.level && world.has(wx, wy, wz, TileFlags.BLOCKS_MOVEMENT) &&
      Math.max(Math.abs(wx - tx), Math.abs(wy - ty)) <= 1) {
    faceToward(a, wx + 0.5, wy + 0.5);
    return { status: 'BLOCKED', tile: { x: wx, y: wy, z: wz } };
  }
  if (a.stairRun < 0 && wz === a.level) {
    const e = edgeBetween(tx, ty, wx, wy, wz);
    if (e && edgeBlocksMovement(world, e.x, e.y, e.z, e.edge)) {
      faceToward(a, wx + 0.5, wy + 0.5);
      return { status: 'BLOCKED', edge: e };
    }
  }
  const n = normalize(wx + 0.5 - a.pos.x, wy + 0.5 - a.pos.y);
  faceToward(a, wx + 0.5, wy + 0.5);
  const ox = a.pos.x;
  const oy = a.pos.y;
  moveActor(world, a, n.x * speed * dt, n.y * speed * dt);
  a.vel = { x: (a.pos.x - ox) / dt, y: (a.pos.y - oy) / dt };
  return { status: 'MOVING' };
}

/** Steer straight at a point (used with clear line of walk). */
export function steerToward(world: WorldGrid, a: Actor, x: number, y: number, speed: number, dt: number): void {
  const n = normalize(x - a.pos.x, y - a.pos.y);
  faceToward(a, x, y);
  const ox = a.pos.x;
  const oy = a.pos.y;
  moveActor(world, a, n.x * speed * dt, n.y * speed * dt);
  a.vel = { x: (a.pos.x - ox) / dt, y: (a.pos.y - oy) / dt };
}
