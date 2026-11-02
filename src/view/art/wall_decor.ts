import type { Graphics } from 'pixi.js';
import { shade } from '../color';
import { wallLine, wallQuad, type EdgeAt } from './iso_draw';

/**
 * Small things hung on interior walls so rooms feel lived in: three framed
 * paintings, a clock, a poster, a shelf with books and a mirror. Baked once per
 * edge in the wall frame and drawn over the wall face (same tint as the wall).
 */

const FRAME = 0x4a3220;

function framed(g: Graphics, at: EdgeAt, n: number, t0: number, t1: number, h0: number, h1: number, sky: number, land: number, accent: number): void {
  g.poly(wallQuad(at, t0 + 0.015, t1 + 0.015, h0 - 2, h1 - 2, n - 0.004)).fill({ color: 0x000000, alpha: 0.25 });
  g.poly(wallQuad(at, t0, t1, h0, h1, n)).fill(FRAME);
  const [a, b, c, d] = [t0 + 0.025, t1 - 0.025, h0 + 2.5, h1 - 2.5];
  g.poly(wallQuad(at, a, b, c, d, n)).fill(sky);
  const hz = c + (d - c) * 0.42;
  g.poly([...at(a, c, n), ...at(b, c, n), ...at(b, hz + 3, n), ...at((a + b) / 2, hz - 1, n), ...at(a, hz + 2, n)]).fill(land);
  const [sx, sy] = at(a + (b - a) * 0.72, c + (d - c) * 0.75, n);
  g.circle(sx, sy, 1.6).fill(accent);
}

/** A bullet hole around the local origin in the wall plane: chipped paint, cracked, or sooty. */
export function drawBulletHole(g: Graphics, at: EdgeAt, variant: number): void {
  const ring = (rt: number, rh: number): number[] => {
    const pts: number[] = [];
    for (let i = 0; i < 12; i++) pts.push(...at(Math.cos((i / 12) * Math.PI * 2) * rt, Math.sin((i / 12) * Math.PI * 2) * rh));
    return pts;
  };
  if (variant === 2) g.poly(ring(0.12, 4.2)).fill({ color: 0x000000, alpha: 0.25 });
  else g.poly(ring(0.11, 3.8)).fill({ color: 0xf0e6d4, alpha: 0.5 });
  if (variant === 1) {
    for (const [t, h] of [[0.11, 2.4], [-0.09, 3.4], [0.04, -4], [-0.12, -1.6]] as const) {
      wallLine(g, at, 0, 0, t, h).stroke({ width: 0.7, color: 0x2a2420, alpha: 0.75 });
    }
  }
  g.poly(ring(0.06, 2.1)).fill(0x120f0d);
}

export function drawWallDecor(g: Graphics, at: EdgeAt, n: number, variant: number): void {
  switch (variant) {
    case 0: framed(g, at, n, 0.28, 0.72, 42, 72, 0x9cc0d8, 0x5a7a3a, 0xf4e0a0); break;
    case 1: framed(g, at, n, 0.35, 0.65, 36, 76, 0xd8a070, 0x6a4a3a, 0xfff0c0); break;
    case 2: framed(g, at, n, 0.24, 0.76, 46, 70, 0x2a3a5a, 0x3a4a3a, 0xf0f0e0); break;
    case 3: {
      const [x, y] = at(0.5, 64, n);
      g.ellipse(x + 0.6, y + 1, 9, 9.5).fill({ color: 0x000000, alpha: 0.25 });
      g.ellipse(x, y, 9, 9.5).fill(0x2a2a2e);
      g.ellipse(x, y, 7.4, 7.9).fill(0xf4f0e6);
      g.moveTo(x, y).lineTo(x, y - 5.6).stroke({ width: 1, color: 0x1a1a1a });
      g.moveTo(x, y).lineTo(x + 3.6, y + 1.2).stroke({ width: 1, color: 0x1a1a1a });
      break;
    }
    case 4: {
      g.poly(wallQuad(at, 0.34, 0.62, 38, 72, n)).fill(0xe8e2d0);
      g.poly(wallQuad(at, 0.37, 0.59, 52, 69, n)).fill(0xc0402e);
      g.poly(wallQuad(at, 0.37, 0.59, 44, 49, n)).fill(0x2a2a2e);
      g.poly(wallQuad(at, 0.37, 0.5, 41, 43, n)).fill(0x5a5a60);
      g.poly(wallQuad(at, 0.34, 0.62, 38, 72, n)).stroke({ width: 0.8, color: 0x8a8478 });
      break;
    }
    case 5: {
      g.poly(wallQuad(at, 0.3, 0.7, 46, 48.5, n + 0.03)).fill(0x6a4a2e);
      g.poly(wallQuad(at, 0.3, 0.7, 44, 46, n)).fill(0x4a3220);
      const books = [0xa83a2e, 0x2e5a8a, 0xd8b048, 0x3a6a3a, 0x7a3a6a];
      let t = 0.33;
      books.forEach((col, i) => {
        const w = 0.045 + (i % 2) * 0.015;
        const top = 55 + ((i * 7) % 4);
        g.poly(wallQuad(at, t, t + w, 48.5, top, n + 0.01)).fill(col);
        wallLine(g, at, t + w, 48.5, t + w, top, n + 0.01).stroke({ width: 0.6, color: shade(col, 0.5) });
        t += w + 0.006;
      });
      break;
    }
    case 6: {
      g.poly(wallQuad(at, 0.4, 0.6, 42, 72, n)).fill(0x8a8478);
      g.poly(wallQuad(at, 0.415, 0.585, 44, 70, n)).fill(0xc8d8e0);
      g.poly([...at(0.43, 50, n), ...at(0.47, 50, n), ...at(0.53, 68, n), ...at(0.49, 68, n)]).fill({ color: 0xffffff, alpha: 0.45 });
      break;
    }
    default: break;
  }
}
