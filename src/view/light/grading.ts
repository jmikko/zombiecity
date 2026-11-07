import { smoothstep } from './light_math';

/**
 * Screen colour grade as a 4×5 colour matrix (PURE: no Pixi). Tints already
 * carry the time-of-day colour per sprite; this adds what tints cannot do:
 * saturation and contrast curves plus split toning (cool shadow lift at night,
 * warm highlight gain at golden hour, flat grey in rain and fog).
 * Offsets are in 0..1 colour units (Pixi's ColorMatrixFilter convention).
 */
export interface GradeInput {
  hour: number;     // 0..24
  ambient: number;  // 0.15..1
  rain: number;     // 0..1 outdoor rain intensity
  fog: number;      // 0..1
  indoors: boolean;
}

const bump = (h: number, centre: number, sigma: number): number => Math.exp(-((h - centre) ** 2) / (2 * sigma * sigma));

export function gradeParams(g: GradeInput): { sat: number; contrast: number; gain: [number, number, number]; lift: [number, number, number] } {
  const night = smoothstep(0.5, 0.2, g.ambient);
  const golden = Math.min(1, bump(g.hour, 7, 1.2) + bump(g.hour, 18.6, 1.3)) * (1 - night);
  const wet = Math.min(1, g.rain * (g.indoors ? 0.4 : 1));
  const fog = g.indoors ? g.fog * 0.3 : g.fog;
  const sat = 1.08 - 0.26 * night - 0.14 * wet - 0.16 * fog + 0.06 * golden;
  const contrast = 1.06 + 0.05 * golden - 0.02 * night - 0.1 * fog - 0.03 * wet;
  const gain: [number, number, number] = [1 + 0.035 * golden, 1 + 0.01 * golden, 1 - 0.04 * golden + 0.02 * night];
  const lift: [number, number, number] = [-0.004 * night, 0.004 * night + 0.006 * fog, 0.016 * night + 0.01 * fog + 0.006 * wet];
  return { sat, contrast, gain, lift };
}

/** Row-major 4×5 matrix: contrast(gain(saturation(colour))) + lift. */
export function gradeMatrix(g: GradeInput): number[] {
  const { sat, contrast: c, gain, lift } = gradeParams(g);
  const lr = 0.2126, lg = 0.7152, lb = 0.0722;
  const S = [
    [lr + (1 - lr) * sat, lg - lg * sat, lb - lb * sat],
    [lr - lr * sat, lg + (1 - lg) * sat, lb - lb * sat],
    [lr - lr * sat, lg - lg * sat, lb + (1 - lb) * sat],
  ];
  const m: number[] = [];
  for (let r = 0; r < 3; r++) {
    const k = c * gain[r]!;
    m.push(S[r]![0]! * k, S[r]![1]! * k, S[r]![2]! * k, 0, 0.5 * (1 - c) + lift[r]!);
  }
  m.push(0, 0, 0, 1, 0);
  return m;
}

/** Apply a grade matrix to an rgb triple (0..1) — for tests and previews. */
export function applyGrade(m: number[], rgb: [number, number, number]): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (let r = 0; r < 3; r++) out[r] = m[r * 5]! * rgb[0] + m[r * 5 + 1]! * rgb[1] + m[r * 5 + 2]! * rgb[2] + m[r * 5 + 4]!;
  return out;
}
