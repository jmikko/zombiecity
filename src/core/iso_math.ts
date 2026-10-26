import type { Vec2 } from './types';

/** 2:1 dimetric projection constants (pixels). */
export const TILE_WIDTH = 64;
export const TILE_HEIGHT = 32;
export const FLOOR_HEIGHT_PX = 96;

const HALF_W = TILE_WIDTH / 2;
const HALF_H = TILE_HEIGHT / 2;

/** Depth layer offsets inside one tile (must stay < 100). */
export const DepthLayer = {
  FLOOR: 0,
  WALL: 10,
  // A tile only owns its back (N/W) edges, so a stair block always stands in front
  // of its own walls and planks; sorting it below them hid whole flights.
  STAIRS: 20,
  FURNITURE: 30,
  CORPSE: 40,
  ACTOR: 50,
  OVERLAY: 95,
} as const;

/**
 * World (tile units, z = floor level, may be fractional on stairs) to screen pixels.
 * The returned point is the projection of the world point itself, so the tile
 * (tx, ty) maps to its top (north) diamond vertex.
 */
export function worldToScreen(x: number, y: number, z: number): Vec2 {
  return {
    x: (x - y) * HALF_W,
    y: (x + y) * HALF_H - z * FLOOR_HEIGHT_PX,
  };
}

/** Inverse projection onto the horizontal plane of floor level `z`. */
export function screenToWorld(screenX: number, screenY: number, z: number): Vec2 {
  const adjustedY = screenY + z * FLOOR_HEIGHT_PX;
  const a = screenX / HALF_W;
  const b = adjustedY / HALF_H;
  return { x: 0.5 * (a + b), y: 0.5 * (b - a) };
}

/**
 * Topological painter's key. Uses the integer tile coordinates so that thin
 * North/West walls sort correctly against actors standing on either side.
 * `fraction` (0..1) breaks ties between actors sharing a tile.
 */
export function computeDepthKey(
  tileX: number,
  tileY: number,
  z: number,
  layerOffset: number,
  fraction = 0,
): number {
  return z * 100000 + (tileX + tileY) * 100 + layerOffset + fraction * 20;
}

/** Depth key for a continuous actor position. */
export function actorDepthKey(x: number, y: number, level: number): number {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const frac = (x - tx + (y - ty)) / 2;
  return computeDepthKey(tx, ty, level, DepthLayer.ACTOR, frac);
}

/** Pixel semi-axes of a world-space circle of radius r drawn on the ground plane. */
export function isoEllipseRadii(r: number): Vec2 {
  return { x: r * HALF_W * Math.SQRT2, y: r * HALF_H * Math.SQRT2 };
}
