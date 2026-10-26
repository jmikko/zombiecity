import type { Graphics } from 'pixi.js';
import { WallMat } from '../../data/materials';
import { shade } from '../color';
import { artRng } from './variants';
import { wallLine, wallQuad, type EdgeAt, type Paint } from './iso_draw';

/** Material patterns, windows and doors for thin-wall faces, in (t, h) wall space. */

export type Rect4 = [number, number, number, number]; // t0, t1, h0, h1
export type Side = 'in' | 'out';

/** Interior finishes (wallpaper / paint) per wall material. */
const INTERIOR: Record<number, number> = {
  [WallMat.SIDING]: 0xd6cbb0, [WallMat.BRICK]: 0xc9b9a2, [WallMat.PLASTER]: 0xd8d2c4, [WallMat.CONCRETE]: 0xa9aba4,
};
const CURTAINS: Record<number, number> = {
  [WallMat.SIDING]: 0x8a3f3a, [WallMat.BRICK]: 0x4f6a52, [WallMat.PLASTER]: 0x46597a, [WallMat.CONCRETE]: 0x7a7f86,
};

export function faceColor(mat: number, color: number, side: Side): number {
  return side === 'in' ? INTERIOR[mat] ?? color : color;
}

function hLine(g: Graphics, at: EdgeAt, regions: Rect4[], h: number, n: number): void {
  for (const [t0, t1, h0, h1] of regions) if (h > h0 && h < h1) wallLine(g, at, t0, h, t1, h, n);
}

function vLine(g: Graphics, at: EdgeAt, regions: Rect4[], t: number, ha: number, hb: number, n: number): void {
  for (const [t0, t1, h0, h1] of regions) {
    if (t <= t0 || t >= t1) continue;
    const a = Math.max(ha, h0);
    const b = Math.min(hb, h1);
    if (b > a) wallLine(g, at, t, a, t, b, n);
  }
}

