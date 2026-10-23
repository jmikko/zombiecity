import type { Edge } from '../../core/types';
import type { WorldGrid } from './chunk_manager';
import { edgeBlocksVision, edgeBlocksMovement } from './tile_flags';
import { TileFlags } from '../../core/types';

export type EdgeTest = (world: WorldGrid, x: number, y: number, z: number, edge: Edge) => boolean;

/**
 * Edge-aware grid traversal (Amanatides & Woo DDA) on one floor level.
 * Walks every tile the segment (x0,y0)->(x1,y1) passes through. For each
 * tile boundary crossed, `onEdge(tx, ty, edge)` is asked whether the crossing
 * is blocked; `onTile(tx, ty)` is called when a new tile is entered (not the
 * start tile) and may also stop the walk by returning false.
 * Returns true if the end point was reached without being stopped.
 */
export function traverse(
  x0: number, y0: number, x1: number, y1: number,
  onEdge: (tx: number, ty: number, edge: Edge) => boolean,
  onTile?: (tx: number, ty: number, isLast: boolean) => boolean,
): boolean {
  let tx = Math.floor(x0);
  let ty = Math.floor(y0);
  const ex = Math.floor(x1);
  const ey = Math.floor(y1);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;
  let tMaxX = stepX > 0 ? (tx + 1 - x0) * tDeltaX : stepX < 0 ? (x0 - tx) * tDeltaX : Infinity;
  let tMaxY = stepY > 0 ? (ty + 1 - y0) * tDeltaY : stepY < 0 ? (y0 - ty) * tDeltaY : Infinity;
  let guard = 0;
  while ((tx !== ex || ty !== ey) && guard++ < 512) {
    if (tMaxX < tMaxY) {
      if (tMaxX > 1) break;
      const nx = tx + stepX;
      if (onEdge(stepX > 0 ? nx : tx, ty, 'W')) return false;
      tx = nx;
      tMaxX += tDeltaX;
    } else {
      if (tMaxY > 1) break;
      const ny = ty + stepY;
      if (onEdge(tx, stepY > 0 ? ny : ty, 'N')) return false;
      ty = ny;
      tMaxY += tDeltaY;
    }
    if (onTile && !onTile(tx, ty, tx === ex && ty === ey)) return false;
  }
  return true;
}

/** Clear line of sight on level z (walls, closed doors, heavy barricades, tall furniture). */
export function lineOfSight(world: WorldGrid, x0: number, y0: number, x1: number, y1: number, z: number): boolean {
  return traverse(
    x0, y0, x1, y1,
    (tx, ty, e) => edgeBlocksVision(world, tx, ty, z, e),
    (tx, ty, isLast) => isLast || !world.has(tx, ty, z, TileFlags.BLOCKS_VISION),
  );
}

/** Clear straight walking line on level z (no blocking edges or obstacles). */
export function lineWalkable(world: WorldGrid, x0: number, y0: number, x1: number, y1: number, z: number): boolean {
  return traverse(
    x0, y0, x1, y1,
    (tx, ty, e) => edgeBlocksMovement(world, tx, ty, z, e),
    (tx, ty) => {
      const f = world.flags(tx, ty, z);
      if (f & TileFlags.BLOCKS_MOVEMENT) return false;
      return (f & (TileFlags.SOLID_FLOOR | TileFlags.STAIRS_UP)) !== 0;
    },
  );
}

/** Number of vision-blocking edges between two points (used for sound occlusion). */
export function countBlockingEdges(world: WorldGrid, x0: number, y0: number, x1: number, y1: number, z: number, cap = 6): number {
  let n = 0;
  traverse(x0, y0, x1, y1, (tx, ty, e) => {
    if (edgeBlocksMovement(world, tx, ty, z, e)) n++;
    return n >= cap;
  });
  return n;
}
