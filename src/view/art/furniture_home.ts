import type { Graphics } from 'pixi.js';
import type { FurnitureDef } from '../../data/furniture_registry';
import { shade } from '../color';
import { artRng } from './variants';
import { wallLine, wallQuad, type Paint } from './iso_draw';
import { boxE, ext, faceE, faceS, legs, panel, topAt, topQuad } from './furniture_kit';

/** Household furniture: kitchen, living room, bedroom, bathroom, office. */

type Draw = (g: Graphics, d: FurnitureDef, p: Paint, angle?: number) => void;
const S = 0.88; // south-face shade
const E = 0.72; // east-face shade

const counter: Draw = (g, d, p) => {
  const e = ext(0.08, 0.92, 0.08, 0.92);
  boxE(g, e, d.height - 3, d.color, p);
  for (const [t0, t1] of [[0.06, 0.48], [0.52, 0.94]] as const) panel(g, faceS(e), t0, t1, 3, d.height - 7, shade(d.color, S), p);
  panel(g, faceE(e), 0.1, 0.9, 3, d.height - 7, shade(d.color, E), p);
  boxE(g, ext(0.05, 0.95, 0.05, 0.95), 3, 0xcfc8b8, p, d.height - 3);
};

/** Counter with a steel basin and a tap at the back. */
const sink: Draw = (g, d, p) => {
  counter(g, d, p);
  const top = ext(0.05, 0.95, 0.05, 0.95);
  g.poly(topQuad(top, 0.22, 0.78, 0.3, 0.8, d.height)).fill(p(0xaab2b8)).stroke({ width: 1, color: p(0x6e767c) });
  g.poly(topQuad(top, 0.28, 0.72, 0.36, 0.74, d.height)).fill(p(0x7c868c));
  boxE(g, ext(0.47, 0.53, 0.14, 0.2), 7, 0xc8ccd0, p, d.height);
  boxE(g, ext(0.47, 0.53, 0.2, 0.34), 1.5, 0xc8ccd0, p, d.height + 6);
};

/** Plumbed sink: water in the basin and a copper feed pipe rising to the barrel upstairs. */
const sinkPlumbed: Draw = (g, d, p) => {
  sink(g, d, p);
  const top = ext(0.05, 0.95, 0.05, 0.95);
  g.poly(topQuad(top, 0.3, 0.7, 0.4, 0.72, d.height + 0.5)).fill({ color: p(0x4a8ec0), alpha: 0.85 });
  const pipe = ext(0.62, 0.7, 0.06, 0.14);
  boxE(g, pipe, PLUMBED_PIPE_TOP - d.height, 0xb8733a, p, d.height);
  boxE(g, ext(0.53, 0.7, 0.08, 0.13), 2, 0xb8733a, p, d.height + 5);
  for (const h of [d.height + 26, d.height + 52]) boxE(g, ext(0.6, 0.72, 0.04, 0.16), 2.5, 0x8a5428, p, h);
  const [vx, vy] = faceS(pipe)(0.5, d.height + 16);
  g.circle(vx, vy, 3).fill(p(0xc03a2a)).stroke({ width: 0.8, color: p(0x6a1e14) });
};

/** Pixel height the plumbed sink's feed pipe reaches (just under the storey above). */
export const PLUMBED_PIPE_TOP = 92;

const fridge: Draw = (g, d, p) => {
  const e = ext(0.14, 0.86, 0.14, 0.86);
  boxE(g, e, d.height, d.color, p);
  const f = faceS(e);
  wallLine(g, f, 0.02, 32, 0.98, 32).stroke({ width: 1, color: p(shade(d.color, 0.55)) });
  for (const [h0, h1] of [[36, 43], [12, 28]] as const) wallLine(g, f, 0.85, h0, 0.85, h1).stroke({ width: 2, color: p(0x8a8d90) });
  const [mx, my] = f(0.35, 38);
  g.rect(mx - 2, my - 2, 4, 3).fill(p(0xd04a3a));
};

const stove: Draw = (g, d, p) => {
  const e = ext(0.1, 0.9, 0.1, 0.9);
  boxE(g, e, d.height, d.color, p);
  const f = faceS(e);
  g.poly(wallQuad(f, 0.15, 0.85, 4, 14)).fill(p(0x1b1d20)).stroke({ width: 1, color: p(0x8a8d90) });
  wallLine(g, f, 0.2, 16, 0.8, 16).stroke({ width: 1.5, color: p(0xb0b4b8) });
  boxE(g, ext(0.1, 0.9, 0.1, 0.22), 6, shade(d.color, 1.1), p, d.height);
  for (const [s, t] of [[0.28, 0.42], [0.72, 0.42], [0.28, 0.78], [0.72, 0.78]] as const) {
    const [x, y] = topAt(e, s, t, d.height);
    g.ellipse(x, y, 5, 2.6).stroke({ width: 1.3, color: p(0x16171a) });
    g.ellipse(x, y, 2.4, 1.2).fill(p(0x2a2c30));
  }
};

