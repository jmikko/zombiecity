/**
 * Pure lighting maths for the view (no Pixi): soft vision-cone falloff,
 * flashlight beam, time-of-day colour grading and the sun's shadow vector.
 * Colours are [r, g, b] multipliers in 0..1.
 */
export type Rgb = [number, number, number];

export const FOG_BRIGHTNESS = 0.35;
const WARM: Rgb = [1, 0.92, 0.78];

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Angle (radians) between unit facing (fx, fy) and the offset (dx, dy). */
function offAngle(dx: number, dy: number, fx: number, fy: number, d: number): number {
  return Math.acos(Math.max(-1, Math.min(1, (dx * fx + dy * fy) / d)));
}

/** 1 inside the vision cone, easing to 0 over the last ~16 degrees of the cone and 30 % of the range. */
export function visionFalloff(dx: number, dy: number, fx: number, fy: number, range: number, coneHalf: number, awareness = 5.0): number {
  const d = Math.hypot(dx, dy);
  if (d <= awareness) return 1;
  const ang = smoothstep(coneHalf + 0.05, coneHalf - 0.28, offAngle(dx, dy, fx, fy, d));
  const dist = smoothstep(range + 0.5, range * 0.7, d);
  return Math.max(smoothstep(awareness + 0.5, awareness, d), ang * dist);
}

/** Soft flashlight cone intensity 0..1 (full on the axis, feathered edge, quadratic range falloff). */
export function beamFalloff(dx: number, dy: number, fx: number, fy: number, range: number, half: number): number {
  const d = Math.hypot(dx, dy);
  if (d < 0.75) return 1;
  if (d > range) return 0;
  const ang = smoothstep(half * 1.15, half * 0.5, offAngle(dx, dy, fx, fy, d));
  const k = d / range;
  return ang * (1 - k * k);
}

/** Low-battery flicker multiplier: 1 above 15 % charge, otherwise jittery dips from a noise value 0..1. */
export function flickerFactor(charge: number, noise: number): number {
  if (charge >= 15) return 1;
  const depth = 0.25 + 0.6 * (1 - charge / 15);
  return noise < 0.2 ? 1 - depth : noise < 0.3 ? 1 - depth * 0.5 : 1;
}

const lerp3 = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const bump = (h: number, centre: number, sigma: number): number => Math.exp(-((h - centre) ** 2) / (2 * sigma * sigma));

/** Colour grade for an hour of day (0..24) and ambient light: neutral noon, golden dawn/dusk, blue night. */
export function gradeColor(hour: number, ambient: number): Rgb {
  const golden = Math.min(1, bump(hour, 7, 1.2) + bump(hour, 18.6, 1.3));
  const night = smoothstep(0.5, 0.2, ambient);
  let c: Rgb = lerp3([1, 1, 1], [1, 0.8, 0.58], golden * (1 - night));
  c = lerp3(c, [0.66, 0.76, 1], night);
  return c;
}

/** Base brightness of a lit tile (matches lighting_mask.litBrightness). */
export function litBrightness(ambient: number, interior: boolean): number {
  const b = 0.38 + 0.62 * ambient;
  return interior ? b * 0.88 : b;
}

export interface Beam { x: number; y: number; z: number; fx: number; fy: number; range: number; half: number; intensity: number; }

export interface PointLight {
  x: number;
  y: number;
  z: number;
  radius: number;
  color: Rgb;
  intensity: number;
}

/** Warm incandescent lamp light of powered interiors. */
const LAMP: Rgb = [0.95, 0.8, 0.58];

/** How strongly lamps show (0 by day → 1 at night): powered rooms glow once daylight fades. */
export function lampLevel(ambient: number): number {
  return smoothstep(0.62, 0.3, ambient);
}

export interface LightRig {
  ambient: number;
  /** lampLevel(ambient); 0 skips lamp work entirely. */
  lamp?: number;
  grade: Rgb;
  eye: { x: number; y: number; z: number; fx: number; fy: number };
  range: number;
  coneHalf: number;
  awareness?: number;
  beam: Beam | null;
  pointLights?: PointLight[];
}

const scratch: Rgb = [0, 0, 0];

/** Light of a VISIBLE tile centre at (x, y, z): graded daylight, soft cone edge, warm beam. */
export function visibleLight(rig: LightRig, x: number, y: number, z: number, interior: boolean, lamp = false): Rgb {
  visibleInto(rig, x, y, z, interior, lamp);
  return [scratch[0], scratch[1], scratch[2]];
}

