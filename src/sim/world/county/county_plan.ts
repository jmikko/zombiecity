import { Rng, hashSeed } from '../../../core/rng';
import { isLake, isRiver, riverCenterX, riverHalfWidth, fbm, type LakeSpec, type RiverSpec } from './county_terrain';
import { routeRoad } from './county_roads';
import { planPrisonAndCoops } from './county_landmarks';
import type { BuildingKind } from '../../../data/buildings_registry';

/**
 * Macro plan of the county: a 12 x 12 grid of 96-tile sectors (1152 x 1152
 * tiles, 144x the original neighbourhood). The layout is a designed template
 * with seeded variation: a river meanders north-south, an interstate crosses
 * east-west, the county seat (3x3 sectors) sits east of the river, a smaller
 * town south-west, a forest village, a lake with cabins, farms on the southern
 * plain, an industrial strip, a trailer park, a radio station in the hills and
 * a military base in the far south-east. County roads link everything.
 */

export const COUNTY_SECTORS = 12;
export const SECTOR_SIZE = 96;
export const SECTOR_CHUNKS = 3;

export type SectorKind =
  | 'DOWNTOWN' | 'TOWN' | 'SUBURB' | 'VILLAGE' | 'FARM' | 'FIELDS' | 'FOREST' | 'LAKE'
  | 'INDUSTRIAL' | 'TRAILER_PARK' | 'MILITARY' | 'RADIO' | 'TRUCK_STOP' | 'PRISON';
export type Side = 'N' | 'E' | 'S' | 'W';
export const SIDES: readonly Side[] = ['N', 'E', 'S', 'W'];
export const SIDE_VEC: Record<Side, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
export const OPPOSITE: Record<Side, Side> = { N: 'S', S: 'N', E: 'W', W: 'E' };

export type LotKind = BuildingKind | 'EMPTY';

export interface SectorPlan {
  sx: number;
  sy: number;
  kind: SectorKind;
  roads: Record<Side, boolean>;   // a road leaves through the middle of this edge
  highway: boolean;               // the interstate crosses this sector east-west
  townId: number;                 // index into towns, -1 outside towns
  lots: LotKind[];                // building program (town-like sectors)
  river: boolean;                 // the river touches this sector
  npcs: { archetype: string; groupId: number }[];  // survivors living here
  coop?: boolean;                 // a farm co-op store stands here (rural sectors)
}

export interface Town { id: number; name: string; sx0: number; sy0: number; w: number; h: number; }
export interface Landmark { id: string; name: string; sx: number; sy: number; }

export interface CountyPlan {
  seed: number;
  name: string;
  size: number;
  sectors: SectorPlan[];
  towns: Town[];
  landmarks: Landmark[];
  river: RiverSpec;
  lake: LakeSpec;
  highwayRow: number;
  forestSeed: number;
}

const COUNTY_NAMES = ['Knox', 'Ashford', 'Halden', 'Greer', 'Marlow', 'Bexley', 'Corrin', 'Dunmore'];
const BIG_TOWNS = ['Ashford', 'Riverton', 'Fairhaven', 'Brookdale', 'Westbury'];
const SMALL_TOWNS = ['Millbrook', 'Oak Ridge', 'Cedar Falls', 'Elkton', 'Hollis'];
const VILLAGES = ['Pine Hollow', 'Fern Gully', 'Birchwood', 'Stony Creek'];

export function sectorAt(plan: CountyPlan, sx: number, sy: number): SectorPlan | null {
  if (sx < 0 || sy < 0 || sx >= plan.size || sy >= plan.size) return null;
  return plan.sectors[sx + sy * plan.size] ?? null;
}

function riverTouches(r: RiverSpec, sx: number, sy: number, margin = 0): boolean {
  for (let y = sy * SECTOR_SIZE; y < (sy + 1) * SECTOR_SIZE; y += 4) {
    const cx = riverCenterX(r, y);
    const hw = riverHalfWidth(r, y) + margin;
    if (cx + hw >= sx * SECTOR_SIZE && cx - hw < (sx + 1) * SECTOR_SIZE) return true;
  }
  return false;
}

function lakeCovers(l: LakeSpec, sx: number, sy: number): number {
  let n = 0;
  for (let y = 0; y < SECTOR_SIZE; y += 8) for (let x = 0; x < SECTOR_SIZE; x += 8) if (isLake(l, sx * SECTOR_SIZE + x, sy * SECTOR_SIZE + y)) n++;
  return n / 144;
}

