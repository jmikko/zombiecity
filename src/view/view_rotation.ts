import { computeDepthKey, worldToScreen } from '../core/iso_math';
import type { Vec2 } from '../core/types';

/**
 * 4-Way 90° view rotation: NW (0, default), NE (1), SE (2, 180° "other side"), SW (3).
 * Every 90° step keeps the 64x32 dimetric diamond geometry identical on screen.
 */
export type ViewAngle = 0 | 1 | 2 | 3;

export const VIEW_ANGLE_NAMES: Record<ViewAngle, string> = {
  0: 'NW',
  1: 'NE',
  2: 'SE',
  3: 'SW',
};

export function nextAngle(a: ViewAngle, delta: 1 | -1): ViewAngle {
  return (((a + delta) % 4) + 4) % 4 as ViewAngle;
}

/** Convert continuous world (x, y) to camera-aligned tile coordinates (u, v). */
export function worldToCamera(x: number, y: number, angle: ViewAngle): { u: number; v: number } {
  switch (angle) {
    case 0: return { u: x, v: y };
    case 1: return { u: y, v: -x };
    case 2: return { u: -x, v: -y };
    case 3: return { u: -y, v: x };
  }
}

/**
 * Maps integer world tile coordinates (x, y) to the tile's camera-space origin (u, v).
 * Bounds [x, x+1] x [y, y+1] correctly map to [u, u+1] x [v, v+1] across all 4 angles.
 */
export function tileToCamera(x: number, y: number, angle: ViewAngle): { u: number; v: number } {
  switch (angle) {
    case 0: return { u: x, v: y };
    case 1: return { u: y, v: -x - 1 };
    case 2: return { u: -x - 1, v: -y - 1 };
    case 3: return { u: -y - 1, v: x };
  }
}

/** Convert camera-aligned tile coordinates (u, v) back to continuous world (x, y). */
export function cameraToWorld(u: number, v: number, angle: ViewAngle): Vec2 {
  switch (angle) {
    case 0: return { x: u, y: v };
    case 1: return { x: -v, y: u };
    case 2: return { x: -u, y: -v };
    case 3: return { x: v, y: -u };
  }
}

/** Rotate a directional vector from world space to camera space. */
export function rotateVector(x: number, y: number, angle: ViewAngle): { u: number; v: number } {
  return worldToCamera(x, y, angle);
}

/** Unrotate a directional vector from camera space to world space. */
export function unrotateVector(u: number, v: number, angle: ViewAngle): Vec2 {
  return cameraToWorld(u, v, angle);
}

/** World position to rotated screen pixels. */
export function worldToRotatedScreen(x: number, y: number, z: number, angle: ViewAngle): Vec2 {
  const c = worldToCamera(x, y, angle);
  return worldToScreen(c.u, c.v, z);
}

/** Rotated depth key using camera-space tile coordinates. */
export function rotatedDepthKey(x: number, y: number, z: number, layerOffset: number, angle: ViewAngle, frac = 0): number {
  const c = worldToCamera(x, y, angle);
  return computeDepthKey(Math.floor(c.u), Math.floor(c.v), z, layerOffset, frac);
}

export interface RotatedEdge {
  u: number;
  v: number;
  edge: 'N' | 'W';
  faceX: number;
  faceY: number;
}

/**
 * Maps a world wall edge ('N' along +x or 'W' along +y) to its camera-space
 * sprite anchor (u, v), sprite kind ('N' or 'W'), and the tile whose face is visible.
 */
export function rotateEdge(x: number, y: number, edge: 'N' | 'W', angle: ViewAngle): RotatedEdge {
  if (edge === 'N') {
    switch (angle) {
      case 0: return { u: x, v: y, edge: 'N', faceX: x, faceY: y };
      case 1: return { u: y, v: -x - 1, edge: 'W', faceX: x, faceY: y };
      case 2: return { u: -x - 1, v: -y, edge: 'N', faceX: x, faceY: y - 1 };
      case 3: return { u: -y, v: x, edge: 'W', faceX: x, faceY: y - 1 };
    }
  } else {
    switch (angle) {
      case 0: return { u: x, v: y, edge: 'W', faceX: x, faceY: y };
      case 1: return { u: y, v: -x, edge: 'N', faceX: x - 1, faceY: y };
      case 2: return { u: -x, v: -y - 1, edge: 'W', faceX: x - 1, faceY: y };
      case 3: return { u: -y - 1, v: x, edge: 'N', faceX: x, faceY: y };
    }
  }
}

/**
 * For outdoor vehicles (CAR, TRUCK) placed on a road, determine the effective
 * camera angle so the vehicle aligns with the road (East-West or North-South)
 * and rotates with the world.
 */
export function vehicleAngle(
  isRoad: (mat: number) => boolean,
  getFloor: (x: number, y: number) => number,
  x: number,
  y: number,
  angle: ViewAngle,
): ViewAngle {
  const fl = getFloor(x, y);
  if (isRoad(fl)) {
    const ns = isRoad(getFloor(x, y - 1)) && isRoad(getFloor(x, y + 1));
    const ew = isRoad(getFloor(x - 1, y)) && isRoad(getFloor(x + 1, y));
    if (ns && !ew) return (((angle + 3) % 4) as ViewAngle);
  }
  return angle;
}

export type StairDir = 'N' | 'S' | 'W' | 'E';
export const STAIR_DIRS: readonly StairDir[] = ['N', 'S', 'W', 'E'];
export const STAIR_DIR_INDEX: Record<StairDir, number> = { N: 0, S: 1, W: 2, E: 3 };

const STAIR_ROT_MAP: Record<'N' | 'S' | 'E' | 'W', readonly [StairDir, StairDir, StairDir, StairDir]> = {
  N: ['N', 'W', 'S', 'E'],
  S: ['S', 'E', 'N', 'W'],
  E: ['E', 'N', 'W', 'S'],
  W: ['W', 'S', 'E', 'N'],
};

/** Convert a world-space stair ascension direction to camera space under view rotation. */
export function stairCameraDir(worldDir: 'N' | 'S' | 'E' | 'W', angle: ViewAngle): StairDir {
  return STAIR_ROT_MAP[worldDir][angle];
}
