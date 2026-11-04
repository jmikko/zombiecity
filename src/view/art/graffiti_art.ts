import type { Graphics } from 'pixi.js';
import type { EdgeAt } from './iso_draw';
import { artRng } from './variants';
import { GRAFFITI_IDS, graffitiLines, type GraffitiId } from './graffiti';

/**
 * Spray-painted marks drawn in wall space with a tiny stroke font (no assets, no fonts).
 * Baked white once per edge and mark; the tile layer tints them with the spray colour times
 * the wall's light, so one texture serves every colour, lighting and fog tone.
 */

type Stroke = readonly (readonly [number, number])[];
const G: Record<string, readonly Stroke[]> = {
  A: [[[0, 0], [0.5, 1], [1, 0]], [[0.22, 0.42], [0.78, 0.42]]],
  B: [[[0, 0], [0, 1], [0.7, 1], [0.9, 0.82], [0.7, 0.55], [0, 0.55]], [[0.7, 0.55], [1, 0.3], [0.78, 0], [0, 0]]],
  C: [[[1, 0.88], [0.72, 1], [0.25, 1], [0, 0.7], [0, 0.3], [0.25, 0], [0.72, 0], [1, 0.12]]],
  D: [[[0, 0], [0, 1], [0.6, 1], [1, 0.7], [1, 0.3], [0.6, 0], [0, 0]]],
  E: [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, 0.52], [0.72, 0.52]]],
  F: [[[1, 1], [0, 1], [0, 0]], [[0, 0.52], [0.72, 0.52]]],
  G: [[[1, 0.88], [0.72, 1], [0.25, 1], [0, 0.7], [0, 0.3], [0.25, 0], [0.8, 0], [1, 0.3], [1, 0.45], [0.55, 0.45]]],
  H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.5], [1, 0.5]]],
  I: [[[0.5, 0], [0.5, 1]]],
  K: [[[0, 0], [0, 1]], [[1, 1], [0, 0.45], [1, 0]]],
  L: [[[0, 1], [0, 0], [1, 0]]],
  M: [[[0, 0], [0, 1], [0.5, 0.42], [1, 1], [1, 0]]],
  N: [[[0, 0], [0, 1], [1, 0], [1, 1]]],
  O: [[[0.3, 0], [0, 0.3], [0, 0.7], [0.3, 1], [0.7, 1], [1, 0.7], [1, 0.3], [0.7, 0], [0.3, 0]]],
  P: [[[0, 0], [0, 1], [0.8, 1], [1, 0.8], [0.8, 0.52], [0, 0.52]]],
  R: [[[0, 0], [0, 1], [0.8, 1], [1, 0.8], [0.8, 0.52], [0, 0.52]], [[0.45, 0.52], [1, 0]]],
  S: [[[1, 0.88], [0.72, 1], [0.22, 1], [0, 0.8], [0.2, 0.56], [0.8, 0.44], [1, 0.2], [0.78, 0], [0.22, 0], [0, 0.12]]],
  T: [[[0, 1], [1, 1]], [[0.5, 1], [0.5, 0]]],
  U: [[[0, 1], [0, 0.22], [0.25, 0], [0.75, 0], [1, 0.22], [1, 1]]],
  V: [[[0, 1], [0.5, 0], [1, 1]]],
  W: [[[0, 1], [0.25, 0], [0.5, 0.6], [0.75, 0], [1, 1]]],
  X: [[[0, 0], [1, 1]], [[0, 1], [1, 0]]],
  Y: [[[0, 1], [0.5, 0.5], [1, 1]], [[0.5, 0.5], [0.5, 0]]],
  Z: [[[0, 1], [1, 1], [0, 0], [1, 0]]],
  "'": [[[0.5, 1], [0.4, 0.72]]],
  '!': [[[0.5, 1], [0.5, 0.3]], [[0.5, 0.1], [0.5, 0]]],
  '→': [[[0, 0.5], [1, 0.5]], [[0.55, 0.88], [1, 0.5], [0.55, 0.12]]],
};
const NARROW = new Set(['I', "'", '!']);

interface Pen { g: Graphics; at: EdgeAt; n: number; }

/** One spray stroke: a soft overspray halo under a crisp core. */
function spray(pen: Pen, pts: readonly (readonly [number, number])[], w = 1.4): void {
  for (const [width, alpha] of [[w * 2.6, 0.18], [w, 0.92]] as const) {
    const [x0, y0] = pen.at(pts[0]![0], pts[0]![1], pen.n);
    pen.g.moveTo(x0, y0);
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pen.at(pts[i]![0], pts[i]![1], pen.n);
      pen.g.lineTo(x, y);
    }
    pen.g.stroke({ width, color: 0xffffff, alpha, cap: 'round', join: 'round' });
  }
}

