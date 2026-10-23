import { TileFlags } from '../core/types';
import type { WorldGrid } from '../sim/world/chunk_manager';

/**
 * Multi-floor cutaway: while the viewer stands on an INTERIOR_TILE at floor L,
 * everything above L that belongs to the same building footprint, or lies
 * within CUT_RADIUS tiles, is culled. Upper geometry that would hide the
 * player on screen is faded instead.
 */
export const CUT_RADIUS = 6;
export const FADE_ALPHA = 0.28;

export interface Cutaway {
  active: boolean;
  level: number;
  buildingId: number;
  px: number;
  py: number;
}

export function computeCutaway(world: WorldGrid, px: number, py: number, level: number): Cutaway {
  const tx = Math.floor(px);
  const ty = Math.floor(py);
  const interior = world.has(tx, ty, level, TileFlags.INTERIOR_TILE);
  return { active: interior, level, buildingId: interior ? world.get('buildingId', tx, ty, level) : 0, px, py };
}

/** Is tile (x, y, z) culled? `nx, ny` optionally names the other tile sharing an edge. */
export function isCut(world: WorldGrid, c: Cutaway, x: number, y: number, z: number, nx = x, ny = y): boolean {
  if (!c.active || z <= c.level) return false;
  const b = c.buildingId;
  if (b !== 0 && (world.get('buildingId', x, y, z) === b || world.get('buildingId', nx, ny, z) === b)) return true;
  const dx = x + 0.5 - c.px;
  const dy = y + 0.5 - c.py;
  return dx * dx + dy * dy < CUT_RADIUS * CUT_RADIUS;
}

/**
 * Should geometry at (x, y, z) be faded because it covers the viewer on screen?
 * A tile's geometry spans ~96 px above its floor base; the viewer sprite spans
 * ~45 px above its feet. Each unit of (x + y) is 16 px, each floor 96 px.
 */
export function occludesViewer(c: Cutaway, x: number, y: number, z: number, isWall: boolean): boolean {
  if (z < c.level) return false;
  const d = x + 0.5 + y + 0.5 - (c.px + c.py);
  const s = Math.abs(x + 0.5 - (y + 0.5) - (c.px - c.py));
  if (s > 2.5) return false;
  const rise = (z - c.level) * 6;
  if (z === c.level) return isWall && d > 0.6 && d < 6;
  return d > rise - 2.8 && d < rise + 6;
}

/**
 * Wall cutaway: while inside, walls of the viewer's building on the viewer's
 * storey that lie between the viewer and the camera are drawn as low stubs.
 */
export function isLowWall(world: WorldGrid, c: Cutaway, x: number, y: number, z: number, edge: 'N' | 'W'): boolean {
  if (!c.active || z !== c.level) return false;
  const nx = edge === 'W' ? x - 1 : x;
  const ny = edge === 'N' ? y - 1 : y;
  const b = c.buildingId;
  if (world.get('buildingId', x, y, z) !== b && world.get('buildingId', nx, ny, z) !== b) return false;
  const mx = edge === 'N' ? x + 0.5 : x;
  const my = edge === 'N' ? y : y + 0.5;
  const d = mx + my - (c.px + c.py);
  return d > 0.2 && Math.abs(mx - c.px) + Math.abs(my - c.py) < 14;
}
