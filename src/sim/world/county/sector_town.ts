import { TileFlags } from '../../../core/types';
import { FloorMat, WallMat } from '../../../data/materials';
import { CAR_LOOT, type BuildingKind } from '../../../data/buildings_registry';
import { L } from '../../../data/rooms_registry';
import { inRect, type Rect } from '../world_builder';
import { placeInLot, frontPath, lockFrontDoors } from '../proc_gen';
import type { BuildingPlan } from '../building_gen';
import { tileWalkable } from '../tile_flags';
import { SECTOR_SIZE, SIDE_VEC, sectorAt, type Side } from './county_plan';
import { paintBase, paintBand, railBridges, areaFree, addBuilding, furnishAll, lr, setFloor, type SectorCtx } from './sector_common';
import { facingRoad, driveway, prop, scatterTrees, fenceRect, populateZombies, placeNpcs } from './sector_props';

/**
 * Town-like sectors (downtown, town, suburb, village): a street grid of one
 * main cross (the county road band) and two minor roads each way, 16 lots
 * with a building program from the county plan, parks, parking lots, fenced
 * suburban yards, parked cars, dumpsters and fuel pumps.
 */

const BANDS: [number, number][] = [[19, 24], [43, 50], [72, 77]];
const BLOCKS: [number, number][] = [[0, 19], [24, 43], [50, 72], [77, 96]];
const DRY = [FloorMat.GRASS, FloorMat.DIRT, FloorMat.SAND];

export const DUMPSTER_LOOT = {
  rolls: [0, 2] as [number, number],
  entries: [L('Chips', 2), L('Soda', 2), L('RippedSheet', 2), L('EmptyBottle', 2), L('Battery', 1), L('WoodenPlank', 1), L('Nails', 1, 2, 6), L('Bread', 1)],
};

const crossing = (t: number): boolean => BANDS.some(([a, b]) => t >= a - 1 && t < b + 1);

function paintTownRoads(ctx: SectorCtx, village: boolean): void {
  const sp = ctx.sp;
  const sameTown = (side: Side): boolean => {
    const [dx, dy] = SIDE_VEC[side];
    const n = sectorAt(ctx.plan, sp.sx + dx, sp.sy + dy);
    return !!n && sp.townId >= 0 && n.townId === sp.townId && !village;
  };
  const S = SECTOR_SIZE;
  for (const [a, b] of BANDS) {
    const main = a === 43;
    if (!main && village) continue;
    const ext = (side: Side): boolean => (main ? sp.roads[side] || sameTown(side) : sameTown(side));
    paintBand(ctx, true, a, b, ext('N') ? 0 : 2, ext('S') ? S : S - 2, FloorMat.SIDEWALK, crossing);
    paintBand(ctx, false, a, b, ext('W') ? 0 : 2, ext('E') ? S : S - 2, FloorMat.SIDEWALK, crossing);
  }
  railBridges(ctx);
}

function lotRects(ctx: SectorCtx): Rect[] {
  const out: Rect[] = [];
  for (const [y0, y1] of BLOCKS) for (const [x0, x1] of BLOCKS) out.push(lr(ctx, x0, y0, x1, y1));
  return out;
}

function park(ctx: SectorCtx, lot: Rect): void {
  const inner = { x0: lot.x0 + 1, y0: lot.y0 + 1, x1: lot.x1 - 1, y1: lot.y1 - 1 };
  for (let i = 0; i < ctx.rng.int(2, 4); i++) prop(ctx, 'PICNIC_TABLE', ctx.rng.int(inner.x0 + 2, inner.x1 - 3), ctx.rng.int(inner.y0 + 2, inner.y1 - 3));
  scatterTrees(ctx, (x, y) => (inRect(inner, x, y) ? 0.07 : 0));
}

function parkingLot(ctx: SectorCtx, lot: Rect): void {
  for (let y = lot.y0 + 1; y < lot.y1 - 1; y++) {
    for (let x = lot.x0 + 1; x < lot.x1 - 1; x++) setFloor(ctx.world, x, y, (x - lot.x0) % 4 === 0 ? FloorMat.ROAD_LINE : FloorMat.ASPHALT);
  }
  for (let i = 0; i < ctx.rng.int(3, 7); i++) prop(ctx, 'CAR', ctx.rng.int(lot.x0 + 2, lot.x1 - 3), ctx.rng.int(lot.y0 + 2, lot.y1 - 3), CAR_LOOT);
}

/** Two fuel pumps on the forecourt between a gas station and its road. */
function pumps(ctx: SectorCtx, p: BuildingPlan): void {
  const d = p.frontDoor;
  const r = p.rect;
  const out: [number, number][] = d.edge === 'N'
    ? (d.y === r.y0 ? [[d.x - 2, r.y0 - 3], [d.x + 2, r.y0 - 3]] : [[d.x - 2, r.y1 + 2], [d.x + 2, r.y1 + 2]])
    : (d.x === r.x0 ? [[r.x0 - 3, d.y - 2], [r.x0 - 3, d.y + 2]] : [[r.x1 + 2, d.y - 2], [r.x1 + 2, d.y + 2]]);
  for (const [x, y] of out) {
    if (!tileWalkable(ctx.world, x, y, 0) || ctx.world.has(x, y, 0, TileFlags.INTERIOR_TILE)) continue;
    setFloor(ctx.world, x, y, FloorMat.CONCRETE);
    prop(ctx, 'PUMP', x, y);
  }
}

