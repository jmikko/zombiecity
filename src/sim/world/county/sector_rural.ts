import { TileFlags } from '../../../core/types';
import { FloorMat, WallMat } from '../../../data/materials';
import { CAR_LOOT, type BuildingKind } from '../../../data/buildings_registry';
import { L } from '../../../data/rooms_registry';
import { lockFrontDoors } from '../proc_gen';
import type { Rect } from '../world_builder';
import { SECTOR_SIZE } from './county_plan';
import { fbm } from './county_terrain';
import { paintBase, paintCountyRoads, addBuilding, furnishAll, findSpot, sizeFor, lr, setFloor, areaFree, type SectorCtx } from './sector_common';
import { facingRoad, driveway, prop, scatterTrees, fenceRect, populateZombies, placeNpcs } from './sector_props';
import { farmCoop } from './sector_coop';

/** Countryside sectors: farms with fenced crops, meadows, deep forest with cabins, lake shores with docks. */

const OPEN = [FloorMat.GRASS, FloorMat.DIRT];
const WOODS = [FloorMat.GRASS, FloorMat.DIRT, FloorMat.FOREST];
const TRACTOR_LOOT = { rolls: [0, 2] as [number, number], entries: [L('Gasoline', 2), L('DuctTape', 1), L('Screwdriver', 1), L('Hammer', 0.6), L('LeatherGloves', 1)] };
const TENT_LOOT = { rolls: [0, 2] as [number, number], entries: [L('WaterBottle', 2), L('CannedBeans', 1), L('Lighter', 1), L('WoolHat', 1), L('RippedSheet', 1)] };

function inner(ctx: SectorCtx, pad = 4): Rect {
  return lr(ctx, pad, pad, SECTOR_SIZE - pad, SECTOR_SIZE - pad);
}

/** Place a building of `kind` on a free spot of `allowed` ground; returns false when nothing fits. */
function building(ctx: SectorCtx, kind: BuildingKind, area: Rect, allowed: readonly number[], margin = 2): boolean {
  const [w, h] = sizeFor(ctx, kind);
  const spot = findSpot(ctx, w, h, area, margin, allowed);
  if (!spot) return false;
  const plan = addBuilding(ctx, kind, spot, facingRoad(ctx, spot));
  driveway(ctx, plan);
  return true;
}

/** Striped, fenced crop field with a gate. */
function field(ctx: SectorCtx): void {
  const w = ctx.rng.int(14, 26);
  const h = ctx.rng.int(10, 18);
  const r = findSpot(ctx, w, h, inner(ctx, 3), 1, OPEN, 30);
  if (!r) return;
  const plowed = ctx.rng.chance(0.3);
  for (let y = r.y0; y < r.y1; y++) {
    for (let x = r.x0; x < r.x1; x++) setFloor(ctx.world, x, y, plowed || (y - r.y0) % 3 === 2 ? FloorMat.PLOWED : FloorMat.FIELD);
  }
  const gx = ctx.rng.int(r.x0 + 1, r.x1 - 2);
  fenceRect(ctx, r, WallMat.FENCE, (x, y) => y === r.y1 - 1 && (x === gx || x === gx + 1));
}

function farmstead(ctx: SectorCtx): void {
  const area = inner(ctx, 6);
  if (!building(ctx, 'FARMHOUSE', area, OPEN, 3)) return;
  const house = ctx.buildings[ctx.buildings.length - 1];
  if (!house) return;
  const near: Rect = { x0: house.rect.x0 - 18, y0: house.rect.y0 - 14, x1: house.rect.x1 + 18, y1: house.rect.y1 + 14 };
  building(ctx, 'BARN', near, OPEN, 2);
  for (let i = 0; i < 4; i++) prop(ctx, 'HAY_BALE', ctx.rng.int(near.x0, near.x1), ctx.rng.int(near.y0, near.y1));
  for (let t = 0; t < 10; t++) if (prop(ctx, 'TRACTOR', ctx.rng.int(near.x0, near.x1), ctx.rng.int(near.y0, near.y1), TRACTOR_LOOT)) break;
  prop(ctx, 'RAIN_BARREL', house.rect.x1, house.rect.y0 - 1);
}

function cabin(ctx: SectorCtx, allowed: readonly number[]): void {
  if (!building(ctx, 'CABIN', inner(ctx, 8), allowed, 2)) return;
  const c = ctx.buildings[ctx.buildings.length - 1];
  if (!c) return;
  prop(ctx, 'CAMPFIRE', c.rect.x1 + 2, c.rect.y1 + 1);
  if (ctx.rng.chance(0.5)) prop(ctx, 'TENT', c.rect.x0 - 3, c.rect.y1 + 1, TENT_LOOT);
}

