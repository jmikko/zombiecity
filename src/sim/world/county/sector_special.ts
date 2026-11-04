import { TileFlags } from '../../../core/types';
import { FloorMat, WallMat } from '../../../data/materials';
import { CAR_LOOT, type BuildingKind } from '../../../data/buildings_registry';
import { L } from '../../../data/rooms_registry';
import { lockFrontDoors } from '../proc_gen';
import type { Rect } from '../world_builder';
import { SECTOR_SIZE, type CountyPlan, type Landmark } from './county_plan';
import { paintBase, paintCountyRoads, addBuilding, furnishAll, findSpot, sizeFor, lr, setFloor, areaFree, ROAD_A, ROAD_B, type SectorCtx } from './sector_common';
import { facingRoad, driveway, prop, scatterTrees, fenceRect, populateZombies, placeNpcs } from './sector_props';
import { highwayJam } from './sector_rural';
import { fbm } from './county_terrain';
import { genPrison } from './sector_prison';

/** Hand-designed special sectors: industrial park, trailer park, military base, radio station, truck stop, prison. */

const PAVED: number[] = [FloorMat.GRASS, FloorMat.DIRT, FloorMat.CONCRETE];
const MIL_LOOT = { rolls: [1, 2] as [number, number], entries: [L('MRE', 3, 1, 2), L('WaterBottle', 2), L('RifleAmmo', 1.5, 4, 10), L('Bandage', 2), L('CamoJacket', 0.6), L('CombatBoots', 0.6)] };
const CRATE_LOOT = { rolls: [0, 2] as [number, number], entries: [L('WoodenPlank', 2, 2, 4), L('Nails', 2, 4, 10), L('Gasoline', 1), L('DuctTape', 1), L('Battery', 1)] };

/** Helipad rect (local coords) inside the military compound — the campaign extraction point. */
export const HELIPAD_LOCAL: Rect = { x0: 58, y0: 60, x1: 69, y1: 71 };

export function helipadCenter(plan: CountyPlan): { x: number; y: number } | null {
  const base = plan.landmarks.find((l: Landmark) => l.id === 'military');
  if (!base) return null;
  return { x: base.sx * SECTOR_SIZE + (HELIPAD_LOCAL.x0 + HELIPAD_LOCAL.x1) / 2, y: base.sy * SECTOR_SIZE + (HELIPAD_LOCAL.y0 + HELIPAD_LOCAL.y1) / 2 };
}

function paint(ctx: SectorCtx, r: Rect, mat: number): void {
  for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) {
    if (!ctx.world.has(x, y, 0, TileFlags.BLOCKS_MOVEMENT | TileFlags.INTERIOR_TILE)) setFloor(ctx.world, x, y, mat);
  }
}

function place(ctx: SectorCtx, kind: BuildingKind, area: Rect, allowed = PAVED, margin = 2): boolean {
  const [w, h] = sizeFor(ctx, kind);
  const spot = findSpot(ctx, w, h, area, margin, allowed);
  if (!spot) return false;
  const p = addBuilding(ctx, kind, spot, facingRoad(ctx, spot));
  driveway(ctx, p, FloorMat.CONCRETE);
  return true;
}

/** Gate gaps where the county road band crosses a compound fence. */
const gate = (x0: number, x1: number) => (v: number): boolean => v >= x0 && v < x1;

function industrial(ctx: SectorCtx): void {
  const yard = lr(ctx, 6, 6, 90, 90);
  for (let i = 0; i < 5; i++) place(ctx, ctx.rng.chance(0.6) ? 'WAREHOUSE' : 'FACTORY', yard, PAVED, 3);
  for (const b of ctx.buildings) {
    const apron = { x0: b.rect.x0 - 3, y0: b.rect.y0 - 3, x1: b.rect.x1 + 3, y1: b.rect.y1 + 3 };
    paint(ctx, apron, FloorMat.CONCRETE);
    const g = gate(ctx.ox + ROAD_A, ctx.ox + ROAD_B);
    fenceRect(ctx, { x0: apron.x0 - 1, y0: apron.y0 - 1, x1: apron.x1 + 1, y1: apron.y1 + 1 }, WallMat.CHAINLINK,
      (x, y) => g(x) || g(y) || Math.abs(x - (b.frontDoor.x)) <= 2 || Math.abs(y - b.frontDoor.y) <= 2);
    for (let k = 0; k < 2; k++) prop(ctx, ctx.rng.chance(0.5) ? 'TRUCK' : 'DUMPSTER', ctx.rng.int(apron.x0, apron.x1 - 1), ctx.rng.int(apron.y0, apron.y1 - 1), CAR_LOOT);
    prop(ctx, 'CRATE', apron.x0, apron.y1 - 1, CRATE_LOOT);
  }
}

