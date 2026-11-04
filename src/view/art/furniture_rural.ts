import type { Graphics } from 'pixi.js';
import type { FurnitureDef } from '../../data/furniture_registry';
import { shade } from '../color';
import { uv, wallLine, wallQuad, type Paint } from './iso_draw';
import { boxE, ext, faceE, faceS, legs, panel, topAt, topQuad } from './furniture_kit';

/** Countryside, camp and utility furniture for the streamed county world. */

type Draw = (g: Graphics, d: FurnitureDef, p: Paint, angle?: number) => void;
const S = 0.88;

function wheel(g: Graphics, u: number, v: number, h: number, r: number, p: Paint): void {
  const [x, y] = uv(u, v, h);
  g.ellipse(x, y, r, r).fill(p(0x1a1a1c));
  g.ellipse(x, y, r * 0.45, r * 0.45).fill(p(0x5a5d62));
}

const hayBale: Draw = (g, d, p) => {
  const e = ext(0.12, 0.88, 0.2, 0.8);
  boxE(g, e, d.height, d.color, p);
  for (const f of [faceS(e), faceE(e)]) {
    for (let k = 1; k < 4; k++) wallLine(g, f, 0, (k * d.height) / 4, 1, (k * d.height) / 4 + 1);
    g.stroke({ width: 0.8, color: p(shade(d.color, 0.7)), alpha: 0.8 });
    for (const t of [0.3, 0.7]) wallLine(g, f, t, 0, t, d.height).stroke({ width: 1, color: p(0x7a5a2a) });
  }
};

const radioConsole: Draw = (g, d, p) => {
  const e = ext(0.1, 0.9, 0.2, 0.6);
  boxE(g, e, d.height - 8, d.color, p);
  const f = faceS(e);
  for (let i = 0; i < 4; i++) { const [x, y] = f(0.15 + i * 0.22, d.height - 14); g.circle(x, y, 1.4).fill(p(0xd0d4d8)); }
  g.poly(wallQuad(f, 0.1, 0.6, 6, 12)).fill(p(0x2a3a2a));
  boxE(g, ext(0.2, 0.7, 0.24, 0.34), 8, shade(d.color, 1.1), p, d.height - 8);
  const [lx, ly] = f(0.8, 8);
  g.circle(lx, ly, 1.3).fill(0x60ff60);
};

const radioMast: Draw = (g, d, p) => {
  const [bx, by] = uv(0.5, 0.5);
  const top = by - d.height;
  for (const dx of [-6, 6]) g.moveTo(bx + dx, by).lineTo(bx, top).stroke({ width: 1.6, color: p(d.color) });
  for (let y = by - 10; y > top + 6; y -= 12) {
    const w = 6 * ((y - top) / (by - top));
    g.moveTo(bx - w, y).lineTo(bx + w, y - 6).stroke({ width: 0.8, color: p(shade(d.color, 0.8)) });
  }
  g.circle(bx, top, 2).fill(0xff4030);
};

const tent: Draw = (g, d, p) => {
  const h = d.height;
  const ridge = [...uv(0.1, 0.5, h), ...uv(0.9, 0.5, h)];
  g.poly([...uv(0.08, 0.1), ...uv(0.92, 0.1), ridge[2]!, ridge[3]!, ridge[0]!, ridge[1]!]).fill(p(shade(d.color, 0.75)));
  g.poly([...uv(0.08, 0.9), ...uv(0.92, 0.9), ridge[2]!, ridge[3]!, ridge[0]!, ridge[1]!]).fill(p(d.color));
  g.poly([...uv(0.92, 0.1), ...uv(0.92, 0.9), ridge[2]!, ridge[3]!]).fill(p(shade(d.color, 0.6)));
  g.poly([...uv(0.92, 0.42), ...uv(0.92, 0.58), ...uv(0.92, 0.5, h * 0.7)]).fill(p(0x1a1e14));
  g.moveTo(ridge[0]!, ridge[1]!).lineTo(ridge[2]!, ridge[3]!).stroke({ width: 1, color: p(shade(d.color, 0.5)) });
};

