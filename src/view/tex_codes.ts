/**
 * Numeric texture codes for the hot rebuild loop (avoids building string keys
 * per tile). Tone index: 0 = normal, 1 = fog; side index: 0 = out, 1 = in.
 */
type Edge = 'N' | 'W';
const e = (edge: Edge): number => (edge === 'W' ? 1 : 0);

export const floorCode = (id: number, k: number, t: number): number => 1_000_000 + id * 100 + k * 2 + t;
export const wallCode = (edge: Edge, mat: number, st: number, side: number, t: number): number =>
  2_000_000 + e(edge) * 100_000 + mat * 1_000 + st * 10 + side * 2 + t;
export const lowCode = (edge: Edge, mat: number, kind: number, side: number, t: number): number =>
  3_000_000 + e(edge) * 100_000 + mat * 1_000 + kind * 10 + side * 2 + t;
export const furnCode = (id: number, t: number, angle = 0): number => 4_000_000 + id * 8 + angle * 2 + t;
export const stairCode = (dir: number, k: number, t: number): number => 5_000_000 + dir * 10 + k * 2 + t;
export const wellCode = (dir: number, k: number, t: number): number => 5_500_000 + dir * 10 + k * 2 + t;
export const railCode = (edge: Edge, mat: number, t: number): number => 6_000_000 + mat * 10 + e(edge) * 2 + t;
export const plankCode = (edge: Edge, n: number, isDoor = false): number => 7_000_000 + e(edge) * 100 + (isDoor ? 10 : 0) + n;
export const aoCode = (side: number): number => 8_000_000 + side;
export const treeCode = (variant: number, phase: number, t: number): number => 9_000_000 + phase * 100 + variant * 2 + t;
export const decorCode = (edge: Edge, variant: number): number => 9_810_000 + e(edge) * 10 + variant;
export const holeCode = (edge: Edge, variant: number): number => 9_820_000 + e(edge) * 10 + variant;
export const graffitiCode = (edge: Edge, variant: number): number => 9_830_000 + e(edge) * 100 + variant;
export const glowCode = (edge: Edge): number => 9_800_000 + e(edge);
export const detailCode = (detail: number, t: number): number => 9_950_000 + detail * 2 + t;
export const coverCode = (kind: number, variant: number): number => 9_900_000 + kind * 10 + variant;
export const bushCode =(variant: number, phase: number, t: number): number => 9_500_000 + phase * 100 + variant * 2 + t;
