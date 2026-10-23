import type { Rng } from '../../../core/rng';
import { TileFlags } from '../../../core/types';
import type { WorldGrid } from '../chunk_manager';
import { FloorMat, WallMat } from '../../../data/materials';
import { BUILDINGS, type BuildingKind } from '../../../data/buildings_registry';
import { inRect, type Rect } from '../world_builder';
import { generateBuilding, type BuildingPlan } from '../building_gen';
import { furnishBuilding } from '../proc_gen';
import { setEdgeStructure, edgeBetween } from '../tile_flags';
import type { ContainerSpawn, NpcSpawn, ZombieSpawn } from '../map_types';
import type { Dir4 } from '../stairs';
import { SECTOR_SIZE, isWater, type CountyPlan, type SectorPlan } from './county_plan';
import { lakeValue, riverCenterX, riverHalfWidth, fbm } from './county_terrain';

/** Shared state and helpers for every sector generator. */

export interface SectorCtx {
  world: WorldGrid;
  plan: CountyPlan;
  sp: SectorPlan;
  rng: Rng;
  ox: number;                 // tile origin of the sector
  oy: number;
  density: number;            // zombie density multiplier (difficulty)
  lootMult: number;           // loot roll multiplier (difficulty)
  containers: ContainerSpawn[];
  zombieSpawns: ZombieSpawn[];
  npcSpawns: NpcSpawn[];
  buildings: BuildingPlan[];
  nextBuildingId: number;
  wantHome: boolean;          // pick the player's home here
  home: BuildingPlan | null;
  features: { key: string; x: number; y: number; z: number }[];   // generators, rain barrels
}

export const ROAD_A = 43;     // county road band [43, 50) across the sector middle
export const ROAD_B = 50;
export const HIGHWAY_A = 40;  // interstate band [40, 56)
export const HIGHWAY_B = 56;

export function sectorRect(ctx: SectorCtx): Rect {
  return { x0: ctx.ox, y0: ctx.oy, x1: ctx.ox + SECTOR_SIZE, y1: ctx.oy + SECTOR_SIZE };
}

/** Local -> world rect. */
export function lr(ctx: SectorCtx, x0: number, y0: number, x1: number, y1: number): Rect {
  return { x0: ctx.ox + x0, y0: ctx.oy + y0, x1: ctx.ox + x1, y1: ctx.oy + y1 };
}

export function setFloor(world: WorldGrid, x: number, y: number, mat: number): void {
  world.set('floorId', x, y, 0, mat);
  world.addFlags(x, y, 0, TileFlags.SOLID_FLOOR);
  if (mat === FloorMat.WATER) world.addFlags(x, y, 0, TileFlags.BLOCKS_MOVEMENT);
}

/** Ground, river, lake, shores and banks for the whole sector. */
export function paintBase(ctx: SectorCtx, ground: number): void {
  const { world, plan } = ctx;
  for (let y = ctx.oy; y < ctx.oy + SECTOR_SIZE; y++) {
    const rc = ctx.sp.river ? riverCenterX(plan.river, y + 0.5) : 0;
    const rh = ctx.sp.river ? riverHalfWidth(plan.river, y + 0.5) : 0;
    for (let x = ctx.ox; x < ctx.ox + SECTOR_SIZE; x++) {
      let mat = ground;
      if (ground === FloorMat.FOREST && fbm(plan.forestSeed, x, y, 40) < 0.35) mat = FloorMat.GRASS;
      const dRiver = ctx.sp.river ? Math.abs(x + 0.5 - rc) - rh : 99;
      const lv = lakeValue(plan.lake, x, y);
      if (dRiver < 0 || lv < 1) mat = FloorMat.WATER;
      else if (lv < 1.08) mat = FloorMat.SAND;
      else if (dRiver < 1.5) mat = FloorMat.DIRT;
      setFloor(world, x, y, mat);
    }
  }
}

function isWaterTile(world: WorldGrid, x: number, y: number): boolean {
  return world.get('floorId', x, y, 0) === FloorMat.WATER;
}

/** Paint a road tile; over water it becomes a bridge deck. */
export function roadTile(world: WorldGrid, x: number, y: number, mat: number): void {
  if (isWaterTile(world, x, y) || world.get('floorId', x, y, 0) === FloorMat.BRIDGE) {
    world.set('floorId', x, y, 0, FloorMat.BRIDGE);
    world.clearFlags(x, y, 0, TileFlags.BLOCKS_MOVEMENT);
    return;
  }
  setFloor(world, x, y, mat);
}

/** Railings along every bridge edge that faces open water. */
export function railBridges(ctx: SectorCtx): void {
  const w = ctx.world;
  for (let y = ctx.oy; y < ctx.oy + SECTOR_SIZE; y++) {
    for (let x = ctx.ox; x < ctx.ox + SECTOR_SIZE; x++) {
      if (w.get('floorId', x, y, 0) !== FloorMat.BRIDGE) continue;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
        if (!isWater(ctx.plan, nx, ny) || w.get('floorId', nx, ny, 0) === FloorMat.BRIDGE) continue;
        const e = edgeBetween(x, y, nx, ny, 0);
        if (e) setEdgeStructure(w, e, 'WALL', WallMat.RAILING);
      }
    }
  }
}

const MAIN_ONLY = (t: number): boolean => t >= ROAD_A - 1 && t < ROAD_B + 1;

/**
 * A road band (shoulders + asphalt + dashed centre line) between local coords.
 * Shoulders never overwrite the asphalt of a crossing road; `crossing(t)` marks
 * stretches where no centre line is drawn (intersections).
 */