/** Paint the solid parts of a face with its material pattern. */
export function facePattern(
  g: Graphics, at: EdgeAt, regions: Rect4[], mat: number, color: number, side: Side, light: number, H: number, n: number, p: Paint,
): void {
  const base = shade(faceColor(mat, color, side), light);
  for (const [t0, t1, h0, h1] of regions) g.poly(wallQuad(at, t0, t1, h0, h1, n)).fill(p(base));
  // Darker toward the floor: a cheap vertical gradient.
  for (const [t0, t1, h0, h1] of regions) {
    const top = Math.min(h1, 26);
    if (top > h0) g.poly(wallQuad(at, t0, t1, h0, top, n)).fill({ color: 0x000000, alpha: 0.06 });
  }
  if (side === 'in') {
    for (let t = 0.125; t < 1; t += 0.125) vLine(g, at, regions, t, 6, H - 4, n);
    g.stroke({ width: 1, color: p(shade(base, 0.93)), alpha: 0.6 });
    for (const [t0, t1, h0] of regions) if (h0 === 0) g.poly(wallQuad(at, t0, t1, 0, 6, n)).fill(p(0xece6d8));
    hLine(g, at, regions, 6, n);
    g.stroke({ width: 1, color: p(0x9a907c), alpha: 0.7 });
    for (const [t0, t1, , h1] of regions) if (h1 === H) g.poly(wallQuad(at, t0, t1, H - 4, H, n)).fill(p(shade(base, 1.08)));
    return;
  }
  if (mat === WallMat.SIDING) {
    for (let h = 8; h < H - 2; h += 7) {
      hLine(g, at, regions, h, n);
      g.stroke({ width: 1.2, color: p(shade(base, 0.68)), alpha: 0.85 });
      hLine(g, at, regions, h + 1, n);
      g.stroke({ width: 0.8, color: p(shade(base, 1.16)), alpha: 0.5 });
    }
  } else if (mat === WallMat.BRICK) {
    const r = artRng(mat * 31 + 5);
    for (let row = 0, h = 6; h < H - 1; row++, h += 5) {
      for (let t = row % 2 === 0 ? 0 : -0.125; t < 1; t += 0.25) {
        for (const [t0, t1, h0, h1] of regions) {
          const ta = Math.max(t, t0);
          const tb = Math.min(t + 0.25, t1);
          const ha = Math.max(h, h0);
          const hb = Math.min(h + 5, h1);
          if (tb - ta > 0.01 && hb - ha > 0.5) g.poly(wallQuad(at, ta, tb, ha, hb, n)).fill(p(shade(base, 0.86 + r() * 0.24)));
        }
      }
    }
    for (let row = 0, h = 6; h < H - 1; row++, h += 5) {
      for (let t = row % 2 === 0 ? 0.25 : 0.125; t < 1; t += 0.25) vLine(g, at, regions, t, h, h + 5, n);
      hLine(g, at, regions, h, n);
    }
    g.stroke({ width: 0.8, color: p(0xb8a898), alpha: 0.75 });
  } else if (mat === WallMat.LOG) {
    for (let h = 0; h < H; h += 8) for (const [t0, t1, h0, h1] of regions) {
      const a = Math.max(h, h0);
      const b = Math.min(h + 8, h1);
      if (b - a > 1) g.poly(wallQuad(at, t0, t1, a + 2, b - 1, n)).fill({ color: p(shade(base, 1.12)), alpha: 0.6 });
    }
    for (let h = 8; h < H; h += 8) hLine(g, at, regions, h, n);
    g.stroke({ width: 1.4, color: p(shade(base, 0.55)), alpha: 0.9 });
  } else if (mat === WallMat.METAL) {
    for (let t = 0.0625; t < 1; t += 0.125) vLine(g, at, regions, t, 0, H, n);
    g.stroke({ width: 2, color: p(shade(base, 1.15)), alpha: 0.6 });
    for (let t = 0.125; t < 1; t += 0.125) vLine(g, at, regions, t, 0, H, n);
    g.stroke({ width: 1, color: p(shade(base, 0.7)), alpha: 0.7 });
    for (const [t0, t1, h0, h1] of regions) if (h1 - h0 > 30) g.poly(wallQuad(at, t0 + 0.1, Math.min(t1, t0 + 0.3), h0 + 4, h0 + 22, n)).fill({ color: p(0x8a4a24), alpha: 0.3 });
  } else if (mat === WallMat.CONCRETE) {
    hLine(g, at, regions, 48, n);
    vLine(g, at, regions, 0.02, 0, H, n);
    g.stroke({ width: 1, color: p(shade(base, 0.7)), alpha: 0.7 });
    for (const t of [0.3, 0.7]) for (const h of [24, 72]) {
      if (!regions.some(([t0, t1, h0, h1]) => t > t0 && t < t1 && h > h0 && h < h1)) continue;
      const [x, y] = at(t, h, n);
      g.circle(x, y, 1).fill(p(shade(base, 0.6)));
      vLine(g, at, regions, t, h - 14, h - 2, n);
      g.stroke({ width: 1.5, color: p(shade(base, 0.85)), alpha: 0.35 });
    }
  } else {
    // Plaster: soft stains and a hairline crack.
    for (const [t0, t1, h0, h1] of regions) {
      if (t1 - t0 < 0.3 || h1 - h0 < 30) continue;
      g.poly(wallQuad(at, t0 + 0.1, t0 + 0.25, h0 + 8, h0 + 24, n)).fill({ color: p(shade(base, 0.8)), alpha: 0.18 });
    }
  }
  // Foundation band outside with bevel edge.
  for (const [t0, t1, h0] of regions) if (h0 === 0) {
    g.poly(wallQuad(at, t0, t1, 0, 5, n)).fill(p(0x64625c));
    wallLine(g, at, t0, 5, t1, 5, n).stroke({ width: 1, color: p(0x828078), alpha: 0.6 });
  }
}

const WIN: Rect4 = [0.2, 0.8, 34, 76];
const DOOR: Rect4 = [0.2, 0.8, 0, 68];

export function solidRegions(kind: 'solid' | 'window' | 'door', H: number): Rect4[] {
  if (kind === 'solid') return [[0, 1, 0, H]];
  const [t0, t1, h0, h1] = kind === 'window' ? WIN : DOOR;
  const out: Rect4[] = [[0, t0, 0, H], [t1, 1, 0, H], [t0, t1, h1, H]];
  if (h0 > 0) out.push([t0, t1, 0, h0]);
  return out;
}