/** Wooden docks reaching from the sand into the lake. */
function docks(ctx: SectorCtx): void {
  const w = ctx.world;
  let made = 0;
  for (let t = 0; t < 300 && made < 2; t++) {
    const x = ctx.rng.int(ctx.ox + 2, ctx.ox + SECTOR_SIZE - 3);
    const y = ctx.rng.int(ctx.oy + 2, ctx.oy + SECTOR_SIZE - 3);
    if (w.get('floorId', x, y, 0) !== FloorMat.SAND) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (w.get('floorId', x + dx, y + dy, 0) !== FloorMat.WATER) continue;
      for (let k = 1; k <= 5; k++) {
        const tx = x + dx * k;
        const ty = y + dy * k;
        if (w.get('floorId', tx, ty, 0) !== FloorMat.WATER) break;
        w.set('floorId', tx, ty, 0, FloorMat.BRIDGE);
        w.clearFlags(tx, ty, 0, TileFlags.BLOCKS_MOVEMENT);
      }
      made++;
      break;
    }
  }
}

export function genRuralSector(ctx: SectorCtx): void {
  const kind = ctx.sp.kind;
  const seed = ctx.plan.forestSeed;
  paintBase(ctx, kind === 'FOREST' ? FloorMat.FOREST : FloorMat.GRASS);
  paintCountyRoads(ctx);
  if (ctx.sp.coop) farmCoop(ctx);
  if (kind === 'FARM') {
    farmstead(ctx);
    if (ctx.rng.chance(0.35)) farmstead(ctx);
    for (let i = ctx.rng.int(3, 6); i > 0; i--) field(ctx);
  } else if (kind === 'FOREST') {
    if (ctx.rng.chance(0.45)) cabin(ctx, WOODS);
    if (ctx.rng.chance(0.15)) cabin(ctx, WOODS);
  } else if (kind === 'LAKE') {
    for (let i = ctx.rng.int(2, 4); i > 0; i--) cabin(ctx, [...WOODS, FloorMat.SAND]);
    docks(ctx);
  } else {
    if (ctx.rng.chance(0.5)) building(ctx, ctx.rng.chance(0.5) ? 'HOUSE' : 'FARMHOUSE', inner(ctx, 6), OPEN, 3);
    if (ctx.rng.chance(0.25)) building(ctx, 'BARN', inner(ctx, 6), OPEN, 2);
    if (ctx.rng.chance(0.4)) field(ctx);
  }
  furnishAll(ctx);
  if (ctx.sp.highway) highwayJam(ctx);
  scatterTrees(ctx, (x, y) => {
    const n = fbm(seed, x, y, 70);
    if (kind === 'FOREST') return 0.04 + Math.max(0, n - 0.3) * 0.45;
    if (kind === 'LAKE') return 0.02 + Math.max(0, n - 0.45) * 0.35;
    if (kind === 'FARM') return n > 0.7 ? 0.12 : 0.004;
    return n > 0.6 ? 0.14 : 0.008;
  });
  lockFrontDoors(ctx.world, ctx.rng, ctx.buildings, undefined);
  const outdoor = kind === 'FARM' ? 6 : kind === 'FOREST' ? 5 : kind === 'LAKE' ? 6 : 4;
  populateZombies(ctx, outdoor + (ctx.sp.highway ? 8 : 0), [0, 2]);
  placeNpcs(ctx);
}

/** Abandoned traffic on the interstate: cars and trucks in the lanes, some with loot. */
export function highwayJam(ctx: SectorCtx): void {
  const n = ctx.rng.int(4, 9);
  for (let i = 0; i < n; i++) {
    for (let t = 0; t < 20; t++) {
      const x = ctx.ox + ctx.rng.int(1, SECTOR_SIZE - 2);
      const y = ctx.oy + ctx.rng.int(41, 54);
      const f = ctx.world.get('floorId', x, y, 0);
      if (f !== FloorMat.ASPHALT || !areaFree(ctx, { x0: x, y0: y, x1: x + 1, y1: y + 1 }, 0, [FloorMat.ASPHALT])) continue;
      if (prop(ctx, ctx.rng.pick(['TRUCK', 'VAN', 'CAR', 'CAR_RED', 'CAR_WHITE']), x, y, CAR_LOOT)) break;
    }
  }
}
