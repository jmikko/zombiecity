import type { Vec2 } from '../core/types';
import { unrotateVector, type ViewAngle } from './view_rotation';

/**
 * Pure photo-mode helpers (no Pixi / DOM): colour grades as 5×4 colour
 * matrices, free-camera panning in screen directions, and file names.
 */
export type GradeId = 'live' | 'dawn' | 'noon' | 'golden' | 'dusk' | 'moonlit' | 'noir';
export const GRADES: readonly GradeId[] = ['live', 'dawn', 'noon', 'golden', 'dusk', 'moonlit', 'noir'];
export const GRADE_NAMES: Readonly<Record<GradeId, string>> = {
  live: 'Live', dawn: 'Dawn', noon: 'Noon', golden: 'Golden hour', dusk: 'Blue dusk', moonlit: 'Moonlit', noir: 'Noir',
};

export function nextGrade(g: GradeId): GradeId {
  return GRADES[(GRADES.indexOf(g) + 1) % GRADES.length]!;
}

const LUM = [0.2126, 0.7152, 0.0722] as const;

/**
 * Colour matrix (row-major 5×4: r, g, b, a rows of [r g b a offset], offsets in 0..1)
 * for saturation `sat`, contrast `con` around mid grey, per-channel gain and lift.
 */
export function colorMatrix(sat: number, con: number, gain: [number, number, number], lift: [number, number, number]): number[] {
  const m: number[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const s = LUM[col]! * (1 - sat) + (row === col ? sat : 0);
      m.push(s * con * gain[row]!);
    }
    m.push(0, (0.5 - 0.5 * con) * gain[row]! + lift[row]!);
  }
  m.push(0, 0, 0, 1, 0);
  return m;
}

export const IDENTITY_MATRIX = colorMatrix(1, 1, [1, 1, 1], [0, 0, 0]);

export function gradeMatrix(g: GradeId): number[] {
  switch (g) {
    case 'dawn': return colorMatrix(0.95, 1.02, [1.06, 0.98, 0.96], [0.03, 0.01, 0.03]);
    case 'noon': return colorMatrix(1.15, 1.08, [1.02, 1.02, 1.0], [0, 0, 0]);
    case 'golden': return colorMatrix(1.1, 1.06, [1.14, 1.0, 0.78], [0.03, 0.01, -0.01]);
    case 'dusk': return colorMatrix(0.8, 1.04, [0.84, 0.92, 1.14], [0, 0.01, 0.04]);
    case 'moonlit': return colorMatrix(0.35, 1.1, [0.66, 0.76, 0.98], [0, 0.01, 0.04]);
    case 'noir': return colorMatrix(0, 1.3, [1, 1, 1], [-0.02, -0.02, -0.02]);
    default: return IDENTITY_MATRIX.slice();
  }
}

/** World-space unit direction for held screen-direction keys (W = up the screen), or null. */
export function panDirection(up: boolean, down: boolean, left: boolean, right: boolean, angle: ViewAngle): Vec2 | null {
  const sx = (right ? 1 : 0) - (left ? 1 : 0);
  const sy = (down ? 1 : 0) - (up ? 1 : 0);
  if (sx === 0 && sy === 0) return null;
  // Screen up (-y) = camera (-1,-1); screen right (+x) = camera (+1,-1) (as input.ts).
  const w = unrotateVector(sx + sy, sy - sx, angle);
  const n = Math.hypot(w.x, w.y);
  return { x: w.x / n, y: w.y / n };
}

/** Keep the free camera within `r` tiles of `center`. */
export function clampToRadius(p: Vec2, center: Vec2, r: number): Vec2 {
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  const d = Math.hypot(dx, dy);
  return d <= r ? p : { x: center.x + (dx / d) * r, y: center.y + (dy / d) * r };
}

export function photoFilename(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `zombiecity-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
}
