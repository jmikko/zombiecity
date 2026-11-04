import type { Graphics } from 'pixi.js';
import type { FurnitureDef } from '../../data/furniture_registry';
import { shade } from '../color';
import { edgeAt, uv, uvPoly, wallLine, wallQuad, type Paint } from './iso_draw';
import { boxE, ext, faceE, faceS } from './furniture_kit';

/** Prison and farm-compound art: full-height cell bars, the guard tower and the grain silo. */

type Draw = (g: Graphics, d: FurnitureDef, p: Paint, angle?: number) => void;

export const BARS_HEIGHT = 88;

/** Steel cell bars along a wall edge: floor and header rails with ten round bars between. */
export function drawBars(g: Graphics, edge: 'N' | 'W', color: number, trim: number, p: Paint): void {
  const at = edgeAt(edge);
  const top = BARS_HEIGHT;
  for (let i = 0; i < 10; i++) {
    const t = 0.05 + i * 0.1;
    wallLine(g, at, t + 0.012, 2, t + 0.012, top - 4).stroke({ width: 1.8, color: p(shade(color, 0.6)), alpha: 0.7 });
    wallLine(g, at, t, 2, t, top - 4).stroke({ width: 1.3, color: p(color) });
    wallLine(g, at, t - 0.008, 6, t - 0.008, top - 8).stroke({ width: 0.5, color: p(shade(trim, 1.3)), alpha: 0.7 });
  }
  for (const [h0, h1] of [[0, 3], [44, 46.5], [top - 5, top]] as const) {
    g.poly(wallQuad(at, 0, 1, h0, h1, 0.02)).fill(p(trim)).stroke({ width: 0.7, color: p(shade(color, 0.5)), alpha: 0.8 });
  }
}

const guardTower: Draw = (g, d, p) => {
  const deck = d.height - 34;
  const steel = 0x5a5e62;
  // Four splayed stilts with cross braces.
  const feet: [number, number][] = [[0.08, 0.08], [0.92, 0.08], [0.92, 0.92], [0.08, 0.92]];
  const heads: [number, number][] = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
  feet.forEach(([u, v], i) => {
    const [x0, y0] = uv(u, v);
    const [x1, y1] = uv(heads[i]![0], heads[i]![1], deck);
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 2.2, color: p(i === 2 ? shade(steel, 0.8) : steel) });
  });
  for (const k of [0.33, 0.66]) {
    const pts = feet.map(([u, v], i) => uv(u + (heads[i]![0] - u) * k, v + (heads[i]![1] - v) * k, deck * k));
    for (let i = 0; i < 4; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % 4]!;
      g.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ width: 1, color: p(shade(steel, 0.9)), alpha: 0.85 });
    }
  }
  // Ladder up the south-west stilt.
  const [lx0, ly0] = uv(0.5, 0.95);
  const [lx1, ly1] = uv(0.5, 0.82, deck);
  g.moveTo(lx0 - 2, ly0).lineTo(lx1 - 2, ly1).moveTo(lx0 + 2, ly0).lineTo(lx1 + 2, ly1).stroke({ width: 0.8, color: p(0x3a3a3a) });
  // Cabin: walls, wrap-around windows, overhanging flat roof and a searchlight.
  const cab = ext(0.12, 0.88, 0.12, 0.88);
  boxE(g, cab, 24, d.color, p, deck);
  for (const f of [faceS(cab), faceE(cab)]) {
    g.poly(wallQuad(f, 0.08, 0.92, deck + 10, deck + 21)).fill(p(0x1e2a30));
    g.poly(wallQuad(f, 0.1, 0.4, deck + 11, deck + 20)).fill({ color: p(0x9cb8c8), alpha: 0.35 });
  }
  boxE(g, ext(0.04, 0.96, 0.04, 0.96), 4, shade(d.color, 0.7), p, deck + 24);
  const [sx, sy] = uv(0.8, 0.5, deck + 30);
  g.ellipse(sx, sy, 3, 2.2).fill(p(0x2a2a2a));
  g.ellipse(sx - 1.5, sy + 0.5, 1.6, 1.4).fill(p(0xe8e0b0));
};

const silo: Draw = (g, d, p) => {
  const [cx, cy] = uv(0.5, 0.5);
  const rx = 26;
  const ry = 13;
  const h = d.height - 18;
  const body = d.color;
  // Cylinder: lit left, shaded right, corrugation rings, dome cap and ladder.
  g.poly([cx - rx, cy, cx - rx, cy - h, cx + rx, cy - h, cx + rx, cy]).fill(p(body));
  g.poly([cx, cy + ry, cx, cy + ry - h, cx + rx, cy - h, cx + rx, cy]).fill({ color: p(shade(body, 0.72)), alpha: 0.85 });
  g.ellipse(cx, cy, rx, ry).fill(p(shade(body, 0.8)));
  g.poly([cx - rx, cy, cx + rx, cy, cx + rx, cy - 2, cx - rx, cy - 2]).fill(p(shade(body, 0.8)));
  for (let k = 1; k < 9; k++) {
    const y = cy - (h * k) / 9;
    g.moveTo(cx - rx, y).bezierCurveTo(cx - rx * 0.5, y + ry * 1.3, cx + rx * 0.5, y + ry * 1.3, cx + rx, y).stroke({ width: 0.7, color: p(shade(body, 0.62)), alpha: 0.7 });
  }
  g.ellipse(cx, cy - h, rx, ry).fill(p(shade(body, 1.12)));
  g.poly([cx - rx, cy - h, cx, cy - h - 16, cx + rx, cy - h]).fill(p(shade(body, 1.05)));
  g.ellipse(cx, cy - h - 15, 4, 2).fill(p(shade(body, 0.7)));
  for (const dx of [-8, -4]) g.moveTo(cx + dx, cy + 8).lineTo(cx + dx, cy - h + 6).stroke({ width: 0.8, color: p(0x3a3c3e) });
  for (let y = cy + 4; y > cy - h + 8; y -= 6) g.moveTo(cx - 8, y).lineTo(cx - 4, y).stroke({ width: 0.6, color: p(0x3a3c3e) });
  g.poly(uvPoly([0.05, 0.6, 0.35, 0.6, 0.35, 0.95, 0.05, 0.95])).fill({ color: 0x000000, alpha: 0.12 });
};

export const COMPOUND_DRAWS: Record<string, Draw> = { GUARD_TOWER: guardTower, SILO: silo };