/** A dumpster against the back wall of a building. */
function dumpster(ctx: SectorCtx, p: BuildingPlan): void {
  const r = p.rect;
  const back = p.frontDoor.edge === 'N' && p.frontDoor.y === r.y1 ? r.y0 - 1 : r.y1;
  const x = ctx.rng.int(r.x0 + 1, r.x1 - 2);
  prop(ctx, 'DUMPSTER', x, back, DUMPSTER_LOOT);
}

const OUTDOOR: Record<string, number> = { DOWNTOWN: 46, TOWN: 34, SUBURB: 24, VILLAGE: 12 };
const CARS: Record<string, number> = { DOWNTOWN: 10, TOWN: 7, SUBURB: 4, VILLAGE: 2 };

export function genTownSector(ctx: SectorCtx): void {
  const sp = ctx.sp;
  const village = sp.kind === 'VILLAGE';
  paintBase(ctx, village ? FloorMat.FOREST : FloorMat.GRASS);
  paintTownRoads(ctx, village);
  const lots = lotRects(ctx);
  const empties: Rect[] = [];
  const houseLots = new Map<BuildingPlan, Rect>();
  lots.forEach((lot, i) => {
    const kind = sp.lots[i] ?? 'EMPTY';
    const inner = { x0: lot.x0 + 1, y0: lot.y0 + 1, x1: lot.x1 - 1, y1: lot.y1 - 1 };
    if (kind === 'EMPTY' || !areaFree(ctx, inner, 0, [...DRY, FloorMat.FOREST])) { empties.push(lot); return; }
    const front = facingRoad(ctx, lot);
    const rect = placeInLot(ctx.rng, lot, kind as BuildingKind, front);
    const plan = addBuilding(ctx, kind as BuildingKind, rect, front);
    if (village) driveway(ctx, plan, FloorMat.GRAVEL);
    else frontPath(ctx.world, plan, lot);
    if (kind === 'HOUSE' || kind === 'CABIN') houseLots.set(plan, lot);
  });
  if (ctx.wantHome) {
    const houses = ctx.buildings.filter((b) => b.kind === 'HOUSE');
    const cx = ctx.ox + 48;
    const cy = ctx.oy + 48;
    houses.sort((a, b) => Math.abs(a.rect.x0 - cx) + Math.abs(a.rect.y0 - cy) - Math.abs(b.rect.x0 - cx) - Math.abs(b.rect.y0 - cy));
    ctx.home = houses[0] ?? ctx.buildings[0] ?? null;
  }
  furnishAll(ctx);
  for (const lot of empties) {
    if (sp.kind === 'DOWNTOWN') parkingLot(ctx, lot);
    else if (!village) park(ctx, lot);
  }
  // Picket fences around suburban back yards (the street side stays open).
  if (sp.kind === 'SUBURB') {
    for (const [plan, lot] of houseLots) {
      if (!ctx.rng.chance(0.6)) continue;
      const f = facingRoad(ctx, plan.rect);
      fenceRect(ctx, lot, WallMat.FENCE, (x, y) => (f === 'N' && y === lot.y0) || (f === 'S' && y === lot.y1 - 1) ||
        (f === 'W' && x === lot.x0) || (f === 'E' && x === lot.x1 - 1));
    }
  }
  for (const p of ctx.buildings) {
    if (p.kind === 'GAS_STATION') pumps(ctx, p);
    if ((sp.kind === 'DOWNTOWN' || sp.kind === 'TOWN') && p.kind !== 'HOUSE' && ctx.rng.chance(0.5)) dumpster(ctx, p);
  }
  for (let i = 0; i < (CARS[sp.kind] ?? 3); i++) {
    for (let t = 0; t < 20; t++) {
      const x = ctx.rng.int(ctx.ox, ctx.ox + SECTOR_SIZE - 1);
      const y = ctx.rng.int(ctx.oy, ctx.oy + SECTOR_SIZE - 1);
      if (ctx.world.get('floorId', x, y, 0) !== FloorMat.ASPHALT) continue;
      if (prop(ctx, ctx.rng.pick(['CAR', 'CAR_RED', 'CAR_WHITE', 'CAR_TAXI', 'CAR_POLICE', 'VAN', 'TRUCK']), x, y, CAR_LOOT)) break;
    }
  }
  scatterTrees(ctx, (x, y) => (village ? 0.05 + (ctx.world.get('floorId', x, y, 0) === FloorMat.FOREST ? 0.08 : 0) : 0.012));
  lockFrontDoors(ctx.world, ctx.rng, ctx.buildings, ctx.home ?? undefined);
  populateZombies(ctx, OUTDOOR[sp.kind] ?? 20, sp.kind === 'DOWNTOWN' ? [1, 3] : [0, 2], { RIOT: sp.kind === 'DOWNTOWN' ? 4 : 0 });
  placeNpcs(ctx);
}