const sandbags: Draw = (g, d, p) => {
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 4 - row; i++) {
      const u = 0.12 + i * 0.2 + row * 0.1;
      const [x, y] = uv(u + 0.08, 0.5, 2 + row * 5);
      g.ellipse(x, y, 8, 3.6).fill(p(shade(d.color, 0.9 + ((i + row) % 2) * 0.12))).stroke({ width: 0.8, color: p(shade(d.color, 0.55)) });
    }
  }
};

const generator: Draw = (g, d, p) => {
  const frame = ext(0.18, 0.82, 0.25, 0.75);
  boxE(g, frame, d.height - 4, d.color, p);
  panel(g, faceS(frame), 0.1, 0.55, 4, d.height - 9, shade(d.color, S), p, 'none');
  for (let k = 0; k < 4; k++) wallLine(g, faceS(frame), 0.62, 5 + k * 3, 0.9, 5 + k * 3).stroke({ width: 1, color: p(0x2a2a2a) });
  boxE(g, ext(0.3, 0.7, 0.35, 0.65), 4, 0x2a2c30, p, d.height - 4);
  wheel(g, 0.2, 0.75, 3, 3, p);
};

const rainBarrel: Draw = (g, d, p) => {
  const [x, y] = uv(0.5, 0.5);
  g.rect(x - 9, y - d.height, 18, d.height).fill(p(d.color));
  g.rect(x + 3, y - d.height, 6, d.height).fill(p(shade(d.color, 0.75)));
  g.ellipse(x, y, 9, 4.5).fill(p(shade(d.color, 0.8)));
  g.ellipse(x, y - d.height, 9, 4.5).fill(p(shade(d.color, 1.15)));
  g.ellipse(x, y - d.height, 6.5, 3).fill(p(0x2a4a5e));
  for (const k of [0.3, 0.7]) g.moveTo(x - 9, y - d.height * k).lineTo(x + 9, y - d.height * k).stroke({ width: 1, color: p(shade(d.color, 0.6)) });
};

/** Pixel height where a gutter downpipe meets the ceiling (just under the storey above). */
export const DOWNPIPE_TOP = 94;

/**
 * Galvanised downpipe from the roof gutter into a top-floor rain barrel: a rain head at the
 * ceiling, wall brackets, and an elbow spouting into the barrel's open lid (24 px).
 */
export function drawDownpipe(g: Graphics): void {
  const [x, y] = uv(0.5, 0.5);
  const px = x + 4;
  g.rect(px - 2.5, y - DOWNPIPE_TOP, 5, DOWNPIPE_TOP - 34).fill(0x8c949a);
  g.rect(px + 0.5, y - DOWNPIPE_TOP, 2, DOWNPIPE_TOP - 34).fill(0x6a7176);
  g.poly([px - 2.5, y - 34, px + 2.5, y - 34, px - 1, y - 27, px - 6, y - 27]).fill(0x8c949a);
  g.ellipse(px - 3.5, y - 27, 3, 1.4).fill(0x3a4246);
  g.rect(px - 6, y - DOWNPIPE_TOP, 12, 7).fill(0x9aa2a8).stroke({ width: 0.8, color: 0x5a6266 });
  for (const h of [52, 76]) g.rect(px - 3.5, y - h, 7, 2).fill(0x5a6266);
}

const campfire: Draw = (g, d, p) => {
  const [x, y] = uv(0.5, 0.5);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; g.circle(x + Math.cos(a) * 11, y + Math.sin(a) * 5.5, 2.6).fill(p(0x6a6660)); }
  g.moveTo(x - 7, y + 2).lineTo(x + 7, y - 2).moveTo(x - 6, y - 3).lineTo(x + 6, y + 3).stroke({ width: 2.4, color: p(0x4a3420) });
  g.poly([x - 5, y, x, y - 13, x + 5, y]).fill({ color: d.color, alpha: 0.95 });
  g.poly([x - 2.5, y, x, y - 7, x + 2.5, y]).fill({ color: 0xffd060, alpha: 0.95 });
};

