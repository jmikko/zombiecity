import { TileFlags } from '../core/types';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { FloorMat } from '../data/materials';
import { roadLineAxis, variantOf } from './art/variants';
import { FADE_ALPHA, tallOccludes, type Cutaway } from './cutaway';
import type { ViewAngle } from './view_rotation';
import { barricadeHp, edgeStructure, EDGE_MASKS } from '../sim/world/tile_flags';

/** Small per-tile render decisions for the tile layer that need the world but no Pixi. */

/** Stair blocks rising toward the camera fade while they hide the player (not while climbing them). */
export function stairAlpha(world: WorldGrid, c: Cutaway, u: number, v: number, z: number, k: number): number {
  if (z !== c.level || world.has(Math.floor(c.px), Math.floor(c.py), z, TileFlags.STAIRS_UP)) return 1;
  return tallOccludes(c, u, v, z, (k + 1) * 32 + 30, 40) ? FADE_ALPHA : 1;
}

const glassLetsLight = (world: WorldGrid, x: number, y: number, z: number, edge: 'N' | 'W'): boolean =>
  edgeStructure(world, x, y, z, edge) === 'WINDOW' && barricadeHp(world, x, y, z, edge) < 30;

/**
 * How much sunlight pools on interior floor tile (x, y): sun shadows fall along
 * (dx, dy), so light enters through windows on the sun's side of the room and
 * reaches the first tile fully and the second at half strength. 0..1.
 */
export function sunPool(world: WorldGrid, x: number, y: number, z: number, dx: number, dy: number): number {
  let k = 0;
  const lit = (ex: number, ey: number, edge: 'N' | 'W', w: number): void => {
    if (glassLetsLight(world, ex, ey, z, edge)) k = Math.max(k, w);
  };
  if (dy > 0.15) { lit(x, y, 'N', dy); lit(x, y - 1, 'N', dy * 0.5); }
  if (dy < -0.15) { lit(x, y + 1, 'N', -dy); lit(x, y + 2, 'N', -dy * 0.5); }
  if (dx > 0.15) { lit(x, y, 'W', dx); lit(x - 1, y, 'W', dx * 0.5); }
  if (dx < -0.15) { lit(x + 1, y, 'W', -dx); lit(x + 2, y, 'W', -dx * 0.5); }
  return Math.min(1, k);
}

/** ROAD_LINE variant: dash along the road's axis in camera space (odd view angles swap axes), plus wear. */
export function roadLineVariant(world: WorldGrid, x: number, y: number, z: number, angle: ViewAngle): number {
  const paved = (dx: number, dy: number): boolean => {
    const m = world.get('floorId', x + dx, y + dy, z);
    return m === FloorMat.ASPHALT || m === FloorMat.ROAD_LINE;
  };
  return (roadLineAxis(paved) ^ (angle & 1)) * 2 + variantOf(x, y, 2);
}

const EXPOSURE_DEPTH = 6;
const EXPO_DIRS: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]];

/**
 * Daylight reaching interior tile (x, y) through its room's windows, open
 * doors and openings to the outdoors, looking straight along the four axes:
 * 1 beside one, fading to 0 six tiles in. Walls and closed doors stop the look.
 */
export function windowExposure(world: WorldGrid, x: number, y: number, z: number): number {
  let best = 0;
  for (const [dx, dy] of EXPO_DIRS) {
    let cx = x, cy = y;
    for (let d = 0; d < EXPOSURE_DEPTH; d++) {
      const k = 1 - d / EXPOSURE_DEPTH;
      if (k <= best) break;
      const ex = dx > 0 ? cx + 1 : cx, ey = dy > 0 ? cy + 1 : cy;
      const edge = dx !== 0 ? 'W' : 'N';
      const s = edgeStructure(world, ex, ey, z, edge);
      if (s === 'WINDOW') { if (glassLetsLight(world, ex, ey, z, edge)) best = k; break; }
      if (s === 'DOOR') {
        const m = EDGE_MASKS[edge];
        if (world.flags(ex, ey, z) & (m.open | m.broken)) best = k * 0.8;
        break;
      }
      if (s === 'WALL') break;
      cx += dx; cy += dy;
      if (!world.has(cx, cy, z, TileFlags.INTERIOR_TILE)) { best = k; break; }
    }
  }
  return best;
}
