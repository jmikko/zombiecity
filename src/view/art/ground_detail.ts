import { FloorMat } from '../../data/materials';
import { mix32, tileHash } from './variants';

/**
 * PURE ground-detail picker: small decals that break up large uniform floors
 * (cracks, potholes, manholes, litter, grass tufts) and a world that visibly
 * decays as the days pass (weeds pushing through paving, more litter and
 * indoor debris). Deterministic per tile and day; no Pixi.
 */
export const DETAIL = { CRACK: 0, POTHOLE: 1, MANHOLE: 2, LITTER: 3, WEEDS: 4, TUFTS: 5, DEBRIS: 6 } as const;
export const DETAIL_KINDS = 7;
export const DETAIL_VARIANTS = 4;

export type GroundClass = 'road' | 'walk' | 'natural' | 'indoor' | 'none';

const ROAD = new Set<number>([FloorMat.ASPHALT, FloorMat.ROAD_LINE]);
const WALK = new Set<number>([FloorMat.SIDEWALK, FloorMat.CONCRETE, FloorMat.GRAVEL]);
const NATURAL = new Set<number>([FloorMat.GRASS, FloorMat.DIRT, FloorMat.FOREST]);
const INDOOR = new Set<number>([FloorMat.WOOD, FloorMat.TILE, FloorMat.CARPET, FloorMat.LINOLEUM]);

export function groundClassOf(floorId: number, interior: boolean): GroundClass {
  if (ROAD.has(floorId)) return 'road';
  if (INDOOR.has(floorId) || (interior && floorId === FloorMat.CONCRETE)) return 'indoor';
  if (WALK.has(floorId)) return 'walk';
  if (NATURAL.has(floorId)) return 'natural';
  return 'none';
}

/** Uniform 0..1 per tile and salt. */
function roll(x: number, y: number, salt: number): number {
  return mix32((tileHash(x, y) ^ Math.imul(salt, 0x9e3779b1)) >>> 0) / 4294967296;
}

/** Chance that weeds have pushed through a paved tile by `day` (none for the first two days, up to 22 %). */
export function weedChance(day: number): number {
  return Math.max(0, Math.min(0.22, (day - 2) * 0.008));
}

/** Chance of litter on a tile by `day` (2.5 % → 7.5 % as the town goes to ruin). */
export function litterChance(day: number): number {
  return 0.025 + Math.min(0.05, Math.max(0, day) * 0.0025);
}

const code = (kind: number, x: number, y: number): number => kind * DETAIL_VARIANTS + Math.floor(roll(x, y, 7) * DETAIL_VARIANTS);

/** Detail id (kind * DETAIL_VARIANTS + variant) for a floor tile, or -1 for none. */
export function groundDetailOf(x: number, y: number, cls: GroundClass, day: number, besideWall: boolean): number {
  if (cls === 'none') return -1;
  const r = roll(x, y, 1);
  const decay = roll(x, y, 2);
  const junk = roll(x, y, 3);
  if (cls === 'road') {
    if (r < 0.004) return code(DETAIL.MANHOLE, x, y);
    if (r < 0.016) return code(DETAIL.POTHOLE, x, y);
    if (decay < weedChance(day)) return code(DETAIL.WEEDS, x, y);
    if (r < 0.07) return code(DETAIL.CRACK, x, y);
    return junk < litterChance(day) * 0.6 ? code(DETAIL.LITTER, x, y) : -1;
  }
  if (cls === 'walk') {
    if (decay < weedChance(day) * 1.5) return code(DETAIL.WEEDS, x, y);
    if (r < 0.08) return code(DETAIL.CRACK, x, y);
    return junk < litterChance(day) ? code(DETAIL.LITTER, x, y) : -1;
  }
  if (cls === 'natural') {
    if ((besideWall && r < 0.6) || r < 0.06) return code(DETAIL.TUFTS, x, y);
    return junk < litterChance(day) * 0.4 ? code(DETAIL.LITTER, x, y) : -1;
  }
  return junk < 0.02 + Math.min(0.06, Math.max(0, day) * 0.003) ? code(DETAIL.DEBRIS, x, y) : -1;
}