const TOWN_EXTRAS = ['SCHOOL', 'CHURCH', 'CLINIC', 'HARDWARE_STORE', 'FIRE_STATION', 'MOTEL', 'GAS_STATION', 'POLICE_STATION'] as const;

function townLots(rng: Rng, kind: SectorKind, extras: LotKind[]): LotKind[] {
  const take = (): LotKind => extras.shift() ?? 'HOUSE';
  let lots: LotKind[];
  if (kind === 'DOWNTOWN') {
    lots = ['POLICE_STATION', 'HOSPITAL', 'OFFICE', 'LIBRARY', 'APARTMENTS', 'APARTMENTS', 'STRIP_MALL', 'DINER', 'GROCERY',
      'HARDWARE_STORE', 'FIRE_STATION', 'CHURCH', 'GAS_STATION', 'BAR', 'EMPTY', 'APARTMENTS'];
  } else if (kind === 'TOWN') {
    lots = ['APARTMENTS', 'APARTMENTS', 'DINER', 'GROCERY', take(), take(), 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE',
      'HOUSE', 'HOUSE', 'EMPTY', 'EMPTY'];
  } else if (kind === 'SUBURB') {
    lots = [rng.chance(0.5) ? 'GROCERY' : 'GAS_STATION', take(), 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE',
      'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'EMPTY', 'EMPTY'];
  } else {
    lots = ['GROCERY', 'CHURCH', 'GAS_STATION', 'DINER', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'CABIN', 'CABIN',
      'EMPTY', 'EMPTY', 'EMPTY', 'EMPTY'];
  }
  return rng.shuffle(lots);
}

function blankSector(sx: number, sy: number): SectorPlan {
  return { sx, sy, kind: 'FIELDS', roads: { N: false, E: false, S: false, W: false }, highway: false, townId: -1, lots: [], river: false, npcs: [] };
}

export function buildCountyPlan(seed: number): CountyPlan {
  const rng = new Rng(hashSeed(`county:${seed}`));
  const size = COUNTY_SECTORS;
  const S = SECTOR_SIZE;
  const highwayRow = rng.int(6, 7);
  const river: RiverSpec = {
    baseX: rng.range(4.5, 5.0) * S, amp1: rng.range(38, 55), freq1: rng.range(0.0045, 0.0065), phase1: rng.range(0, 6.28),
    amp2: rng.range(10, 18), freq2: rng.range(0.015, 0.022), phase2: rng.range(0, 6.28), width: rng.range(8, 11),
  };
  const lake: LakeSpec = { cx: rng.range(10.2, 10.7) * S, cy: rng.range(1.0, 1.3) * S, rx: rng.range(62, 76), ry: rng.range(40, 50), wobble: 0.12, phase: rng.range(0, 6.28) };
  const forestSeed = hashSeed(`forest:${seed}`);
  const sectors: SectorPlan[] = [];
  for (let sy = 0; sy < size; sy++) for (let sx = 0; sx < size; sx++) sectors.push(blankSector(sx, sy));
  const at = (sx: number, sy: number): SectorPlan => sectors[sx + sy * size] as SectorPlan;
  for (const s of sectors) {
    s.river = riverTouches(river, s.sx, s.sy, 2);
    if (s.sy === highwayRow) s.highway = true;
  }

  // Towns.
  const towns: Town[] = [];
  const bigName = rng.pick(BIG_TOWNS);
  const big: Town = { id: 0, name: bigName, sx0: rng.int(7, 8), sy0: highwayRow - 4, w: 3, h: 3 };
  const small: Town = { id: 1, name: rng.pick(SMALL_TOWNS), sx0: 1, sy0: highwayRow + 2, w: 2, h: 2 };
  towns.push(big, small);
  // 4 town sectors take 2 extras and 4 suburbs 1 each: all 12 get placed. The gun store and the
  // warehouse are slotted in with their own generator so the plan's RNG stream stays unchanged.
  const bigExtras: LotKind[] = rng.shuffle([...TOWN_EXTRAS, 'SCHOOL', 'MOTEL']);
  const extraRng = new Rng(hashSeed(`extras:${seed}`));
  for (const k of ['GUN_STORE', 'WAREHOUSE'] as const) bigExtras.splice(extraRng.int(0, bigExtras.length), 0, k);
  for (let dy = 0; dy < big.h; dy++) {
    for (let dx = 0; dx < big.w; dx++) {
      const s = at(big.sx0 + dx, big.sy0 + dy);
      s.townId = big.id;
      s.kind = dx === 1 && dy === 1 ? 'DOWNTOWN' : dx === 1 || dy === 1 ? 'TOWN' : 'SUBURB';
    }
  }
  const smallExtras: LotKind[] = rng.shuffle([...TOWN_EXTRAS]);
  for (let dy = 0; dy < small.h; dy++) {
    for (let dx = 0; dx < small.w; dx++) {
      const s = at(small.sx0 + dx, small.sy0 + dy);
      s.townId = small.id;
      s.kind = dx === 1 && dy === 0 ? 'TOWN' : 'SUBURB';
    }
  }

  const landmarks: Landmark[] = [];
  const free = (sx: number, sy: number): boolean => {
    const s = sectorAt({ sectors, size } as CountyPlan, sx, sy);
    return !!s && s.kind === 'FIELDS' && !s.river && !s.highway && lakeCovers(lake, sx, sy) < 0.05;
  };
  const place = (id: string, name: string, kind: SectorKind, candidates: [number, number][]): SectorPlan => {
    const ok = candidates.filter(([x, y]) => free(x, y));
    const [sx, sy] = ok.length > 0 ? rng.pick(ok) : (candidates[0] as [number, number]);
    const s = at(sx, sy);
    s.kind = kind;
    landmarks.push({ id, name, sx, sy });
    return s;
  };
  const village = place('village', rng.pick(VILLAGES), 'VILLAGE', [[1, 1], [2, 1], [1, 2], [2, 2]]);
  village.townId = 2;
  towns.push({ id: 2, name: landmarks[0]?.name ?? 'Village', sx0: village.sx, sy0: village.sy, w: 1, h: 1 });
  place('radio', 'WKNX Radio Station', 'RADIO', [[1, 4], [2, 4], [1, 3], [3, 4], [3, 2]]);
  place('military', 'Fort Halden', 'MILITARY', [[10, 10], [10, 11], [11, 10], [9, 11]]);
  place('trailers', 'Sunny Acres Trailer Park', 'TRAILER_PARK', [[10, highwayRow + 1], [11, highwayRow + 1], [10, highwayRow - 1]]);
  for (const dx of [0, 1]) {
    const sx = big.sx0 + dx;
    if (free(sx, highwayRow - 1)) at(sx, highwayRow - 1).kind = 'INDUSTRIAL';
  }
  landmarks.push({ id: 'industrial', name: `${bigName} Industrial Park`, sx: big.sx0, sy: highwayRow - 1 });
  for (const sx of [rng.int(1, 2), rng.int(9, 10)]) {
    const s = at(sx, highwayRow);
    if (!s.river) { s.kind = 'TRUCK_STOP'; landmarks.push({ id: `truckstop${sx}`, name: 'Truck Stop', sx, sy: highwayRow }); }
  }

  // Biomes for everything left: lake shores, northern forest, southern farmland.
  for (const s of sectors) {
    if (s.kind !== 'FIELDS') continue;
    const lakeShare = lakeCovers(lake, s.sx, s.sy);
    const forest = fbm(forestSeed, s.sx * S + 48, s.sy * S + 48, 260);
    if (lakeShare > 0.08) s.kind = 'LAKE';
    else if (s.sy < highwayRow && (s.sx <= 4 || s.sy <= 1 || forest > 0.62)) s.kind = 'FOREST';
    else if (s.sy > highwayRow && rng.chance(0.65)) s.kind = 'FARM';
    else if (forest > 0.66) s.kind = 'FOREST';
  }
  const lakeSector = sectors.filter((s) => s.kind === 'LAKE').sort((a, b) => lakeCovers(lake, a.sx, a.sy) - lakeCovers(lake, b.sx, b.sy))[0];
  if (lakeSector) landmarks.push({ id: 'lake', name: 'Silver Lake', sx: lakeSector.sx, sy: lakeSector.sy });

  // Lot programs.
  for (const s of sectors) {
    if (s.townId === big.id) s.lots = townLots(rng, s.kind, bigExtras);
    else if (s.townId === small.id) s.lots = townLots(rng, s.kind, smallExtras);
    else if (s.kind === 'VILLAGE') s.lots = townLots(rng, 'VILLAGE', []);
  }

  // Survivors: traders in the towns, loners scattered, raider gangs on the fringes.
  const addNpc = (s: SectorPlan | undefined, archetype: string, groupId = 0, n = 1): void => {
    for (let i = 0; s && i < n; i++) s.npcs.push({ archetype, groupId });
  };
  addNpc(at(big.sx0 + 1, big.sy0 + 1), 'FRIENDLY_TRADER');
  addNpc(rng.pick(sectors.filter((s) => s.townId === big.id && s.kind === 'TOWN')), 'CAUTIOUS_NEUTRAL');
  addNpc(rng.pick(sectors.filter((s) => s.townId === big.id && s.kind === 'SUBURB')), 'CAUTIOUS_NEUTRAL');
  addNpc(at(small.sx0 + 1, small.sy0), 'FRIENDLY_TRADER');
  addNpc(at(small.sx0, small.sy0), 'CAUTIOUS_NEUTRAL');
  addNpc(village, 'CAUTIOUS_NEUTRAL');
  if (rng.chance(0.5)) addNpc(village, 'FRIENDLY_TRADER');
  addNpc(lakeSector, 'CAUTIOUS_NEUTRAL');
  addNpc(sectors.find((s) => s.kind === 'TRAILER_PARK'), 'HOSTILE_RAIDER', 1, 3);
  addNpc(sectors.find((s) => s.kind === 'INDUSTRIAL'), 'HOSTILE_RAIDER', 2, 3);
  const farms = sectors.filter((s) => s.kind === 'FARM');
  if (farms.length > 0) addNpc(rng.pick(farms), 'HOSTILE_RAIDER', 3, 2);
  if (rng.chance(0.5)) addNpc(sectors.find((s) => s.kind === 'TRUCK_STOP'), 'HOSTILE_RAIDER', 4, 2);

  const plan: CountyPlan = { seed, name: `${rng.pick(COUNTY_NAMES)} County`, size, sectors, towns, landmarks, river, lake, highwayRow, forestSeed };
  // Road network: towns are fully linked inside; county roads join every place to the interstate.
  for (const t of towns) {
    for (let dy = 0; dy < t.h; dy++) {
      for (let dx = 0; dx < t.w; dx++) {
        if (dx + 1 < t.w) link(plan, t.sx0 + dx, t.sy0 + dy, 'E');
        if (dy + 1 < t.h) link(plan, t.sx0 + dx, t.sy0 + dy, 'S');
      }
    }
  }
  const anchors: [number, number][] = [
    [big.sx0 + 1, big.sy0 + big.h - 1], [small.sx0 + 1, small.sy0], [village.sx, village.sy],
    ...landmarks.filter((l) => !['village'].includes(l.id) && !l.id.startsWith('truckstop')).map((l) => [l.sx, l.sy] as [number, number]),
    [big.sx0, big.sy0 + 1], [big.sx0 + 1, big.sy0],
  ];
  for (const [ax, ay] of anchors) routeRoad(plan, ax, ay, (s) => s.highway || anyRoad(s));
  // A scenic loop from the village to the county seat and on to the lake.
  routeRoad(plan, village.sx, village.sy, (s) => s.townId === big.id);
  if (lakeSector) routeRoad(plan, lakeSector.sx, lakeSector.sy, (s) => s.townId === big.id);
  // Farm lanes: a few southern farms get their own connection.
  for (const s of sectors.filter((it) => it.kind === 'FARM' && !anyRoad(it))) if (rng.chance(0.35)) routeRoad(plan, s.sx, s.sy, (o) => o !== s && (o.highway || anyRoad(o)));
  // Later landmarks use their own generator after everything else, so the plan above never changes.
  planPrisonAndCoops(plan);
  return plan;
}

export function anyRoad(s: SectorPlan): boolean {
  return s.roads.N || s.roads.E || s.roads.S || s.roads.W;
}

/** Connect a sector to its neighbour on `side` with a county road. */
export function link(plan: CountyPlan, sx: number, sy: number, side: Side): void {
  const a = sectorAt(plan, sx, sy);
  const [dx, dy] = SIDE_VEC[side];
  const b = sectorAt(plan, sx + dx, sy + dy);
  if (!a || !b) return;
  a.roads[side] = true;
  b.roads[OPPOSITE[side]] = true;
}

/** Is the tile water in this county (river or lake)? */
export function isWater(plan: CountyPlan, x: number, y: number): boolean {
  return isRiver(plan.river, x, y) || isLake(plan.lake, x, y);
}

const PLAN_CACHE = new Map<number, CountyPlan>();

/** Memoised plan for a seed (plans are pure functions of the seed). */
export function countyPlan(seed: number): CountyPlan {
  let p = PLAN_CACHE.get(seed);
  if (!p) {
    p = buildCountyPlan(seed);
    PLAN_CACHE.set(seed, p);
    if (PLAN_CACHE.size > 4) PLAN_CACHE.delete(PLAN_CACHE.keys().next().value as number);
  }
  return p;
}
