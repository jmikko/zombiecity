import { TileFlags, SeenState, type EdgeRef, type Vec3 } from '../../core/types';
import type { WorldGrid } from './chunk_manager';
import { setEdgeStructure, type EdgeStructure } from './tile_flags';
import { FURNITURE } from '../../data/furniture_registry';

/**
 * Small imperative helpers shared by the hand-made test map and the procedural
 * generator for carving building shells, walls, openings and furniture.
 */
export interface Rect { x0: number; y0: number; x1: number; y1: number; } // half-open

export function rectW(r: Rect): number { return r.x1 - r.x0; }
export function rectH(r: Rect): number { return r.y1 - r.y0; }
export function rectArea(r: Rect): number { return rectW(r) * rectH(r); }

export function inRect(r: Rect, x: number, y: number): boolean {
  return x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
}

/** Ground everything at level 0 with a material. */
export function paintGround(world: WorldGrid, r: Rect, floorMat: number): void {
  for (let y = r.y0; y < r.y1; y++) {
    for (let x = r.x0; x < r.x1; x++) {
      world.set('floorId', x, y, 0, floorMat);
      world.addFlags(x, y, 0, TileFlags.SOLID_FLOOR);
    }
  }
}

/** Interior floor of a building storey. */
export function paintInterior(world: WorldGrid, r: Rect, z: number, floorMat: number, buildingId: number): void {
  for (let y = r.y0; y < r.y1; y++) {
    for (let x = r.x0; x < r.x1; x++) {
      world.set('floorId', x, y, z, floorMat);
      world.set('buildingId', x, y, z, buildingId);
      world.addFlags(x, y, z, TileFlags.SOLID_FLOOR | TileFlags.INTERIOR_TILE);
    }
  }
}

/** Flat roof slab (render-only) covering a footprint. */
export function paintRoof(world: WorldGrid, r: Rect, z: number, floorMat: number, buildingId: number): void {
  for (let y = r.y0; y < r.y1; y++) {
    for (let x = r.x0; x < r.x1; x++) {
      world.set('floorId', x, y, z, floorMat);
      world.set('buildingId', x, y, z, buildingId);
      world.addFlags(x, y, z, TileFlags.ROOF);
    }
  }
}

/** Every edge on the perimeter of a rect, in canonical form. */
export function perimeterEdges(r: Rect, z: number): { north: EdgeRef[]; south: EdgeRef[]; west: EdgeRef[]; east: EdgeRef[] } {
  const north: EdgeRef[] = [];
  const south: EdgeRef[] = [];
  const west: EdgeRef[] = [];
  const east: EdgeRef[] = [];
  for (let x = r.x0; x < r.x1; x++) {
    north.push({ x, y: r.y0, z, edge: 'N' });
    south.push({ x, y: r.y1, z, edge: 'N' });
  }
  for (let y = r.y0; y < r.y1; y++) {
    west.push({ x: r.x0, y, z, edge: 'W' });
    east.push({ x: r.x1, y, z, edge: 'W' });
  }
  return { north, south, west, east };
}

/** Wall in the whole perimeter of a rect at level z. */
export function wallRect(world: WorldGrid, r: Rect, z: number, material: number): void {
  const p = perimeterEdges(r, z);
  for (const e of [...p.north, ...p.south, ...p.west, ...p.east]) setEdgeStructure(world, e, 'WALL', material);
}

/** Vertical wall along x = wx (west edges of column wx) for y in [y0, y1). */
export function wallVertical(world: WorldGrid, wx: number, y0: number, y1: number, z: number, material: number): void {
  for (let y = y0; y < y1; y++) setEdgeStructure(world, { x: wx, y, z, edge: 'W' }, 'WALL', material);
}

/** Horizontal wall along y = wy (north edges of row wy) for x in [x0, x1). */
export function wallHorizontal(world: WorldGrid, wy: number, x0: number, x1: number, z: number, material: number): void {
  for (let x = x0; x < x1; x++) setEdgeStructure(world, { x, y: wy, z, edge: 'N' }, 'WALL', material);
}

export function setOpening(world: WorldGrid, ref: EdgeRef, kind: Extract<EdgeStructure, 'DOOR' | 'WINDOW'>, material: number): void {
  setEdgeStructure(world, ref, kind, material);
}

export function placeFurniture(world: WorldGrid, x: number, y: number, z: number, furnitureId: number): void {
  const def = FURNITURE.get(furnitureId);
  if (!def) throw new Error(`Unknown furniture ${furnitureId}`);
  world.set('furnitureId', x, y, z, furnitureId);
  world.addFlags(x, y, z, TileFlags.BLOCKS_MOVEMENT | (def.blocksVision ? TileFlags.BLOCKS_VISION : 0));
}

export function removeFurniture(world: WorldGrid, x: number, y: number, z: number): void {
  world.set('furnitureId', x, y, z, 0);
  world.clearFlags(x, y, z, TileFlags.BLOCKS_MOVEMENT | TileFlags.BLOCKS_VISION);
}

/**
 * Reveal the player's home (apartment/house across all floors) and their
 * immediate residential block outdoors as FOG (grey / remembered), while
 * keeping neighboring building interiors and the distant map UNSEEN.
 */
export function revealHomeAndBlock(
  world: WorldGrid,
  spawn: Vec3,
  homeBuildingId = 0,
  blockRadius = 24,
): void {
  const sx = Math.floor(spawn.x);
  const sy = Math.floor(spawn.y);
  const x0 = Math.max(0, sx - blockRadius);
  const x1 = Math.min(world.width, sx + blockRadius + 1);
  const y0 = Math.max(0, sy - blockRadius);
  const y1 = Math.min(world.height, sy + blockRadius + 1);

  // 1. Reveal player's home building on all its floors
  if (homeBuildingId !== 0) {
    for (let z = 0; z < 4; z++) {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          if (world.get('buildingId', x, y, z) === homeBuildingId) {
            world.set('seen', x, y, z, SeenState.FOG);
          }
        }
      }
    }
  }

  // 2. Reveal the outdoor residential block at ground level (z = 0)
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const d = Math.hypot(x - sx, y - sy);
      if (d > blockRadius) continue;
      const isInterior = world.has(x, y, 0, TileFlags.INTERIOR_TILE);
      const bId = world.get('buildingId', x, y, 0);
      if (isInterior && (homeBuildingId === 0 || bId !== homeBuildingId)) continue;
      if (world.seen(x, y, 0) === SeenState.UNSEEN) {
        world.set('seen', x, y, 0, SeenState.FOG);
      }
    }
  }
}