/** A line of text from t0 along the wall, baseline h, letters lh px tall; a few paint drips. */
function writeLine(pen: Pen, text: string, t0: number, cw: number, h: number, lh: number, rnd: () => number): void {
  let t = t0;
  for (const ch of text) {
    const glyph = G[ch];
    const w = NARROW.has(ch) ? cw * 0.45 : cw * 0.78;
    if (glyph) {
      const dy = (rnd() - 0.5) * 2.2;
      const slant = (rnd() - 0.5) * 0.02;
      for (const s of glyph) spray(pen, s.map(([u, v]) => [t + u * w + v * slant, h + dy + v * lh] as const), 1.3);
      if (rnd() < 0.18) spray(pen, [[t + w * 0.5, h + dy], [t + w * 0.5, h + dy - 3 - rnd() * 5]], 0.7);
    }
    t += ch === ' ' ? cw * 0.55 : w + cw * 0.22;
  }
}

function measure(text: string, cw: number): number {
  let t = 0;
  for (const ch of text) t += ch === ' ' ? cw * 0.55 : (NARROW.has(ch) ? cw * 0.45 : cw * 0.78) + cw * 0.22;
  return t;
}

function drawText(pen: Pen, text: string, rnd: () => number): void {
  const lines = graffitiLines(text.toUpperCase());
  const longest = Math.max(...lines.map((l) => l.length));
  const cw = Math.min(0.13, 0.84 / Math.max(1, longest));
  const lh = lines.length > 1 ? 11 : 13;
  lines.forEach((line, i) => {
    const width = measure(line, cw);
    const t0 = Math.max(0.06, (1 - width) / 2 + (rnd() - 0.5) * 0.06);
    writeLine(pen, line, t0, cw, 46 - i * (lh + 4), lh, rnd);
  });
}

function skull(pen: Pen, t: number, h: number): void {
  const ring: [number, number][] = [];
  for (let i = 0; i <= 12; i++) ring.push([t + Math.cos((i / 12) * Math.PI * 2) * 0.08, h + 8 + Math.sin((i / 12) * Math.PI * 2) * 7]);
  spray(pen, ring, 1.2);
  for (const dt of [-0.035, 0.035]) spray(pen, [[t + dt - 0.01, h + 9], [t + dt + 0.01, h + 9]], 2.2);
  spray(pen, [[t - 0.045, h], [t + 0.045, h]], 1.2);
  for (const dt of [-0.03, 0, 0.03]) spray(pen, [[t + dt, h + 2], [t + dt, h - 1.5]], 0.8);
}

export function drawGraffiti(g: Graphics, at: EdgeAt, n: number, variant: number, text: (id: GraffitiId) => string): void {
  const id = GRAFFITI_IDS[variant];
  if (!id) return;
  const pen: Pen = { g, at, n };
  const rnd = artRng(0x9a55 + variant * 977);
  switch (id) {
    case 'TALLY':
      for (let k = 0; k < 3; k++) {
        const t0 = 0.18 + k * 0.22;
        for (let i = 0; i < 4; i++) spray(pen, [[t0 + i * 0.04, 30 + rnd() * 2], [t0 + i * 0.04 + 0.005, 46 + rnd() * 2]], 1.2);
        if (k < 2) spray(pen, [[t0 - 0.02, 32], [t0 + 0.15, 44]], 1.2);
      }
      return;
    case 'RED_X':
      spray(pen, [[0.22, 22], [0.78, 64]], 2.6);
      spray(pen, [[0.24, 63], [0.76, 24]], 2.6);
      spray(pen, [[0.5, 41], [0.5, 33]], 0.8);
      return;
    case 'ARROW':
      spray(pen, [[0.16, 40], [0.8, 42]], 2.4);
      spray(pen, [[0.62, 52], [0.82, 42], [0.62, 31]], 2.4);
      return;
    case 'TAG_RAIDERS':
      skull(pen, 0.5, 44);
      drawTagLine(pen, text(id), 30, rnd);
      return;
    case 'TAG_COMMUNE':
      spray(pen, [[0.5, 40], [0.42, 50], [0.5, 60], [0.58, 50], [0.5, 40], [0.5, 56]], 1.4);
      drawTagLine(pen, text(id), 30, rnd);
      return;
    case 'TAG_MILITIA': {
      const star: [number, number][] = [];
      for (let i = 0; i <= 5; i++) {
        const a = Math.PI / 2 + (i * 4 * Math.PI) / 5;
        star.push([0.5 + Math.cos(a) * 0.09, 50 + Math.sin(a) * 9]);
      }
      spray(pen, star, 1.4);
      drawTagLine(pen, text(id), 30, rnd);
      return;
    }
    default:
      drawText(pen, text(id), rnd);
  }
}

function drawTagLine(pen: Pen, text: string, h: number, rnd: () => number): void {
  const s = text.toUpperCase();
  const cw = Math.min(0.12, 0.86 / Math.max(1, s.length));
  writeLine(pen, s, Math.max(0.05, (1 - measure(s, cw)) / 2), cw, h, 9, rnd);
}

