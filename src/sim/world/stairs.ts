import { TileFlags } from '../../core/types';
import type { WorldGrid } from './chunk_manager';
import { edgeBetween, edgeStructure, setEdgeStructure } from './tile_flags';
import type { EdgeRef } from '../../core/types';
import { FloorMat, WallMat } from '../../data/materials';

export type Dir4 = 'N' | 'S' | 'E' | 'W';

export const DIR_VEC: Record<Dir4, { x: number; y: number }> = {
  N: { x: 0, y: -1 },
  S: { x: 0, y: 1 },
  E: { x: 1, y: 0 },
  W: { x: -1, y: 0 },
};

/**
 * A straight staircase. (x, y, z) is the BOTTOM tile; the run ascends `length`
 * tiles in `dir` and exits onto the landing tile at level z + 1.
 *   entry   = bottom - dir            (level z)
 *   tiles   = bottom + k * dir, k < length (level z, STAIRS_UP)
 *   holes   = same tiles at z + 1     (STAIRS_DOWN, no floor)
 *   landing = bottom + length * dir   (level z + 1)
 * The run is enclosed by walls on both sides and by a wall at the top end on
 * level z / a railing at the bottom end on level z + 1.
 */
export interface StairRun { x: number; y: number; z: number; dir: Dir4; length: number; burnt?: boolean; }

export function runTiles(run: StairRun): { x: number; y: number }[] {
  const d = DIR_VEC[run.dir];
  const out: { x: number; y: number }[] = [];
  for (let k = 0; k < run.length; k++) out.push({ x: run.x + d.x * k, y: run.y + d.y * k });
  return out;
}

export function runLanding(run: StairRun): { x: number; y: number; z: number } {
  const d = DIR_VEC[run.dir];
  return { x: run.x + d.x * run.length, y: run.y + d.y * run.length, z: run.z + 1 };
}

/** Every tile a run touches (entry, run tiles, landing) — used for the world's stair index. */
export function stairFootprint(run: StairRun): { x: number; y: number }[] {
  return [runEntry(run), ...runTiles(run), runLanding(run)];
}

export function runEntry(run: StairRun): { x: number; y: number; z: number } {
  const d = DIR_VEC[run.dir];
  return { x: run.x - d.x, y: run.y - d.y, z: run.z };
}

export function runTop(run: StairRun): { x: number; y: number } {
  const d = DIR_VEC[run.dir];
  return { x: run.x + d.x * (run.length - 1), y: run.y + d.y * (run.length - 1) };
}

export function tileInRun(run: StairRun, tx: number, ty: number): boolean {
  const d = DIR_VEC[run.dir];
  const k = d.x !== 0 ? (tx - run.x) * d.x : (ty - run.y) * d.y;
  const lateralOk = d.x !== 0 ? ty === run.y : tx === run.x;
  return lateralOk && k >= 0 && k < run.length;
}

/** Index of the run whose tiles contain (tx, ty) as stairs at `z` or as stairwell at `z`. */
export function findRunAt(world: WorldGrid, tx: number, ty: number, z: number): number {
  for (const i of world.stairsNear(tx, ty)) {
    const r = world.stairs[i] as StairRun;
    if ((r.z === z || r.z + 1 === z) && tileInRun(r, tx, ty)) return i;
  }
  return -1;
}

/** 0 at the bottom (entry) edge, 1 at the top (landing) edge; unclamped. */
export function stairProgress(run: StairRun, x: number, y: number): number {
  switch (run.dir) {
    case 'S': return (y - run.y) / run.length;
    case 'N': return (run.y + 1 - y) / run.length;
    case 'E': return (x - run.x) / run.length;
    case 'W': return (run.x + 1 - x) / run.length;
  }
}

