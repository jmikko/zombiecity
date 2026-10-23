/**
 * Continuous terrain fields of the county, evaluated per tile from the seed so
 * that every sector paints exactly the same river, lake and forest density at
 * its borders as its neighbours do, whatever order sectors are generated in.
 */

export interface RiverSpec {
  baseX: number;            // mean centre line (tiles)
  amp1: number; freq1: number; phase1: number;
  amp2: number; freq2: number; phase2: number;
  width: number;            // mean full width (tiles)
}

export interface LakeSpec { cx: number; cy: number; rx: number; ry: number; wobble: number; phase: number; }

export function riverCenterX(r: RiverSpec, y: number): number {
  return r.baseX + r.amp1 * Math.sin(y * r.freq1 + r.phase1) + r.amp2 * Math.sin(y * r.freq2 + r.phase2);
}

export function riverHalfWidth(r: RiverSpec, y: number): number {
  return r.width / 2 + 1.2 * Math.sin(y * 0.031 + r.phase2);
}

export function isRiver(r: RiverSpec, x: number, y: number): boolean {
  return Math.abs(x + 0.5 - riverCenterX(r, y + 0.5)) < riverHalfWidth(r, y + 0.5);
}

/** Signed distance-like value: < 1 inside the lake. */
export function lakeValue(l: LakeSpec, x: number, y: number): number {
  const dx = (x + 0.5 - l.cx) / l.rx;
  const dy = (y + 0.5 - l.cy) / l.ry;
  const ang = Math.atan2(dy, dx);
  const edge = 1 + l.wobble * (Math.sin(ang * 3 + l.phase) * 0.6 + Math.sin(ang * 5 - l.phase) * 0.4);
  return Math.sqrt(dx * dx + dy * dy) / edge;
}

export function isLake(l: LakeSpec, x: number, y: number): boolean {
  return lakeValue(l, x, y) < 1;
}

/** Integer hash -> [0, 1). */
export function hash2(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1) with lattice spacing `scale` tiles. */
export function valueNoise(seed: number, x: number, y: number, scale: number): number {
  const fx = x / scale;
  const fy = y / scale;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash2(seed, ix, iy);
  const b = hash2(seed, ix + 1, iy);
  const c = hash2(seed, ix, iy + 1);
  const d = hash2(seed, ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Two octaves of value noise. */
export function fbm(seed: number, x: number, y: number, scale: number): number {
  return valueNoise(seed, x, y, scale) * 0.65 + valueNoise(seed ^ 0x5bd1e995, x, y, scale / 2.7) * 0.35;
}
