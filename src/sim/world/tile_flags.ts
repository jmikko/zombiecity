import { TileFlags, type Edge, type EdgeRef } from '../../core/types';
import type { WorldGrid } from './chunk_manager';
import { isLowWall, FloorMat } from '../../data/materials';

/** Barricade / structure tuning shared by vision, movement and construction. */
export const PLANK_HP = 25;
export const MAX_PLANKS = 4;
export const MAX_BARRICADE_HP = PLANK_HP * MAX_PLANKS;
export const BARRICADE_VISION_THRESHOLD = 30;
export const DOOR_HP = 60;
export const WINDOW_HP = 8;

export type EdgeStructure = 'NONE' | 'WALL' | 'WINDOW' | 'DOOR';

interface EdgeMasks { wall: number; window: number; door: number; open: number; broken: number; locked: number; }

export const EDGE_MASKS: Record<Edge, EdgeMasks> = {
  N: {
    wall: TileFlags.WALL_NORTH, window: TileFlags.WINDOW_NORTH, door: TileFlags.DOOR_NORTH,
    open: TileFlags.OPEN_NORTH, broken: TileFlags.BROKEN_NORTH, locked: TileFlags.LOCKED_NORTH,
  },
  W: {
    wall: TileFlags.WALL_WEST, window: TileFlags.WINDOW_WEST, door: TileFlags.DOOR_WEST,
    open: TileFlags.OPEN_WEST, broken: TileFlags.BROKEN_WEST, locked: TileFlags.LOCKED_WEST,
  },
};

export function edgeStructure(world: WorldGrid, x: number, y: number, z: number, edge: Edge): EdgeStructure {
  const f = world.flags(x, y, z);
  const m = EDGE_MASKS[edge];
  if (f & m.wall) return 'WALL';
  if (f & m.window) return 'WINDOW';
  if (f & m.door) return 'DOOR';
  return 'NONE';
}

export function barricadeHp(world: WorldGrid, x: number, y: number, z: number, edge: Edge): number {
  return world.get(edge === 'N' ? 'barricadeN' : 'barricadeW', x, y, z);
}

/** Door/window that is open or destroyed. */
export function isEdgeOpen(world: WorldGrid, x: number, y: number, z: number, edge: Edge): boolean {
  const m = EDGE_MASKS[edge];
  return (world.flags(x, y, z) & (m.open | m.broken)) !== 0;
}

/** A closed, intact door that is locked. */
export function isLocked(world: WorldGrid, x: number, y: number, z: number, edge: Edge): boolean {
  const m = EDGE_MASKS[edge];
  return (world.flags(x, y, z) & m.locked) !== 0 && !isEdgeOpen(world, x, y, z, edge);
}

/** True when actors cannot cross this edge. */
export function edgeBlocksMovement(world: WorldGrid, x: number, y: number, z: number, edge: Edge): boolean {
  const s = edgeStructure(world, x, y, z, edge);
  if (s === 'NONE') return false;
  if (s === 'WALL') return true;
  if (barricadeHp(world, x, y, z, edge) > 0) return true;
  return !isEdgeOpen(world, x, y, z, edge);
}

/** True when sight rays cannot cross this edge. Glass windows and waist-high railings / fences are see-through. */
export function edgeBlocksVision(world: WorldGrid, x: number, y: number, z: number, edge: Edge): boolean {
  const s = edgeStructure(world, x, y, z, edge);
  if (s === 'NONE') return false;
  if (s === 'WALL') return !isLowWall(world.get(edge === 'N' ? 'northId' : 'westId', x, y, z));
  if (barricadeHp(world, x, y, z, edge) >= BARRICADE_VISION_THRESHOLD) return true;
  if (s === 'DOOR') return !isEdgeOpen(world, x, y, z, edge);
  return false;
}

/** Floor tile an actor may occupy (stair tiles count as walkable surfaces). */
export function tileWalkable(world: WorldGrid, x: number, y: number, z: number, allowFrozenWater = false): boolean {
  if (!world.inBounds(x, y, z)) return false;
  const f = world.flags(x, y, z);
  const mat = world.get('floorId', x, y, z);
  if (mat === FloorMat.WATER) return allowFrozenWater;
  if (f & TileFlags.BLOCKS_MOVEMENT) return false;
  return (f & (TileFlags.SOLID_FLOOR | TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN)) !== 0;
}

/** Canonical edge between two orthogonally adjacent tiles, or null if not adjacent. */
export function edgeBetween(ax: number, ay: number, bx: number, by: number, z: number): EdgeRef | null {
  if (ay === by && Math.abs(ax - bx) === 1) return { x: Math.max(ax, bx), y: ay, z, edge: 'W' };
  if (ax === bx && Math.abs(ay - by) === 1) return { x: ax, y: Math.max(ay, by), z, edge: 'N' };
  return null;
}

/** Midpoint of an edge in world tile coordinates. */
export function edgeMidpoint(ref: EdgeRef): { x: number; y: number } {
  return ref.edge === 'N' ? { x: ref.x + 0.5, y: ref.y } : { x: ref.x, y: ref.y + 0.5 };
}

/** Set a wall/window/door on an edge, replacing whatever structure was there. */
export function setEdgeStructure(world: WorldGrid, ref: EdgeRef, s: EdgeStructure, material = 0): void {
  const m = EDGE_MASKS[ref.edge];
  if (material > 0) world.set(ref.edge === 'N' ? 'northId' : 'westId', ref.x, ref.y, ref.z, material);
  world.clearFlags(ref.x, ref.y, ref.z, m.wall | m.window | m.door | m.open | m.broken | m.locked);
  const hpField = ref.edge === 'N' ? 'edgeHpN' : 'edgeHpW';
  world.set(hpField, ref.x, ref.y, ref.z, 0);
  if (s === 'WALL') world.addFlags(ref.x, ref.y, ref.z, m.wall);
  if (s === 'WINDOW') {
    world.addFlags(ref.x, ref.y, ref.z, m.window);
    world.set(hpField, ref.x, ref.y, ref.z, WINDOW_HP);
  }
  if (s === 'DOOR') {
    world.addFlags(ref.x, ref.y, ref.z, m.door);
    world.set(hpField, ref.x, ref.y, ref.z, DOOR_HP);
  }
}
