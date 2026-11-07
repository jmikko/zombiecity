import type { Graphics } from 'pixi.js';
import { artRng } from './variants';
import { uv, type Paint } from './iso_draw';
import { DETAIL } from './ground_detail';

/** Procedural ground-detail decals drawn on one floor diamond (coordinates from the tile's top vertex). */
export function drawDetail(g: Graphics, kind: number, variant: number, p: Paint): void {
  const r = artRng(9100 + kind * 31 + variant * 7);
  const at = (u: number, v: number, h = 0): [number, number] => uv(u, v, h);
  switch (kind) {
    case DETAIL.CRACK: {
      for (let n = 0; n < 1 + (variant % 2); n++) {
        let u = 0.15 + r() * 0.3, v = 0.15 + r() * 0.3;
        const du = 0.08 + r() * 0.07, dv = 0.06 + r() * 0.08;
        g.moveTo(...at(u, v));
        for (let i = 0; i < 6; i++) {
          u += du + (r() - 0.5) * 0.08; v += dv + (r() - 0.5) * 0.08;
          if (u > 0.92 || v > 0.92) break;
          g.lineTo(...at(u, v));
          if (r() < 0.25) g.moveTo(...at(u, v)).lineTo(...at(u + (r() - 0.5) * 0.2, v + 0.1)).moveTo(...at(u, v));
        }
        g.stroke({ width: 1, color: p(0x1b1c1f), alpha: 0.75 });
      }
      return;
    }
    case DETAIL.POTHOLE: {
      const cu = 0.35 + r() * 0.3, cv = 0.35 + r() * 0.3, s = 0.14 + r() * 0.08;
      const pts: number[] = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2, k = s * (0.75 + r() * 0.45);
        pts.push(...at(cu + Math.cos(a) * k, cv + Math.sin(a) * k));
      }
      g.poly(pts).fill({ color: p(0x55575c), alpha: 0.6 });
      g.poly(pts.map((c, i) => (i % 2 ? c + 1.5 : c))).fill({ color: p(0x1f2023), alpha: 0.9 });
      for (let i = 0; i < 5; i++) g.circle(...at(cu + (r() - 0.5) * s * 2.6, cv + (r() - 0.5) * s * 2.6), 0.8).fill({ color: p(0x6a6c70), alpha: 0.8 });
      return;
    }
    case DETAIL.MANHOLE: {
      const [x, y] = at(0.5, 0.5);
      g.ellipse(x, y, 13, 6.5).fill(p(0x2c2d30)).stroke({ width: 1.2, color: p(0x5e5f63) });
      for (let i = -2; i <= 2; i++) g.moveTo(x - 10 + Math.abs(i) * 1.2, y + i * 2.2).lineTo(x + 10 - Math.abs(i) * 1.2, y + i * 2.2);
      g.stroke({ width: 0.7, color: p(0x45464a), alpha: 0.9 });
      return;
    }
    case DETAIL.LITTER:
    case DETAIL.DEBRIS: {
      const n = 2 + Math.floor(r() * 3);
      const colors = kind === DETAIL.DEBRIS ? [0xe6e1d3, 0xd9d2bf, 0x9a8f7a] : [0xddd6c4, 0xa83a2e, 0x2f6aa0, 0xcfc06a, 0x6c6c6c];
      if (kind === DETAIL.DEBRIS) g.ellipse(...at(0.5, 0.5), 18, 8).fill({ color: p(0x6a6052), alpha: 0.12 });
      for (let i = 0; i < n; i++) {
        const [x, y] = at(0.18 + r() * 0.64, 0.18 + r() * 0.64);
        const c = p(colors[Math.floor(r() * colors.length)]!);
        const w = 2.5 + r() * 3, h = 1.5 + r() * 2, a = r() * Math.PI;
        const cs = Math.cos(a), sn = Math.sin(a) * 0.5;
        g.poly([x - w * cs + h * sn, y - w * sn - h * cs * 0.5, x + w * cs + h * sn, y + w * sn - h * cs * 0.5, x + w * cs - h * sn, y + w * sn + h * cs * 0.5, x - w * cs - h * sn, y - w * sn + h * cs * 0.5]).fill({ color: c, alpha: 0.92 });
      }
      return;
    }
    case DETAIL.WEEDS:
    case DETAIL.TUFTS: {
      const clumps = kind === DETAIL.TUFTS ? 3 + Math.floor(r() * 3) : 2 + Math.floor(r() * 2);
      const tall = kind === DETAIL.TUFTS ? 7 : 5;
      for (let c = 0; c < clumps; c++) {
        const u = kind === DETAIL.TUFTS && r() < 0.6 ? 0.08 + r() * 0.2 : 0.15 + r() * 0.7;
        const v = 0.15 + r() * 0.7;
        const [x, y] = at(u, v);
        const col = p(r() < 0.5 ? 0x5b7a34 : 0x6e8c3e);
        for (let b = 0; b < 4 + Math.floor(r() * 3); b++) {
          const lean = (r() - 0.5) * 5, h = tall * (0.6 + r() * 0.6);
          g.moveTo(x + (r() - 0.5) * 3, y).quadraticCurveTo(x + lean * 0.4, y - h * 0.6, x + lean, y - h);
        }
        g.stroke({ width: 1, color: col, alpha: 0.95 });
        if (kind === DETAIL.TUFTS && r() < 0.3) g.circle(x + 1, y - tall, 1.2).fill(p(r() < 0.5 ? 0xe8d44a : 0xf2f2ea));
      }
      return;
    }
  }
}
