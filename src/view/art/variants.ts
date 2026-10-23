import { FloorMat } from '../../data/materials';

/**
 * Pure helpers for procedural art: deterministic per-tile variant selection,
 * a tiny seeded generator for texture baking and hip-roof heights.
 * No Pixi imports: unit-tested in tests/view_art.test.ts.
 */

/** Spatial hash from the graphics brief. */
export function tileHash(x: number, y: number): number {
  return ((x * 73856093) ^ (y * 19349663)) >>> 0;
}

/** Avalanche a 32-bit value so low bits are usable (the raw hash's low bits are x^y). */
export function mix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Number of baked texture variants per floor material. */
export const FLOOR_VARIANTS: Readonly<Record<number, number>> = {
  [FloorMat.GRASS]: 6, [FloorMat.ASPHALT]: 7, [FloorMat.SIDEWALK]: 3, [FloorMat.WOOD]: 3,
  [FloorMat.TILE]: 2, [FloorMat.CARPET]: 2, [FloorMat.LINOLEUM]: 2, [FloorMat.CONCRETE]: 3,
  [FloorMat.ROOF]: 1, [FloorMat.STAIRS]: 1, [FloorMat.DIRT]: 3, [FloorMat.ROAD_LINE]: 2,
  [FloorMat.WATER]: 3, [FloorMat.SAND]: 2, [FloorMat.FOREST]: 4, [FloorMat.FIELD]: 2, [FloorMat.GRAVEL]: 2,
  [FloorMat.BRIDGE]: 1, [FloorMat.HELIPAD]: 1, [FloorMat.PLOWED]: 2,
};

export function floorVariantCount(id: number): number {
  return FLOOR_VARIANTS[id] ?? 1;
}

/** Deterministic variant index in [0, n) for tile (x, y). */
export function variantOf(x: number, y: number, n: number, salt = 0): number {
  if (n <= 1) return 0;
  return mix32(tileHash(x, y) + salt) % n;
}

/** Mulberry32 stream for deterministic texture details (view-only). */
export function artRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Roof pitch: pixels of rise per tile of distance from the eaves, and the flat-top cap. */
export const ROOF_RISE_PX = 14;
export const ROOF_CAP_TILES = 4;

/**
 * Hip-roof heights (in tiles of distance) at the four corners and centre of a
 * roof tile, given the number of contiguous roof tiles on each side of it.
 * Height = distance to the nearest eave, capped (large buildings get a flat top).
 */
export interface RoofShape { nw: number; ne: number; se: number; sw: number; c: number; edgeS: boolean; edgeE: boolean; }

export function roofShape(w: number, e: number, n: number, s: number): RoofShape {
  const cap = (d: number): number => Math.min(ROOF_CAP_TILES, d);
  return {
    nw: cap(Math.min(w, n, e + 1, s + 1)),
    ne: cap(Math.min(e, n, w + 1, s + 1)),
    se: cap(Math.min(e, s, w + 1, n + 1)),
    sw: cap(Math.min(w, s, e + 1, n + 1)),
    c: cap(Math.min(w, e, n, s) + 0.5),
    edgeS: s === 0,
    edgeE: e === 0,
  };
}

export function roofKey(r: RoofShape): string {
  return `${r.nw}${r.ne}${r.se}${r.sw}${r.c * 2}${r.edgeS ? 1 : 0}${r.edgeE ? 1 : 0}`;
}

/** Roof colour palette index for a building id. */
export function roofPalette(buildingId: number, count: number): number {
  return mix32(buildingId * 2654435761) % count;
}

/** Stable clothing/appearance hash for an actor id. */
export function actorHash(id: number): number {
  return mix32(id * 0x9e3779b1 + 0x51ed27);
}