const table: Draw = (g, d, p) => {
  const e = ext(0.1, 0.9, 0.12, 0.88);
  legs(g, e, d.height - 3, shade(d.color, 0.8), p);
  boxE(g, e, 3, d.color, p, d.height - 3);
  const [x, y] = topAt(e, 0.35, 0.4, d.height);
  g.ellipse(x, y, 5, 2.5).fill(p(0xe8e4dc)).stroke({ width: 0.8, color: p(0xa09a90) });
  const [cx, cy] = topAt(e, 0.7, 0.6, d.height);
  g.rect(cx - 1.5, cy - 4, 3, 4).fill(p(0xb04030));
};

const sofa: Draw = (g, d, p) => {
  boxE(g, ext(0.08, 0.92, 0.12, 0.88), 9, shade(d.color, 0.85), p);
  boxE(g, ext(0.08, 0.92, 0.12, 0.3), 12, d.color, p, 9);
  for (const [u0, u1] of [[0.18, 0.5], [0.5, 0.82]] as const) boxE(g, ext(u0 + 0.01, u1 - 0.01, 0.3, 0.86), 4, shade(d.color, 1.08), p, 9);
  boxE(g, ext(0.08, 0.2, 0.12, 0.88), 6, d.color, p, 9);
  boxE(g, ext(0.8, 0.92, 0.12, 0.88), 6, d.color, p, 9);
};

const tvStand: Draw = (g, d, p) => {
  const e = ext(0.1, 0.9, 0.2, 0.8);
  boxE(g, e, 12, d.color, p);
  panel(g, faceS(e), 0.08, 0.92, 2, 10, shade(d.color, S), p, 'none');
  const tv = ext(0.16, 0.84, 0.42, 0.5);
  boxE(g, ext(0.45, 0.55, 0.4, 0.52), 3, 0x202022, p, 12);
  boxE(g, tv, 20, 0x15171a, p, 15);
  const f = faceS(tv);
  g.poly(wallQuad(f, 0.05, 0.95, 17, 33)).fill(p(0x1f2a36));
  g.poly([...f(0.15, 33), ...f(0.4, 33), ...f(0.2, 17), ...f(0.05, 17)]).fill({ color: 0xffffff, alpha: 0.08 });
};

const BOOK_COLORS = [0x8a3a30, 0x2f4f7a, 0x3f6a3a, 0xc0a050, 0x6a3a6a, 0xd8d0c0, 0x2a2a2a];

const bookshelf: Draw = (g, d, p) => {
  const e = ext(0.1, 0.9, 0.1, 0.42);
  boxE(g, e, d.height, d.color, p);
  const f = faceS(e);
  const r = artRng(d.id * 7);
  for (let k = 0; k < 4; k++) {
    const h0 = 3 + k * 11.5;
    g.poly(wallQuad(f, 0.05, 0.95, h0, h0 + 9.5)).fill(p(shade(d.color, 0.45)));
    let t = 0.07;
    while (t < 0.9) {
      const w = 0.04 + r() * 0.04;
      const bh = 6 + r() * 3.5;
      if (r() > 0.12) g.poly(wallQuad(f, t, Math.min(0.93, t + w), h0, h0 + bh)).fill(p(BOOK_COLORS[Math.floor(r() * BOOK_COLORS.length)] as number));
      t += w + 0.005;
    }
  }
};

const bed: Draw = (g, d, p) => {
  const wood = 0x6a4a30;
  boxE(g, ext(0.06, 0.94, 0.06, 0.12), 24, wood, p);
  boxE(g, ext(0.08, 0.92, 0.12, 0.94), 6, wood, p);
  boxE(g, ext(0.1, 0.9, 0.13, 0.92), 5, 0xeae6de, p, 6);
  boxE(g, ext(0.2, 0.8, 0.16, 0.32), 3, 0xf6f4ee, p, 11);
  boxE(g, ext(0.09, 0.91, 0.4, 0.93), 2, d.color, p, 11);
  const e = ext(0.09, 0.91, 0.4, 0.93);
  g.poly(topQuad(e, 0, 1, 0, 0.12, 13.2)).fill(p(shade(d.color, 1.18)));
};