export function drawWindow(g: Graphics, at: EdgeAt, st: 'window' | 'window_open' | 'window_broken', mat: number, trim: number, side: Side, n: number, p: Paint): void {
  const [t0, t1, h0, h1] = WIN;
  const mid = (h0 + h1) / 2;
  const glass = side === 'in' ? 0x8fb2c8 : 0x5f8199;
  if (st === 'window_broken') {
    g.poly(wallQuad(at, t0, t1, h0, h1, n)).fill(p(0x0d1116));
    const r = artRng(Math.round(t0 * 100) + mat);
    for (let i = 0; i < 5; i++) {
      const ta = t0 + (i / 5) * (t1 - t0);
      const tb = ta + (t1 - t0) / 5;
      const tip = h1 - 4 - r() * 14;
      g.poly([...at(ta, h1, n), ...at(tb, h1, n), ...at((ta + tb) / 2 + (r() - 0.5) * 0.05, tip, n)]).fill({ color: p(0x9fc0d8), alpha: 0.55 });
      if (i % 2 === 0) g.poly([...at(ta, h0, n), ...at(tb, h0, n), ...at((ta + tb) / 2, h0 + 3 + r() * 8, n)]).fill({ color: p(0x9fc0d8), alpha: 0.5 });
    }
  } else if (st === 'window_open') {
    g.poly(wallQuad(at, t0, t1, h0, mid, n)).fill(p(0x141a20));
    g.poly(wallQuad(at, t0, t1, mid, h1, n)).fill({ color: p(glass), alpha: 0.9 });
    wallLine(g, at, t0, mid, t1, mid, n).stroke({ width: 2.5, color: p(trim) });
  } else {
    g.poly(wallQuad(at, t0, t1, h0, h1, n)).fill({ color: p(glass), alpha: 0.92 });
    g.poly([...at(t0 + 0.08, h0, n), ...at(t0 + 0.22, h0, n), ...at(t0 + 0.44, h1, n), ...at(t0 + 0.30, h1, n)]).fill({ color: 0xffffff, alpha: 0.22 });
    g.poly([...at(t0 + 0.28, h0, n), ...at(t0 + 0.34, h0, n), ...at(t0 + 0.54, h1, n), ...at(t0 + 0.48, h1, n)]).fill({ color: 0xffffff, alpha: 0.14 });
    g.poly(wallQuad(at, t0, t1, h1 - 3, h1, n)).fill({ color: 0x000000, alpha: 0.16 });
    wallLine(g, at, 0.5, h0, 0.5, h1, n).stroke({ width: 1.5, color: p(trim) });
    wallLine(g, at, t0, mid, t1, mid, n).stroke({ width: 1.5, color: p(trim) });
  }
  g.poly(wallQuad(at, t0, t1, h0, h1, n)).stroke({ width: 2.5, color: p(trim) });
  // Sill: top surface plus front lip, protruding toward the viewer.
  g.poly([...at(t0 - 0.04, h0, n), ...at(t1 + 0.04, h0, n), ...at(t1 + 0.04, h0, n + 0.1), ...at(t0 - 0.04, h0, n + 0.1)]).fill(p(shade(trim, 1.05)));
  g.poly(wallQuad(at, t0 - 0.04, t1 + 0.04, h0 - 3, h0, n + 0.1)).fill(p(shade(trim, 0.75)));
  if (side === 'out') g.poly(wallQuad(at, t0 - 0.02, t1 + 0.02, h1, h1 + 4, n)).fill(p(shade(mat === WallMat.BRICK ? 0x6e3a2e : trim, 0.85)));
  if (side === 'in' && st !== 'window_broken') {
    const c = CURTAINS[mat] ?? 0x7a5a5a;
    for (const [a, b] of [[t0 - 0.03, t0 + 0.12], [t1 - 0.12, t1 + 0.03]] as const) {
      g.poly(wallQuad(at, a, b, h0 - 6, h1 + 4, n + 0.02)).fill(p(c));
      for (let k = 1; k < 3; k++) wallLine(g, at, a + ((b - a) * k) / 3, h0 - 6, a + ((b - a) * k) / 3, h1 + 4, n + 0.02);
      g.stroke({ width: 1, color: p(shade(c, 0.7)), alpha: 0.8 });
    }
    g.poly(wallQuad(at, t0 - 0.05, t1 + 0.05, h1 + 2, h1 + 7, n + 0.02)).fill(p(shade(c, 0.85)));
  }
}

const DOOR_WOOD = 0x6b4a2e;

/** Recessed door panels on a plane given by a (t, h) mapping. */
function doorPanels(g: Graphics, at: EdgeAt, t0: number, t1: number, n: number, color: number, p: Paint): void {
  const w = t1 - t0;
  for (const [a, b] of [[0.12, 0.45], [0.55, 0.88]] as const) {
    for (const [ha, hb] of [[8, 30], [36, 62]] as const) {
      const ta = t0 + w * a;
      const tb = t0 + w * b;
      g.poly(wallQuad(at, ta, tb, ha, hb, n)).fill(p(shade(color, 0.86)));
      wallLine(g, at, ta, hb, tb, hb, n).stroke({ width: 1, color: p(shade(color, 0.6)), alpha: 0.8 });
      wallLine(g, at, ta, ha, tb, ha, n).stroke({ width: 1, color: p(shade(color, 1.25)), alpha: 0.6 });
    }
  }
}

