import { TileFlags, type EdgeRef } from '../../core/types';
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

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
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