/** World position along the run axis for a given progress (lateral coordinate kept). */
export function positionAtProgress(run: StairRun, t: number, lateral: number): { x: number; y: number } {
  switch (run.dir) {
    case 'S': return { x: lateral, y: run.y + t * run.length };
    case 'N': return { x: lateral, y: run.y + 1 - t * run.length };
    case 'E': return { x: run.x + t * run.length, y: lateral };
    case 'W': return { x: run.x + 1 - t * run.length, y: lateral };
  }
}

export function isAxisNS(run: StairRun): boolean {
  return run.dir === 'N' || run.dir === 'S';
}

/** Side railings never overwrite an existing wall / window / door. */
function wallIfEmpty(world: WorldGrid, ref: EdgeRef): void {
  const s = edgeStructure(world, ref.x, ref.y, ref.z, ref.edge);
  if (s === 'NONE') setEdgeStructure(world, ref, 'WALL', WallMat.RAILING);
  else if (s !== 'WALL') setEdgeStructure(world, ref, 'WALL', world.get(ref.edge === 'N' ? 'northId' : 'westId', ref.x, ref.y, ref.z));
}

/** The two lateral edges of a run tile. */
function sideEdges(run: StairRun, t: { x: number; y: number }, z: number): [EdgeRef, EdgeRef] {
  return DIR_VEC[run.dir].x === 0
    ? [{ x: t.x, y: t.y, z, edge: 'W' }, { x: t.x + 1, y: t.y, z, edge: 'W' }]
    : [{ x: t.x, y: t.y, z, edge: 'N' }, { x: t.x, y: t.y + 1, z, edge: 'N' }];
}

/** Material of the first real wall beside the run, so the wall under the landing matches the room. */
function enclosingWallMat(world: WorldGrid, run: StairRun): number {
  for (const t of runTiles(run)) {
    for (const e of sideEdges(run, t, run.z)) {
      if (edgeStructure(world, e.x, e.y, e.z, e.edge) === 'NONE') continue;
      const mat = world.get(e.edge === 'N' ? 'northId' : 'westId', e.x, e.y, e.z);
      if (mat !== WallMat.RAILING) return mat;
    }
  }
  return WallMat.PLASTER;
}

/** Write a stair run, its stairwell and its enclosing walls into the world. */
export function carveStairRun(world: WorldGrid, run: StairRun): void {
  const z = run.z;
  const topMat = enclosingWallMat(world, run);
  for (const t of runTiles(run)) {
    world.clearFlags(t.x, t.y, z, TileFlags.SOLID_FLOOR | TileFlags.BLOCKS_MOVEMENT);
    world.addFlags(t.x, t.y, z, TileFlags.STAIRS_UP);
    world.set('floorId', t.x, t.y, z, FloorMat.STAIRS);
    world.clearFlags(t.x, t.y, z + 1, TileFlags.SOLID_FLOOR | TileFlags.BLOCKS_MOVEMENT);
    world.addFlags(t.x, t.y, z + 1, TileFlags.STAIRS_DOWN);
    world.set('floorId', t.x, t.y, z + 1, FloorMat.NONE);
    for (const lvl of [z, z + 1]) for (const e of sideEdges(run, t, lvl)) wallIfEmpty(world, e);
  }
  const top = runTop(run);
  const landing = runLanding(run);
  const entry = runEntry(run);
  const topWall = edgeBetween(top.x, top.y, landing.x, landing.y, z);
  if (topWall) setEdgeStructure(world, topWall, 'WALL', topMat);
  const railing = edgeBetween(run.x, run.y, entry.x, entry.y, z + 1);
  if (railing) setEdgeStructure(world, railing, 'WALL', WallMat.RAILING);
  // Both openings of the run must stay passable.
  const bottomOpen = edgeBetween(run.x, run.y, entry.x, entry.y, z);
  if (bottomOpen) setEdgeStructure(world, bottomOpen, 'NONE');
  const topOpen = edgeBetween(top.x, top.y, landing.x, landing.y, z + 1);
  if (topOpen) setEdgeStructure(world, topOpen, 'NONE');
  world.addStair(run, stairFootprint(run));
}