/** Allocation-free variant of visibleLight returning a packed 0xRRGGBB tint (hot rebuild loop). */
export function visibleTint(rig: LightRig, x: number, y: number, z: number, interior: boolean, lamp = false): number {
  visibleInto(rig, x, y, z, interior, lamp);
  return toTint(scratch);
}

/** `lamp` = a powered interior: at night it takes warm lamp light instead of the blue gloom. */
function visibleInto(rig: LightRig, x: number, y: number, z: number, interior: boolean, lamp: boolean): void {
  const e = rig.eye;
  const f = z === e.z ? visionFalloff(x - e.x, y - e.y, e.fx, e.fy, rig.range, rig.coneHalf, rig.awareness) : 1;
  const lit = litBrightness(rig.ambient, interior);
  const b = FOG_BRIGHTNESS + (lit - FOG_BRIGHTNESS) * (0.2 + 0.8 * f);
  scratch[0] = rig.grade[0] * b;
  scratch[1] = rig.grade[1] * b;
  scratch[2] = rig.grade[2] * b;
  const lk = lamp && rig.lamp ? rig.lamp * (0.45 + 0.55 * f) : 0;
  if (lk > 0) for (let i = 0; i < 3; i++) scratch[i] = scratch[i]! + (Math.max(scratch[i]!, LAMP[i]!) - scratch[i]!) * lk;
  const bm = rig.beam;
  if (bm && bm.z === z) {
    const k = beamFalloff(x - bm.x, y - bm.y, bm.fx, bm.fy, bm.range, bm.half) * bm.intensity * 0.98;
    if (k > 0) for (let i = 0; i < 3; i++) scratch[i] = Math.max(scratch[i]!, WARM[i]! * k);
  }
  if (rig.pointLights) {
    for (let i = 0; i < rig.pointLights.length; i++) {
      const pl = rig.pointLights[i]!;
      if (Math.round(pl.z) === Math.round(z)) {
        const dx = x - pl.x;
        const dy = y - pl.y;
        const d2 = dx * dx + dy * dy;
        const r = pl.radius;
        if (d2 < r * r) {
          const d = Math.sqrt(d2);
          const att = (1 - d / r) * pl.intensity;
          scratch[0] = Math.min(1, scratch[0] + pl.color[0] * att);
          scratch[1] = Math.min(1, scratch[1] + pl.color[1] * att);
          scratch[2] = Math.min(1, scratch[2] + pl.color[2] * att);
        }
      }
    }
  }
}

/** Storeys above the viewer and lit exteriors: graded daylight without the cone. */
export function aboveLight(rig: LightRig): Rgb {
  const b = litBrightness(rig.ambient, false) * 0.92;
  return [rig.grade[0] * b, rig.grade[1] * b, rig.grade[2] * b];
}

/** Blend a packed tint toward warm sunlight by k (0..1): daylight pooling under sunny windows. */
export function sunlitTint(tint: number, k: number): number {
  const ch = (v: number, target: number): number => Math.round(v + (target - v) * k);
  return (ch((tint >> 16) & 0xff, 255) << 16) | (ch((tint >> 8) & 0xff, 242) << 8) | ch(tint & 0xff, 214);
}

export function toTint(c: Rgb): number {
  const ch = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  return (ch(c[0]) << 16) | (ch(c[1]) << 8) | ch(c[2]);
}

/**
 * Sun shadow for an hour of day: unit ground direction the shadow falls in
 * (world x/y), length per tile of object height and opacity (0 at night).
 * Stylised path: the sun rises in the east, passes behind the scene (north)
 * and sets in the west, so shadows sweep west -> toward the camera -> east.
 */
export function sunShadow(hour: number, ambient: number): { dx: number; dy: number; len: number; alpha: number } {
  const theta = ((hour - 6) / 12) * Math.PI;
  const elev = Math.sin(theta);
  const alpha = elev <= 0 ? 0 : 0.32 * smoothstep(0, 0.25, elev) * smoothstep(0.35, 0.6, ambient);
  const angle = Math.asin(Math.max(0, Math.min(1, elev))) * 0.85 + 0.15;
  const len = Math.max(0.35, Math.min(2.2, 1 / Math.tan(angle)));
  return { dx: -Math.cos(theta), dy: Math.max(0, Math.sin(theta)), len, alpha };
}