export function drawDoor(g: Graphics, at: EdgeAt, st: 'door' | 'door_open' | 'door_broken', trim: number, side: Side, n: number, p: Paint): void {
  const [t0, t1, , h1] = DOOR;
  const wood = side === 'in' ? shade(DOOR_WOOD, 1.15) : DOOR_WOOD;
  // Casing around the opening.
  g.poly(wallQuad(at, t0 - 0.04, t0, 0, h1 + 3, n)).fill(p(trim));
  g.poly(wallQuad(at, t1, t1 + 0.04, 0, h1 + 3, n)).fill(p(trim));
  g.poly(wallQuad(at, t0 - 0.04, t1 + 0.04, h1, h1 + 4, n)).fill(p(trim));
  if (st === 'door') {
    g.poly(wallQuad(at, t0, t1, 0, h1, n)).fill(p(wood)).stroke({ width: 1, color: p(0x3a2818) });
    doorPanels(g, at, t0, t1, n, wood, p);
    const [kx, ky] = at(t1 - 0.08, 32, n + 0.02);
    g.poly(wallQuad(at, t1 - 0.10, t1 - 0.06, 26, 38, n + 0.01)).fill(p(0x78602a));
    g.circle(kx, ky, 2.2).fill(p(0xc4a858));
    g.circle(kx - 0.5, ky - 0.6, 0.8).fill(p(0xfff0b0));
    g.circle(kx, ky - 3.5, 0.6).fill(p(0x20180a));
    return;
  }
  g.poly(wallQuad(at, t0, t1, 0, h1, n)).fill({ color: 0x0b0b0d, alpha: 0.72 });
  g.poly(wallQuad(at, t0, t1, 0, 2, n + 0.04)).fill(p(0x5a4630));
  if (st === 'door_open') {
    // Panel swung 90 degrees toward the viewer, hinged at t0.
    const pl = (nn: number, h: number): [number, number] => at(t0, h, n + nn);
    g.poly([...pl(0, 0), ...pl(0.56, 0), ...pl(0.56, h1), ...pl(0, h1)]).fill(p(shade(wood, 0.9))).stroke({ width: 1, color: p(0x3a2818) });
    const panelAt: EdgeAt = (t, h) => pl(t * 0.56, h);
    doorPanels(g, panelAt, 0, 1, 0, shade(wood, 0.9), p);
  } else {
    const r = artRng(17);
    for (let i = 0; i < 4; i++) {
      const tb = t0 + 0.03 + r() * 0.06;
      const ha = 6 + i * 16;
      g.poly([...at(t0, ha, n), ...at(tb, ha + 2, n), ...at(t0 + 0.02, ha + 12, n)]).fill(p(wood));
    }
    g.poly(wallQuad(at, 0.3, 0.6, 0, 3, n + 0.3)).fill(p(shade(wood, 0.8)));
    g.poly(wallQuad(at, 0.5, 0.75, 0, 2.5, n + 0.18)).fill(p(shade(wood, 0.95)));
  }
}

/**
 * Lamp light filling a window pane, seen from outside at night, with a faint
 * warm halo on the wall around it. Baked once per edge; drawn over the wall
 * with alpha = lamp level, so muntins are re-darkened generically.
 */
export function drawWindowGlow(g: Graphics, at: EdgeAt, n: number): void {
  const [t0, t1, h0, h1] = WIN;
  const mid = (h0 + h1) / 2;
  for (let i = 3; i >= 1; i--) g.poly(wallQuad(at, t0 - 0.035 * i, t1 + 0.035 * i, h0 - 4 * i, h1 + 4 * i, n)).fill({ color: 0xffb860, alpha: 0.06 });
  g.poly(wallQuad(at, t0 + 0.01, t1 - 0.01, h0 + 1, h1 - 1, n)).fill({ color: 0xffc46a, alpha: 0.95 });
  g.poly(wallQuad(at, t0 + 0.06, t1 - 0.06, h0 + 4, h1 - 8, n)).fill({ color: 0xffe4ae, alpha: 0.85 });
  wallLine(g, at, 0.5, h0, 0.5, h1, n).stroke({ width: 1.5, color: 0x000000, alpha: 0.4 });
  wallLine(g, at, t0, mid, t1, mid, n).stroke({ width: 1.5, color: 0x000000, alpha: 0.4 });
}
