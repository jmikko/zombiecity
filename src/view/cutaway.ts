import { TileFlags } from '../core/types';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { worldToCamera, type ViewAngle } from './view_rotation';

/**
 * Multi-floor cutaway: while the viewer stands on an INTERIOR_TILE at floor L,
 * everything above L that belongs to the same building footprint, or lies
 * within CUT_RADIUS tiles, is culled. Upper geometry that would hide the
 * player on screen is faded instead.
 */
export const CUT_RADIUS = 6;
export const FADE_ALPHA = 0.28;
export const CUTAWAY_DOOR_ALPHA = 0.36;

export interface Cutaway {
  active: boolean;
  level: number;
  buildingId: number;
  px: number;
  py: number;
  pu: number;
  pv: number;
  nearBuildingId: number;
}

export function computeCutaway(world: WorldGrid, px: number, py: number, level: number, angle: ViewAngle = 0): Cutaway {
  const tx = Math.floor(px);
  const ty = Math.floor(py);
  const interior = world.has(tx, ty, level, TileFlags.INTERIOR_TILE);
  const buildingId = interior ? world.get('buildingId', tx, ty, level) : 0;
  let nearBuildingId = buildingId;
  if (!interior) {
    for (let dy = -2; dy <= 2 && nearBuildingId === 0; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const b = world.get('buildingId', tx + dx, ty + dy, level);
        if (b !== 0) { nearBuildingId = b; break; }
      }
    }
  }
  const cam = worldToCamera(px, py, angle);
  return { active: interior, level, buildingId, px, py, pu: cam.u, pv: cam.v, nearBuildingId };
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
 * Should geometry at camera tile (u, v, z) be faded because it covers the viewer on screen?
 * (u, v) is in camera-aligned tile units; pu, pv is the player's camera position.
 */
export function occludesViewer(c: Cutaway, u: number, v: number, z: number, isWall: boolean): boolean {
  if (z < c.level) return false;
  const d = u + 0.5 + v + 0.5 - (c.pu + c.pv);
  const s = Math.abs(u + 0.5 - (v + 0.5) - (c.pu - c.pv));
  if (s > 2.5) return false;
  const rise = (z - c.level) * 6;
  if (z === c.level) return isWall && d > 0.6 && d < 6;
  return d > rise - 2.8 && d < rise + 6;
}

/**
 * Wall cutaway: while inside (or approaching near a building), camera-facing
 * walls of the building on the viewer's storey are drawn as low stubs.
 * (faceX, faceY) is the tile on the camera side of the edge, (backX, backY) the other one;
 * once inside, exterior walls (only the back side in the building) are cut too.
 */
export function isLowWall(
  world: WorldGrid, c: Cutaway, u: number, v: number, z: number, edge: 'N' | 'W',
  faceX: number, faceY: number, backX = faceX, backY = faceY,
): boolean {
  if (z !== c.level) return false;
  const b = c.buildingId || c.nearBuildingId;
  if (b === 0) return false;
  const faceIn = world.get('buildingId', faceX, faceY, z) === b;
  if (!faceIn && !(c.active && world.get('buildingId', backX, backY, z) === b)) return false;
  if (c.active) {
    const nx = edge === 'W' ? u - 1 : u;
    const ny = edge === 'N' ? v - 1 : v;
    if (world.has(u, v, z, TileFlags.STAIRS_UP) || world.has(nx, ny, z, TileFlags.STAIRS_UP)) return true;
  }
  const mx = edge === 'N' ? u + 0.5 : u;
  const my = edge === 'N' ? v : v + 0.5;
  const d = mx + my - (c.pu + c.pv);
  return d > 0.2 && Math.abs(mx - c.pu) + Math.abs(my - c.pv) < 14;
}