function trailerPark(ctx: SectorCtx): void {
  for (const ly of [20, 66, 80]) {
    for (let lx = 6; lx < 90; lx++) if (lx < ROAD_A - 1 || lx > ROAD_B) setFloor(ctx.world, ctx.ox + lx, ctx.oy + ly, FloorMat.GRAVEL);
    for (let lx = 6; lx < 86; lx += 14) {
      for (const dy of [-6, 2]) {
        const r = lr(ctx, lx, ly + dy, lx + 8, ly + dy + 4);
        if (!areaFree(ctx, r, 1, [FloorMat.GRASS, FloorMat.DIRT])) continue;
        addBuilding(ctx, 'TRAILER', r, dy < 0 ? 'S' : 'N');
      }
    }
  }
  for (let i = 0; i < 5; i++) prop(ctx, 'PICNIC_TABLE', ctx.ox + ctx.rng.int(6, 88), ctx.oy + ctx.rng.int(6, 88));
  for (let i = 0; i < 4; i++) prop(ctx, ctx.rng.pick(['CAR', 'CAR_RED', 'CAR_WHITE', 'TRUCK']), ctx.ox + ctx.rng.int(6, 88), ctx.oy + ctx.rng.pick([20, 66, 80]), CAR_LOOT);
}

function military(ctx: SectorCtx): void {
  const c = lr(ctx, 8, 8, 88, 88);
  paint(ctx, lr(ctx, 12, 12, 84, 84), FloorMat.CONCRETE);
  const hp = lr(ctx, HELIPAD_LOCAL.x0, HELIPAD_LOCAL.y0, HELIPAD_LOCAL.x1, HELIPAD_LOCAL.y1);
  for (let y = hp.y0; y < hp.y1; y++) {
    for (let x = hp.x0; x < hp.x1; x++) {
      const lx = x - hp.x0;
      const ly = y - hp.y0;
      const h = (lx === 3 || lx === 7) && ly >= 3 && ly <= 7 || (ly === 5 && lx > 3 && lx < 7);
      setFloor(ctx.world, x, y, h ? FloorMat.ROAD_LINE : FloorMat.HELIPAD);
    }
  }
  const g = gate(ctx.ox + ROAD_A - 1, ctx.ox + ROAD_B + 1);
  fenceRect(ctx, c, WallMat.CHAINLINK, (x, y) => g(x) || g(y));
  const keep: Rect = { x0: hp.x0 - 2, y0: hp.y0 - 2, x1: hp.x1 + 2, y1: hp.y1 + 2 };
  const free = (r: Rect): boolean => r.x1 <= keep.x0 || r.x0 >= keep.x1 || r.y1 <= keep.y0 || r.y0 >= keep.y1;
  const inside = lr(ctx, 14, 14, 82, 82);
  for (const kind of ['MILITARY_HQ', 'BARRACKS', 'BARRACKS'] as BuildingKind[]) {
    for (let t = 0; t < 30; t++) {
      const [w, h] = sizeFor(ctx, kind);
      const spot = findSpot(ctx, w, h, inside, 2, PAVED, 5);
      if (spot && free(spot)) { addBuilding(ctx, kind, spot, facingRoad(ctx, spot)); break; }
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = ctx.rng.int(inside.x0, inside.x1 - 1);
    const y = ctx.rng.int(inside.y0, inside.y1 - 1);
    if (free({ x0: x, y0: y, x1: x + 1, y1: y + 1 })) prop(ctx, 'TENT', x, y, MIL_LOOT);
  }
  for (let i = 0; i < 3; i++) prop(ctx, 'TRUCK', ctx.rng.int(inside.x0, inside.x1 - 1), ctx.rng.int(inside.y0, inside.y1 - 1), MIL_LOOT);
  // Sandbag nests flank each gate.
  for (const [lx, ly] of [[ROAD_A - 2, 10], [ROAD_B + 1, 10], [ROAD_A - 2, 85], [ROAD_B + 1, 85], [10, ROAD_A - 2], [10, ROAD_B + 1], [85, ROAD_A - 2], [85, ROAD_B + 1]]) {
    prop(ctx, 'SANDBAGS', ctx.ox + (lx as number), ctx.oy + (ly as number));
  }
}

function radioStation(ctx: SectorCtx): void {
  const clearing = lr(ctx, 24, 18, 72, 40);
  paint(ctx, clearing, FloorMat.GRASS);
  const spot = findSpot(ctx, 12, 9, clearing, 2, [FloorMat.GRASS, FloorMat.DIRT], 80) ?? clearing;
  const p = addBuilding(ctx, 'RADIO_STATION', { x0: spot.x0, y0: spot.y0, x1: spot.x0 + 12, y1: spot.y0 + 9 }, facingRoad(ctx, spot));
  driveway(ctx, p);
  prop(ctx, 'RADIO_MAST', p.rect.x1 + 4, p.rect.y0 + 2);
  prop(ctx, 'GENERATOR', p.rect.x1 + 1, p.rect.y1 - 2);
  fenceRect(ctx, { x0: p.rect.x0 - 4, y0: p.rect.y0 - 4, x1: p.rect.x1 + 7, y1: p.rect.y1 + 4 }, WallMat.CHAINLINK,
    (x, y) => Math.abs(x - p.frontDoor.x) <= 1 || Math.abs(y - p.frontDoor.y) <= 1);
}

function truckStop(ctx: SectorCtx): void {
  const south = ctx.rng.chance(0.5);
  const area = south ? lr(ctx, 4, 60, 92, 92) : lr(ctx, 4, 4, 92, 36);
  paint(ctx, area, FloorMat.ASPHALT);
  for (const kind of ['GAS_STATION', 'DINER', 'MOTEL'] as BuildingKind[]) place(ctx, kind, area, [FloorMat.ASPHALT], 2);
  for (let i = 0; i < 6; i++) prop(ctx, ctx.rng.pick(['TRUCK', 'VAN', 'CAR', 'CAR_RED', 'CAR_WHITE']), ctx.rng.int(area.x0, area.x1 - 1), ctx.rng.int(area.y0, area.y1 - 1), CAR_LOOT);
  for (const b of ctx.buildings.filter((it) => it.kind === 'GAS_STATION')) {
    for (const dx of [-3, 3]) prop(ctx, 'PUMP', b.frontDoor.x + dx, south ? b.rect.y0 - 3 : b.rect.y1 + 2);
  }
}

export function genSpecialSector(ctx: SectorCtx): void {
  const kind = ctx.sp.kind;
  paintBase(ctx, kind === 'RADIO' ? FloorMat.FOREST : FloorMat.GRASS);
  paintCountyRoads(ctx);
  if (kind === 'INDUSTRIAL') industrial(ctx);
  else if (kind === 'TRAILER_PARK') trailerPark(ctx);
  else if (kind === 'MILITARY') military(ctx);
  else if (kind === 'RADIO') radioStation(ctx);
  else if (kind === 'PRISON') genPrison(ctx);
  else truckStop(ctx);
  furnishAll(ctx);
  if (ctx.sp.highway) highwayJam(ctx);
  const seed = ctx.plan.forestSeed;
  const walled = (x: number, y: number): boolean => kind === 'PRISON' && x - ctx.ox >= 5 && x - ctx.ox < 91 && y - ctx.oy >= 5 && y - ctx.oy < 91;
  scatterTrees(ctx, (x, y) => (kind === 'RADIO' ? 0.04 + Math.max(0, fbm(seed, x, y, 70) - 0.3) * 0.4 : walled(x, y) ? 0 : 0.01));
  lockFrontDoors(ctx.world, ctx.rng, ctx.buildings, undefined);
  const outdoor: Record<string, number> = { INDUSTRIAL: 16, TRAILER_PARK: 16, MILITARY: 24, RADIO: 4, TRUCK_STOP: 12, PRISON: 30 };
  const inside: [number, number] = kind === 'MILITARY' ? [1, 3] : kind === 'TRAILER_PARK' ? [0, 1] : kind === 'PRISON' ? [5, 9] : [0, 2];
  const extra = kind === 'MILITARY' ? { SOLDIER: 160 } : kind === 'PRISON' ? { RIOT: 22, BRUTE: 6 } : undefined;
  populateZombies(ctx, outdoor[kind] ?? 8, inside, extra);
  placeNpcs(ctx);
}