export function paintBand(
  ctx: SectorCtx, vertical: boolean, a: number, b: number, from: number, to: number, edgeMat: number, crossing = MAIN_ONLY,
): void {
  const mid = Math.floor((a + b - 1) / 2);
  const w = ctx.world;
  for (let t = from; t < to; t++) {
    for (let k = a; k < b; k++) {
      const x = ctx.ox + (vertical ? k : t);
      const y = ctx.oy + (vertical ? t : k);
      const cur = w.get('floorId', x, y, 0);
      const paved = cur === FloorMat.ASPHALT || cur === FloorMat.ROAD_LINE;
      const edge = k === a || k === b - 1;
      if (edge && paved) continue;
      const line = k === mid && t % 3 === 0 && !crossing(t);
      roadTile(w, x, y, edge ? edgeMat : line && !paved ? FloorMat.ROAD_LINE : FloorMat.ASPHALT);
    }
  }
}

/** County roads through a rural sector: half-bands from the centre to each linked edge, plus the interstate. */
export function paintCountyRoads(ctx: SectorCtx, edgeMat: number = FloorMat.GRAVEL): void {
  const r = ctx.sp.roads;
  const S = SECTOR_SIZE;
  if (r.N) paintBand(ctx, true, ROAD_A, ROAD_B, 0, ROAD_B, edgeMat);
  if (r.S) paintBand(ctx, true, ROAD_A, ROAD_B, ROAD_A, S, edgeMat);
  if (r.W) paintBand(ctx, false, ROAD_A, ROAD_B, 0, ROAD_B, edgeMat);
  if (r.E) paintBand(ctx, false, ROAD_A, ROAD_B, ROAD_A, S, edgeMat);
  if (ctx.sp.highway) paintHighway(ctx);
  railBridges(ctx);
}

export function paintHighway(ctx: SectorCtx): void {
  for (let lx = 0; lx < SECTOR_SIZE; lx++) {
    const crossing = (ctx.sp.roads.N || ctx.sp.roads.S) && lx >= ROAD_A && lx < ROAD_B;
    for (let k = HIGHWAY_A; k < HIGHWAY_B; k++) {
      const x = ctx.ox + lx;
      const y = ctx.oy + k;
      const d = k - HIGHWAY_A;
      let mat: number = FloorMat.ASPHALT;
      if (d === 0 || d === 15) mat = FloorMat.GRAVEL;
      else if ((d === 7 || d === 8) && !crossing) mat = FloorMat.CONCRETE;
      else if ((d === 4 || d === 11) && lx % 4 === 0 && !crossing) mat = FloorMat.ROAD_LINE;
      roadTile(ctx.world, x, y, mat);
    }
  }
}

/** Are all tiles of the rect (plus margin) dry, unbuilt ground of the given materials? */
export function areaFree(ctx: SectorCtx, r: Rect, margin: number, allowed: readonly number[]): boolean {
  const w = ctx.world;
  for (let y = r.y0 - margin; y < r.y1 + margin; y++) {
    for (let x = r.x0 - margin; x < r.x1 + margin; x++) {
      if (!inRect(sectorRect(ctx), x, y)) return false;
      if (w.has(x, y, 0, TileFlags.BLOCKS_MOVEMENT | TileFlags.INTERIOR_TILE)) return false;
      if (!allowed.includes(w.get('floorId', x, y, 0))) return false;
    }
  }
  return true;
}

/** Generate, furnish and register a building; returns its plan. */
export function addBuilding(ctx: SectorCtx, kind: BuildingKind, rect: Rect, front: Dir4): BuildingPlan {
  const id = ctx.nextBuildingId++;
  const plan = generateBuilding(ctx.world, ctx.rng, id, kind, rect, front);
  ctx.buildings.push(plan);
  return plan;
}

export function furnishAll(ctx: SectorCtx): void {
  for (const p of ctx.buildings) furnishBuilding(ctx.world, ctx.rng, p, ctx.containers);
  if (ctx.lootMult !== 1) {
    for (const c of ctx.containers) {
      const keep = c.keep ?? [];
      for (const s of c.loot) if (s.count > 1 && !keep.includes(s.itemId)) s.count = Math.max(1, Math.round(s.count * ctx.lootMult));
      const last = c.loot[c.loot.length - 1];
      if (ctx.lootMult < 1 && last && c.loot.length > 1 && !keep.includes(last.itemId) && ctx.rng.chance(1 - ctx.lootMult)) c.loot.pop();
    }
  }
}

/** Random rect of size w x h somewhere inside a local area that passes `areaFree`. */
export function findSpot(ctx: SectorCtx, w: number, h: number, area: Rect, margin: number, allowed: readonly number[], tries = 60): Rect | null {
  for (let i = 0; i < tries; i++) {
    const x0 = ctx.rng.int(area.x0, Math.max(area.x0, area.x1 - w));
    const y0 = ctx.rng.int(area.y0, Math.max(area.y0, area.y1 - h));
    const r = { x0, y0, x1: x0 + w, y1: y0 + h };
    if (areaFree(ctx, r, margin, allowed)) return r;
  }
  return null;
}

export function sizeFor(ctx: SectorCtx, kind: BuildingKind): [number, number] {
  const d = BUILDINGS[kind];
  return [ctx.rng.int(d.width[0], d.width[1]), ctx.rng.int(d.height[0], d.height[1])];
}

