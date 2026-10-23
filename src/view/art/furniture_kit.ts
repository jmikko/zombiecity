import type { Graphics } from 'pixi.js';
import { shade } from '../color';
import { boxUV, uv, uvPoly, wallQuad, type EdgeAt, type Paint } from './iso_draw';

/** Helpers for furniture: boxes by (u, v) extents, face mappings, knobs and legs. */

export interface Ext { u0: number; u1: number; v0: number; v1: number; }
export const ext = (u0: number, u1: number, v0: number, v1: number): Ext => ({ u0, u1, v0, v1 });

/** Box from explicit extents (tile units), height h px, raised by lift px. */
export function boxE(g: Graphics, e: Ext, h: number, color: number, p: Paint, lift = 0): void {
  boxUV(g, e.u0, e.u1, e.v0, e.v1, h, color, p, lift);
}

/** South-facing (screen-left) face of a box: t along +u, h up. */
export function faceS(e: Ext): EdgeAt {
  return (t, h) => uv(e.u0 + (e.u1 - e.u0) * t, e.v1, h);
}

/** East-facing (screen-right) face of a box: t along +v, h up. */
export function faceE(e: Ext): EdgeAt {
  return (t, h) => uv(e.u1, e.v0 + (e.v1 - e.v0) * t, h);
}

/** Top surface point of a box at relative (s, t) and height h. */
export function topAt(e: Ext, s: number, t: number, h: number): [number, number] {
  return uv(e.u0 + (e.u1 - e.u0) * s, e.v0 + (e.v1 - e.v0) * t, h);
}

/** Flat quad on top of a box (relative extents). */
export function topQuad(e: Ext, s0: number, s1: number, t0: number, t1: number, h: number): number[] {
  return uvPoly([
    e.u0 + (e.u1 - e.u0) * s0, e.v0 + (e.v1 - e.v0) * t0,
    e.u0 + (e.u1 - e.u0) * s1, e.v0 + (e.v1 - e.v0) * t0,
    e.u0 + (e.u1 - e.u0) * s1, e.v0 + (e.v1 - e.v0) * t1,
    e.u0 + (e.u1 - e.u0) * s0, e.v0 + (e.v1 - e.v0) * t1,
  ], h);
}

/** Door / drawer panel on a face with an inset border and knob. */
export function panel(g: Graphics, at: EdgeAt, t0: number, t1: number, h0: number, h1: number, color: number, p: Paint, knob: 'none' | 'left' | 'right' | 'center' = 'center'): void {
  g.poly(wallQuad(at, t0, t1, h0, h1)).fill(p(shade(color, 0.93))).stroke({ width: 0.8, color: p(shade(color, 0.55)), alpha: 0.8 });
  if (knob === 'none') return;
  const kt = knob === 'left' ? t0 + 0.12 * (t1 - t0) : knob === 'right' ? t1 - 0.12 * (t1 - t0) : (t0 + t1) / 2;
  const kh = knob === 'center' ? (h0 + h1) / 2 : (h0 + h1) / 2;
  const [x, y] = at(kt, kh);
  g.circle(x, y, 1.1).fill(p(0xc8b070));
}

/** Four thin legs under a slab at height h. */
export function legs(g: Graphics, e: Ext, h: number, color: number, p: Paint, w = 0.05): void {
  const pts: [number, number][] = [[e.u0, e.v0], [e.u1 - w, e.v0], [e.u0, e.v1 - w], [e.u1 - w, e.v1 - w]];
  for (const [u, v] of pts) boxE(g, ext(u, u + w, v, v + w), h, color, p);
}

/** Soft contact shadow covering the extents. */
export function footShadow(g: Graphics, e: Ext, alpha = 0.22): void {
  for (let i = 0; i < 3; i++) {
    const g2 = -0.05 + i * 0.04;
    g.poly(uvPoly([e.u0 - g2, e.v0 - g2, e.u1 + g2, e.v0 - g2, e.u1 + g2, e.v1 + g2, e.u0 - g2, e.v1 + g2])).fill({ color: 0x000000, alpha: alpha / 3 });
  }
}