const dresser: Draw = (g, d, p) => {
  const e = ext(0.12, 0.88, 0.14, 0.62);
  boxE(g, e, d.height, d.color, p);
  for (let k = 0; k < 3; k++) {
    const h0 = 3 + k * 7.5;
    panel(g, faceS(e), 0.06, 0.48, h0, h0 + 6, shade(d.color, S), p);
    panel(g, faceS(e), 0.52, 0.94, h0, h0 + 6, shade(d.color, S), p);
  }
  const [x, y] = topAt(e, 0.75, 0.4, d.height);
  g.rect(x - 1, y - 8, 2, 8).fill(p(0x8a7a60));
  g.poly([x - 4, y - 8, x + 4, y - 8, x + 3, y - 13, x - 3, y - 13]).fill(p(0xe8dcb8));
};

const wardrobe: Draw = (g, d, p) => {
  const e = ext(0.1, 0.9, 0.1, 0.5);
  boxE(g, e, d.height, d.color, p);
  panel(g, faceS(e), 0.05, 0.49, 3, d.height - 5, shade(d.color, S), p, 'right');
  panel(g, faceS(e), 0.51, 0.95, 3, d.height - 5, shade(d.color, S), p, 'left');
  boxE(g, ext(0.08, 0.92, 0.08, 0.52), 2, shade(d.color, 1.1), p, d.height);
};

const toilet: Draw = (g, d, p) => {
  boxE(g, ext(0.3, 0.7, 0.18, 0.34), 20, d.color, p);
  boxE(g, ext(0.34, 0.66, 0.34, 0.72), 9, d.color, p);
  const [x, y] = topAt(ext(0.3, 0.7, 0.32, 0.8), 0.5, 0.5, 10);
  g.ellipse(x, y, 8, 4.6).fill(p(shade(d.color, 1.08))).stroke({ width: 0.8, color: p(shade(d.color, 0.6)) });
  g.ellipse(x, y + 0.5, 4.5, 2.4).fill(p(0x8fb0c0));
};

const medCabinet: Draw = (g, d, p) => {
  const sink = ext(0.3, 0.7, 0.12, 0.42);
  boxE(g, ext(0.44, 0.56, 0.18, 0.3), 14, d.color, p);
  boxE(g, sink, 4, d.color, p, 14);
  const [sx, sy] = topAt(sink, 0.5, 0.5, 18);
  g.ellipse(sx, sy, 6, 3).fill(p(shade(d.color, 0.75)));
  const cab = ext(0.22, 0.78, 0.06, 0.14);
  boxE(g, cab, 14, d.color, p, 22);
  const f = faceS(cab);
  g.poly(wallQuad(f, 0.08, 0.92, 24, 34)).fill(p(0xa8c4d0));
  g.poly([...f(0.2, 34), ...f(0.35, 34), ...f(0.2, 24), ...f(0.08, 24)]).fill({ color: 0xffffff, alpha: 0.3 });
};

const freezer: Draw = (g, d, p) => {
  const e = ext(0.08, 0.92, 0.14, 0.86);
  boxE(g, e, d.height, d.color, p);
  g.poly(topQuad(e, 0.08, 0.92, 0.1, 0.9, d.height)).fill({ color: p(0x9cc4d8), alpha: 0.7 });
  wallLine(g, faceS(e), 0.3, d.height - 4, 0.7, d.height - 4).stroke({ width: 2, color: p(0x6a7076) });
  panel(g, faceE(e), 0.2, 0.5, 6, 12, shade(0x4a5a64, E), p, 'none');
};

const desk: Draw = (g, d, p) => {
  const e = ext(0.08, 0.92, 0.14, 0.72);
  const drawers = ext(0.62, 0.9, 0.16, 0.7);
  legs(g, ext(0.1, 0.4, 0.16, 0.7), d.height - 3, shade(d.color, 0.8), p);
  boxE(g, drawers, d.height - 3, d.color, p);
  for (let k = 0; k < 3; k++) panel(g, faceS(drawers), 0.08, 0.92, 2 + k * 5.4, 6.4 + k * 5.4, shade(d.color, S), p);
  boxE(g, e, 3, d.color, p, d.height - 3);
  const mon = ext(0.3, 0.6, 0.22, 0.28);
  boxE(g, mon, 12, 0x1c1e22, p, d.height + 2);
  g.poly(wallQuad(faceS(mon), 0.08, 0.92, d.height + 4, d.height + 13)).fill(p(0x2a3a4a));
  g.poly(topQuad(e, 0.15, 0.4, 0.55, 0.85, d.height)).fill(p(0xf0ece4));
};

export const HOME_DRAWS: Record<string, Draw> = {
  COUNTER: counter, SINK: sink, SINK_PLUMBED: sinkPlumbed, FRIDGE: fridge, STOVE: stove, TABLE: table, SOFA: sofa, TV_STAND: tvStand,
  BOOKSHELF: bookshelf, BED: bed, DRESSER: dresser, WARDROBE: wardrobe, TOILET: toilet,
  MED_CABINET: medCabinet, FREEZER: freezer, DESK: desk,
};
