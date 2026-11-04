import type { Graphics } from 'pixi.js';
import type { FurnitureDef } from '../../data/furniture_registry';
import { shade } from '../color';
import { uv, wallLine, wallQuad, type Paint } from './iso_draw';
import { boxE, ext, faceE, faceS, legs, panel, topAt } from './furniture_kit';

/** Gun-store display case, bar counter, boutique clothes rack and pool table. */

type Draw = (g: Graphics, d: FurnitureDef, p: Paint, angle?: number) => void;
const S = 0.88;
const E = 0.72;

const displayCase: Draw = (g, d, p) => {
  const e = ext(0.08, 0.92, 0.22, 0.78);
  boxE(g, e, 10, d.color, p);
  panel(g, faceS(e), 0.05, 0.95, 2, 8, shade(d.color, S), p, 'none');
  // Glass box on top, guns and ammo boxes inside.
  const glass = ext(0.1, 0.9, 0.24, 0.76);
  boxE(g, ext(0.18, 0.5, 0.4, 0.5), 2, 0x2a2a2c, p, 10);
  boxE(g, ext(0.58, 0.72, 0.36, 0.58), 3, 0x8a6a2a, p, 10);
  boxE(g, ext(0.76, 0.86, 0.36, 0.58), 3, 0x3a5a2a, p, 10);
  for (const f of [faceS(glass), faceE(glass)]) {
    g.poly(wallQuad(f, 0, 1, 10, d.height)).fill({ color: p(0xb8d8e8), alpha: 0.28 });
    wallLine(g, f, 0, d.height, 1, d.height).stroke({ width: 1, color: p(0xd8e8f0), alpha: 0.8 });
  }
  wallLine(g, faceS(glass), 0.15, 14, 0.35, d.height - 2).stroke({ width: 0.8, color: 0xffffff, alpha: 0.35 });
};

const barCounter: Draw = (g, d, p) => {
  const e = ext(0.04, 0.96, 0.2, 0.8);
  boxE(g, e, d.height - 3, d.color, p);
  boxE(g, ext(0.02, 0.98, 0.16, 0.84), 3, shade(d.color, 1.25), p, d.height - 3);
  panel(g, faceS(e), 0.05, 0.48, 3, d.height - 6, shade(d.color, S), p, 'none');
  panel(g, faceS(e), 0.52, 0.95, 3, d.height - 6, shade(d.color, S), p, 'none');
  wallLine(g, faceS(e), 0, 3, 1, 3).stroke({ width: 1.6, color: p(0xb0904a) });
  // Bottles and a glass on the bar top.
  const top = ext(0.02, 0.98, 0.16, 0.84);
  const bottles = [0x3a6a3a, 0x8a4a1a, 0xc8c8b8];
  bottles.forEach((c, i) => {
    const [x, y] = topAt(top, 0.25 + i * 0.12, 0.45, d.height);
    g.rect(x - 1.2, y - 9, 2.4, 9).fill(p(c));
    g.rect(x - 0.6, y - 12, 1.2, 3).fill(p(shade(c, 0.7)));
  });
  const [gx, gy] = topAt(top, 0.78, 0.5, d.height);
  g.rect(gx - 1.5, gy - 4, 3, 4).fill({ color: p(0xe0e8f0), alpha: 0.7 });
};

const clothesRack: Draw = (g, d, p) => {
  const metal = 0xb0b4b8;
  for (const u of [0.15, 0.85]) {
    const [x0, y0] = uv(u, 0.5, 0);
    const [x1, y1] = uv(u, 0.5, d.height);
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 1.4, color: p(metal) });
  }
  const [ax, ay] = uv(0.15, 0.5, d.height);
  const [bx, by] = uv(0.85, 0.5, d.height);
  g.moveTo(ax, ay).lineTo(bx, by).stroke({ width: 1.4, color: p(metal) });
  const shirts = [0x7a3a34, 0x3e5a7a, 0xd8c8a0, 0x4f6a3e, 0x2e3a4a, 0xa0603a];
  shirts.forEach((c, i) => {
    const t = 0.2 + i * 0.12;
    const [x, y] = uv(t, 0.5, d.height - 2);
    g.poly([x - 3, y, x + 3, y + 1.5, x + 3.5, y + 15, x - 2.5, y + 13.5]).fill(p(shade(c, i % 2 ? E : S)));
  });
};

const poolTable: Draw = (g, d, p) => {
  const e = ext(0.06, 0.94, 0.16, 0.84);
  legs(g, ext(0.1, 0.9, 0.2, 0.8), d.height - 5, 0x3a2414, p, 0.07);
  boxE(g, e, 5, 0x5a3a1e, p, d.height - 5);
  boxE(g, ext(0.12, 0.88, 0.22, 0.78), 0.5, d.color, p, d.height);
  const top = ext(0.12, 0.88, 0.22, 0.78);
  for (const [s, t, c] of [[0.3, 0.4, 0xf0f0e8], [0.6, 0.55, 0xc03030], [0.66, 0.42, 0xd8b030], [0.72, 0.6, 0x2a2a2a]] as const) {
    const [x, y] = topAt(top, s, t, d.height + 1);
    g.circle(x, y - 1, 1.6).fill(p(c));
  }
};

export const WORLD_DRAWS: Record<string, Draw> = {
  DISPLAY_CASE: displayCase,
  BAR_COUNTER: barCounter,
  CLOTHES_RACK: clothesRack,
  POOL_TABLE: poolTable,
};