const picnicTable: Draw = (g, d, p) => {
  const top = ext(0.12, 0.88, 0.32, 0.68);
  legs(g, top, d.height - 3, shade(d.color, 0.75), p, 0.06);
  for (const [v0, v1] of [[0.12, 0.24], [0.76, 0.88]] as const) boxE(g, ext(0.12, 0.88, v0, v1), 2, shade(d.color, 0.9), p, 8);
  boxE(g, top, 3, d.color, p, d.height - 3);
  for (const s of [0.33, 0.66]) { const a = topQuad(top, s, s, 0, 1, d.height); g.moveTo(a[0]!, a[1]!).lineTo(a[4]!, a[5]!).stroke({ width: 0.8, color: p(shade(d.color, 0.6)) }); }
};

const dumpster: Draw = (g, d, p) => {
  const e = ext(0.06, 0.94, 0.2, 0.8);
  boxE(g, e, d.height - 3, d.color, p);
  boxE(g, ext(0.04, 0.96, 0.18, 0.82), 3, shade(d.color, 0.8), p, d.height - 3);
  for (const t of [0.25, 0.5, 0.75]) wallLine(g, faceS(e), t, 3, t, d.height - 6).stroke({ width: 1, color: p(shade(d.color, 0.6)) });
  const [x, y] = topAt(e, 0.3, 0.4, d.height);
  g.ellipse(x, y, 4, 2).fill(p(0x2a2a2a));
};

const gunRack: Draw = (g, d, p) => {
  const e = ext(0.1, 0.9, 0.1, 0.22);
  boxE(g, e, d.height, d.color, p);
  const f = faceS(e);
  for (let i = 0; i < 4; i++) {
    const t = 0.18 + i * 0.2;
    wallLine(g, f, t, 6, t + 0.04, d.height - 6).stroke({ width: 2.4, color: p(0x2a2c30) });
    wallLine(g, f, t, 6, t + 0.01, 14).stroke({ width: 3, color: p(0x7a5232) });
  }
};

const bunkBed: Draw = (g, d, p) => {
  const metal = d.color;
  for (const [u, v] of [[0.1, 0.1], [0.84, 0.1], [0.1, 0.84], [0.84, 0.84]] as const) boxE(g, ext(u, u + 0.06, v, v + 0.06), d.height + 14, metal, p);
  for (const lift of [6, d.height]) {
    boxE(g, ext(0.12, 0.88, 0.12, 0.88), 3, metal, p, lift);
    boxE(g, ext(0.14, 0.86, 0.14, 0.86), 4, 0x6a7a5a, p, lift + 3);
    boxE(g, ext(0.25, 0.75, 0.15, 0.3), 2, 0xe8e4dc, p, lift + 7);
  }
};

/** Bench with a bolted single-stage press, powder measure and a tray of brass. */
const reloadingBench: Draw = (g, d, p) => {
  const e = ext(0.1, 0.9, 0.16, 0.8);
  legs(g, e, d.height - 4, shade(d.color, 0.72), p, 0.07);
  boxE(g, e, 4, d.color, p, d.height - 4);
  boxE(g, ext(0.56, 0.7, 0.3, 0.44), 4, 0x3c4048, p, d.height);
  boxE(g, ext(0.6, 0.66, 0.34, 0.4), 16, 0x5a5f68, p, d.height + 4);
  boxE(g, ext(0.22, 0.3, 0.3, 0.38), 12, 0xb8c0c8, p, d.height);
  boxE(g, ext(0.2, 0.46, 0.52, 0.72), 2, 0x4a3a28, p, d.height);
  for (const [u, v] of [[0.25, 0.58], [0.31, 0.62], [0.37, 0.57], [0.41, 0.66]] as const) {
    const [x, y] = topAt(e, u, v, d.height + 2);
    g.circle(x, y, 1.3).fill(p(0xd8b048));
  }
};

export const RURAL_DRAWS: Record<string, Draw> = {
  RELOADING_BENCH: reloadingBench,
  HAY_BALE: hayBale, RADIO_CONSOLE: radioConsole, RADIO_MAST: radioMast, TENT: tent, SANDBAGS: sandbags,
  GENERATOR: generator, RAIN_BARREL: rainBarrel, CAMPFIRE: campfire, PICNIC_TABLE: picnicTable,
  DUMPSTER: dumpster, GUN_RACK: gunRack, BUNK_BED: bunkBed,
};
