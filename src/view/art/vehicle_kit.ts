import type { Graphics } from 'pixi.js';
import { shade } from '../color';
import { uv, type EdgeAt, type Paint } from './iso_draw';
import { ext, type Ext } from './furniture_kit';

/**
 * Vehicle geometry in car-local terms: L runs rear (0) to front (1), W across
 * the car (W = 1 is always the camera-facing side), mapped onto the tile's
 * (u, v) plane for one of the four baked view angles.
 */
export interface CarFrame { e0: boolean; fwd: boolean; box: Ext; }

/** Length along u (e0) or v; fwd = the front points toward +u / +v (toward the camera). */
export function carFrame(angle: number, length: number, width: number): CarFrame {
  const e0 = angle === 0 || angle === 2;
  const fwd = angle === 0 || angle === 1;
  const l0 = 0.5 - length / 2;
  const w0 = 0.5 - width / 2;
  return { e0, fwd, box: e0 ? ext(l0, l0 + length, w0, w0 + width) : ext(w0, w0 + width, l0, l0 + length) };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** (u, v) of car-local (l, w). */
function local(f: CarFrame, l: number, w: number): [number, number] {
  const b = f.box;
  const t = f.fwd ? l : 1 - l;
  return f.e0 ? [lerp(b.u0, b.u1, t), lerp(b.v0, b.v1, w)] : [lerp(b.u0, b.u1, w), lerp(b.v0, b.v1, t)];
}

/** Axis-aligned extents of a car-local span. */
export function span(f: CarFrame, l0: number, l1: number, w0: number, w1: number): Ext {
  const [a0, b0] = local(f, l0, w0);
  const [a1, b1] = local(f, l1, w1);
  return ext(Math.min(a0, a1), Math.max(a0, a1), Math.min(b0, b1), Math.max(b0, b1));
}

export function carAt(f: CarFrame, l: number, w: number, h: number): [number, number] {
  const [u, v] = local(f, l, w);
  return uv(u, v, h);
}

/** The camera-facing long side (W = 1) of a span: t runs rear → front. */
export function sideFace(f: CarFrame, l0: number, l1: number): EdgeAt {
  return (t, h) => carAt(f, lerp(l0, l1, t), 1, h);
}

/** The visible end of the car (front when fwd, else rear): t runs across W. */
export function endFace(f: CarFrame, w0 = 0, w1 = 1): EdgeAt {
  return (t, h) => carAt(f, f.fwd ? 1 : 0, lerp(w0, w1, t), h);
}

export interface PrismColors { side: number; top: number; }

/**
 * Convex tapered block from `base` extents at h0 to `top` extents at h1. Back
 * faces first, then front faces, then the lid, so painter's order is exact.
 */
export function prism(g: Graphics, base: Ext, top: Ext, h0: number, h1: number, c: PrismColors, p: Paint, outline = 0.45): void {
  const b = [uv(base.u0, base.v0, h0), uv(base.u1, base.v0, h0), uv(base.u1, base.v1, h0), uv(base.u0, base.v1, h0)];
  const t = [uv(top.u0, top.v0, h1), uv(top.u1, top.v0, h1), uv(top.u1, top.v1, h1), uv(top.u0, top.v1, h1)];
  const face = (i: number, j: number, k: number): void => {
    g.poly([...b[i]!, ...b[j]!, ...t[j]!, ...t[i]!]).fill(p(shade(c.side, k)));
  };
  face(0, 1, 0.55); // north (back)
  face(3, 0, 0.62); // west (back)
  face(1, 2, 0.72); // east
  face(2, 3, 0.88); // south
  const lid = [...t[0]!, ...t[1]!, ...t[2]!, ...t[3]!];
  g.poly(lid).fill(p(shade(c.top, 1.08)));
  if (outline > 0) g.poly(lid).stroke({ width: 1, color: p(shade(c.top, 0.45)), alpha: outline });
}

/** Inset extents (tile units) on each side; negative grows. */
export function inset(e: Ext, du: number, dv = du): Ext {
  return ext(e.u0 + du, e.u1 - du, e.v0 + dv, e.v1 - dv);
}

/** Tyre with rim and a hint of tread, centred on car-local (l, w). */
export function tyre(g: Graphics, f: CarFrame, l: number, w: number, r: number, p: Paint): void {
  const [x, y] = carAt(f, l, w, r * 0.8);
  g.ellipse(x, y, r, r * 0.92).fill(p(0x161618));
  g.ellipse(x, y, r * 0.55, r * 0.5).fill(p(0x55585e));
  g.ellipse(x - r * 0.12, y - r * 0.12, r * 0.25, r * 0.22).fill(p(0xa8acb2));
}
