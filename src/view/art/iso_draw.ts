import type { Graphics } from 'pixi.js';
import { desaturate, shade } from '../color';

/** Shared drawing helpers for baking iso art into textures. */

export type Paint = (c: number) => number;
export type Tone = 'normal' | 'fog';
export const NORMAL: Paint = (c) => c;
export const FOGGED: Paint = (c) => desaturate(c, 0.85);
export const paintFor = (tone: Tone): Paint => (tone === 'fog' ? FOGGED : NORMAL);

/** Point on the floor plane: u along +x, v along +y (tile units), raised h px; relative to the tile's top vertex. */
export function uv(u: number, v: number, h = 0): [number, number] {
  return [(u - v) * 32, (u + v) * 16 - h];
}

/** Polygon from a list of (u, v) pairs at height h. */
export function uvPoly(pts: number[], h = 0): number[] {
  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 2) out.push(...uv(pts[i] as number, pts[i + 1] as number, h));
  return out;
}

/** Unit-diamond corner points (inset in tile units), raised by `lift` px. */
export function diamond(inset = 0, lift = 0): number[] {
  const a = inset;
  const b = 1 - inset;
  return uvPoly([a, a, b, a, b, b, a, b], lift);
}

/**
 * Point on a thin wall: t runs along the edge (0..1), h is height in px and
 * n is the offset across the wall (+ toward the camera-facing side).
 */
export type EdgeAt = (t: number, h: number, n?: number) => [number, number];

export function edgeAt(edge: 'N' | 'W'): EdgeAt {
  return edge === 'N' ? (t, h, n = 0) => uv(t, n, h) : (t, h, n = 0) => uv(n, t, h);
}

/** Axis-aligned rectangle in (t, h) wall space on the plane n. */
export function wallQuad(at: EdgeAt, t0: number, t1: number, h0: number, h1: number, n = 0): number[] {
  return [...at(t0, h0, n), ...at(t1, h0, n), ...at(t1, h1, n), ...at(t0, h1, n)];
}

/** Straight segment in (t, h) wall space. */
export function wallLine(g: Graphics, at: EdgeAt, t0: number, h0: number, t1: number, h1: number, n = 0): Graphics {
  const [ax, ay] = at(t0, h0, n);
  const [bx, by] = at(t1, h1, n);
  return g.moveTo(ax, ay).lineTo(bx, by);
}

/** Extruded iso box inset inside the tile (east face, south face, lid). */
export function box(g: Graphics, inset: number, height: number, color: number, p: Paint, lift = 0, insetV = inset): void {
  boxUV(g, inset, 1 - inset, insetV, 1 - insetV, height, color, p, lift);
}

/** Extruded box over u0..u1 x v0..v1 (tile units), `height` px tall, raised by `lift` px. */
export function boxUV(g: Graphics, a: number, b: number, c: number, d: number, height: number, color: number, p: Paint, lift = 0): void {
  const top = uvPoly([a, c, b, c, b, d, a, d], height + lift);
  const base = uvPoly([a, c, b, c, b, d, a, d], lift);
  // East-facing (right) face then south-facing (left) face, then the lid.
  g.poly([base[2]!, base[3]!, base[4]!, base[5]!, top[4]!, top[5]!, top[2]!, top[3]!]).fill(p(shade(color, 0.72)));
  g.poly([base[4]!, base[5]!, base[6]!, base[7]!, top[6]!, top[7]!, top[4]!, top[5]!]).fill(p(shade(color, 0.88)));
  g.poly(top).fill(p(shade(color, 1.08)));
  g.poly(top).stroke({ width: 1, color: p(shade(color, 0.5)), alpha: 0.45 });
  g.moveTo(top[4]!, top[5]!).lineTo(base[4]!, base[5]!).stroke({ width: 1, color: p(shade(color, 0.55)), alpha: 0.35 });
}

/** Soft contact shadow under an object (several stacked ellipses). */
export function contactShadow(g: Graphics, rx: number, ry: number, cy = 16, strength = 0.2): void {
  for (let i = 0; i < 3; i++) {
    const k = 1 - i * 0.22;
    g.ellipse(0, cy, rx * k, ry * k).fill({ color: 0x000000, alpha: strength * 0.45 });
  }
}
