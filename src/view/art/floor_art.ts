import type { Graphics } from 'pixi.js';
import { FloorMat, FLOOR_STYLES } from '../../data/materials';
import { shade } from '../color';
import { artRng } from './variants';
import { diamond, uv, uvPoly, type Paint } from './iso_draw';

type Rnd = () => number;

const SEAMLESS = new Set<number>([
  FloorMat.GRASS, FloorMat.FOREST, FloorMat.DIRT, FloorMat.SAND, FloorMat.FIELD, FloorMat.PLOWED, FloorMat.GRAVEL,
  FloorMat.ASPHALT, FloorMat.ROAD_LINE, FloorMat.WATER, FloorMat.ASH, FloorMat.SCORCHED,
]);

/** Floor textures are baked into this frame: the tile diamond plus a 1 px bleed (2 px sideways). */
export const FLOOR_FRAME = { x: -34, y: -1, w: 68, h: 34 } as const;
/**
 * Base diamond with a 1 px bleed below its two lower edges only, tapering to nothing at the side
 * corners. Floors are drawn in camera order, so both lower neighbours are drawn later and cover the
 * bleed exactly, while it fills the anti-aliased seam under their upper edges. Bleeding past the
 * side corners (as before) poked into diagonal neighbours drawn earlier: a tooth at every tile along
 * borders between two floors, which flickered as the camera moved.
 */
const FLOOR_BLEED = [0, 0, 32, 16, 0, 33, -32, 16];

function speckle(g: Graphics, r: Rnd, n: number, color: number, p: Paint, alpha: number, size = 1.2): void {
  for (let i = 0; i < n; i++) {
    const [x, y] = uv(0.05 + r() * 0.9, 0.05 + r() * 0.9);
    g.rect(x, y, size, size * 0.7).fill({ color: p(color), alpha });
  }
}

function blob(g: Graphics, r: Rnd, color: number, p: Paint, alpha: number, size: number): void {
  const [x, y] = uv(0.25 + r() * 0.5, 0.25 + r() * 0.5);
  g.ellipse(x, y, size * (0.8 + r() * 0.5), size * 0.5 * (0.8 + r() * 0.4)).fill({ color: p(color), alpha });
}

function crack(g: Graphics, r: Rnd, color: number, p: Paint, alpha: number): void {
  let u = 0.15 + r() * 0.2;
  let v = 0.2 + r() * 0.6;
  const [x0, y0] = uv(u, v);
  g.moveTo(x0, y0);
  for (let i = 0; i < 5; i++) {
    u += 0.1 + r() * 0.08;
    v += (r() - 0.5) * 0.2;
    const [x, y] = uv(Math.min(0.92, u), Math.max(0.05, Math.min(0.95, v)));
    g.lineTo(x, y);
  }
  g.stroke({ width: 1, color: p(color), alpha });
}

function blade(g: Graphics, x: number, y: number, h: number, lean: number, color: number, p: Paint): void {
  g.moveTo(x, y).quadraticCurveTo(x + lean * 0.5, y - h * 0.6, x + lean, y - h)
    .stroke({ width: 1.1, color: p(color), alpha: 0.9 });
}

function tufts(g: Graphics, r: Rnd, n: number, color: number, p: Paint): void {
  for (let i = 0; i < n; i++) {
    const [x, y] = uv(0.08 + r() * 0.84, 0.08 + r() * 0.84);
    const c = shade(color, 0.8 + r() * 0.5);
    blade(g, x - 2, y, 4 + r() * 2, -2, c, p);
    blade(g, x, y, 5 + r() * 2, 0.5, shade(c, 1.15), p);
    blade(g, x + 2, y, 3.5 + r() * 2, 2.5, c, p);
  }
}

function flower(g: Graphics, x: number, y: number, petColor: number, dotColor: number, p: Paint): void {
  for (let a = 0; a < 4; a++) {
    const ang = (a * Math.PI) / 2;
    g.circle(x + Math.cos(ang) * 1.5, y + Math.sin(ang) * 0.9, 1).fill(p(petColor));
  }
  g.circle(x, y, 0.8).fill(p(dotColor));
}

function strips(g: Graphics, n: number, along: 'u' | 'v', color: number, p: Paint, alpha: number, width = 1): void {
  for (let i = 1; i < n; i++) {
    const k = i / n;
    const [a, b] = along === 'u' ? [uv(0, k), uv(1, k)] : [uv(k, 0), uv(k, 1)];
    g.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ width, color: p(color), alpha });
  }
}

export function drawFloor(g: Graphics, id: number, variant: number, p: Paint): void {
  const style = FLOOR_STYLES[id] ?? { color: 0x777777, accent: 0x666666 };
  const { color, accent } = style;
  const r = artRng(id * 977 + variant * 131 + 7);
  g.poly(FLOOR_BLEED).fill(p(color));

  switch (id) {
    case FloorMat.GRASS: {
      for (let i = 0; i < 4; i++) blob(g, r, shade(color, r() < 0.5 ? 0.88 : 1.12), p, 0.38, 8 + r() * 5);
      tufts(g, r, 6 + variant * 2, accent, p);
      if (variant === 1) {
        for (let i = 0; i < 3; i++) {
          const [x, y] = uv(0.25 + r() * 0.5, 0.25 + r() * 0.5);
          flower(g, x, y, 0xf4f0e6, 0xdfb428, p);
        }
      } else if (variant === 2) {
        for (let i = 0; i < 2; i++) {
          const [x, y] = uv(0.25 + r() * 0.5, 0.25 + r() * 0.5);
          flower(g, x, y, 0x7eb0e8, 0x4268a8, p);
        }
      } else if (variant === 3) {
        blob(g, r, 0x5e4c30, p, 0.45, 8);
        speckle(g, r, 6, 0x44351e, p, 0.5, 1.2);
      } else if (variant === 4) {
        for (let i = 0; i < 4; i++) {
          const [x, y] = uv(0.2 + r() * 0.6, 0.2 + r() * 0.6);
          g.ellipse(x, y, 2.2, 1.3).fill(p(0x3e682e));
        }
      }
      return;
    }
    case FloorMat.DIRT:
      speckle(g, r, 20, shade(color, 1.25), p, 0.65, 1.5);
      speckle(g, r, 14, shade(color, 0.7), p, 0.6, 1.5);
      if (variant > 0) blob(g, r, shade(color, 0.8), p, 0.45, 11);
      if (variant === 1) crack(g, r, shade(color, 0.6), p, 0.6);
      if (variant === 2) tufts(g, r, 4, 0x5d7a3e, p);
      return;
    case FloorMat.ASPHALT:
    case FloorMat.ROAD_LINE: {
      speckle(g, r, 28, shade(color, 1.25), p, 0.35, 1.2);
      speckle(g, r, 16, shade(color, 0.72), p, 0.45, 1.3);
      if (id === FloorMat.ROAD_LINE) {
        // variant >> 1 = camera axis the dash runs along (0 = u, 1 = v); variant & 1 = worn paint.
        const dash = (a0: number, a1: number, b0: number, b1: number): number[] =>
          variant >> 1 ? uvPoly([b0, a0, b1, a0, b1, a1, b0, a1]) : uvPoly([a0, b0, a1, b0, a1, b1, a0, b1]);
        g.poly(dash(0.08, 0.92, 0.45, 0.55)).fill({ color: p(accent), alpha: 0.88 });
        g.poly(dash(0.08, 0.92, 0.45, 0.475)).fill({ color: p(shade(accent, 1.2)), alpha: 0.45 });
        if (variant & 1) speckle(g, r, 10, color, p, 0.85, 2);
        return;
      }
      if (variant === 1) crack(g, r, 0x1a1b1e, p, 0.75);
      if (variant === 2) {
        blob(g, r, 0x141518, p, 0.35, 7);
        g.poly(uvPoly([0.2, 0.35, 0.8, 0.4, 0.75, 0.55, 0.15, 0.5])).fill({ color: p(0x1a1b1e), alpha: 0.28 });
      }
      if (variant === 3) g.poly(uvPoly([0.28, 0.28, 0.72, 0.28, 0.72, 0.65, 0.28, 0.65])).fill({ color: p(shade(color, 0.88)), alpha: 0.5 });
      if (variant === 4) {
        // Subtle tire skid / asphalt distress instead of repeating manholes
        g.poly(uvPoly([0.15, 0.38, 0.85, 0.42, 0.82, 0.52, 0.12, 0.48])).fill({ color: p(0x161719), alpha: 0.35 });
      }
      return;
    }
    case FloorMat.SIDEWALK: {
      g.poly(diamond(0.02)).stroke({ width: 1, color: p(shade(color, 1.15)), alpha: 0.7 });
      strips(g, 2, 'u', shade(color, 0.72), p, 0.65, 1.2);
      strips(g, 2, 'u', shade(color, 1.18), p, 0.45, 0.8);
      speckle(g, r, 12, shade(color, 0.85), p, 0.4);
      if (variant === 1) {
        crack(g, r, shade(color, 0.55), p, 0.75);
        tufts(g, r, 1, 0x5d7a3e, p);
      }
      if (variant === 2) blob(g, r, shade(color, 0.75), p, 0.35, 8);
      break;
    }
    case FloorMat.WOOD:
    case FloorMat.STAIRS: {
      for (let i = 0; i < 4; i++) {
        const v0 = i / 4;
        const tone = shade(color, 0.88 + (i % 2 === 0 ? 0.18 : 0) + r() * 0.1);
        g.poly(uvPoly([0, v0, 1, v0, 1, v0 + 0.25, 0, v0 + 0.25])).fill(p(tone));
        for (let k = 0; k < 2; k++) {
          const vv = v0 + 0.06 + r() * 0.13;
          const [a0, a1] = uv(0.02, vv);
          const [b0, b1] = uv(0.98, vv + (r() - 0.5) * 0.03);
          g.moveTo(a0, a1).lineTo(b0, b1).stroke({ width: 0.7, color: p(shade(color, 0.75)), alpha: 0.55 });
        }
        if (i === 1 || i === 3) {
          const [kx, ky] = uv(0.3 + r() * 0.4, v0 + 0.12);
          g.ellipse(kx, ky, 2.2, 1.1).fill(p(shade(color, 0.65)));
        }
        const joint = 0.2 + r() * 0.6;
        const [j0, j1] = uv(joint, v0);
        const [k0, k1] = uv(joint, v0 + 0.25);
        g.moveTo(j0, j1).lineTo(k0, k1).stroke({ width: 1.1, color: p(accent), alpha: 0.8 });
        g.circle(j0 + 1, j1 + 1, 0.5).fill(p(0x3a2818));
      }
      strips(g, 4, 'u', shade(accent, 0.75), p, 0.85, 1.2);
      if (variant === 2) blob(g, r, shade(color, 0.7), p, 0.3, 8);
      break;
    }
    case FloorMat.TILE:
    case FloorMat.LINOLEUM: {
      const check = id === FloorMat.LINOLEUM;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const f = check ? ((i + j) % 2 === 0 ? 1.08 : 0.88) : 0.95 + r() * 0.1;
        const poly = uvPoly([i / 2, j / 2, (i + 1) / 2, j / 2, (i + 1) / 2, (j + 1) / 2, i / 2, (j + 1) / 2]);
        g.poly(poly).fill(p(shade(color, f)));
        if (!check && (i + j) % 2 === 0) {
          const [sx, sy] = uv(i / 2 + 0.1, j / 2 + 0.1);
          g.circle(sx, sy, 1.2).fill({ color: 0xffffff, alpha: 0.25 });
        }
      }
      strips(g, 2, 'u', accent, p, 0.9, check ? 0.7 : 1.3);
      strips(g, 2, 'v', accent, p, 0.9, check ? 0.7 : 1.3);
      if (variant === 1) (check ? blob(g, r, shade(color, 0.75), p, 0.35, 7) : crack(g, r, shade(color, 0.5), p, 0.75));
      break;
    }
    case FloorMat.CARPET: {
      for (let i = 1; i < 14; i++) {
        const k = i / 14;
        const [a, b] = [uv(0, k), uv(1, k)];
        g.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ width: 0.8, color: p(shade(color, i % 2 ? 0.85 : 1.15)), alpha: 0.55 });
      }
      speckle(g, r, 16, shade(color, 1.3), p, 0.35, 1.1);
      if (variant === 1) blob(g, r, shade(color, 0.7), p, 0.4, 9);
      return;
    }
    case FloorMat.CONCRETE: {
      speckle(g, r, 20, shade(color, 1.25), p, 0.4);
      speckle(g, r, 12, shade(color, 0.7), p, 0.45);
      if (variant === 0) strips(g, 2, 'v', shade(color, 0.68), p, 0.65, 1.2);
      if (variant === 1) crack(g, r, shade(color, 0.5), p, 0.75);
      if (variant === 2) blob(g, r, shade(color, 0.7), p, 0.4, 10);
      break;
    }
    case FloorMat.WATER:
      g.poly(diamond()).fill(p(color));
      for (let i = 0; i < 4; i++) {
        const [x, y] = uv(0.12 + r() * 0.76, 0.12 + r() * 0.76);
        g.moveTo(x - 8, y).quadraticCurveTo(x - 4, y - 2, x, y)
          .quadraticCurveTo(x + 4, y + 2, x + 8, y)
          .stroke({ width: 1.2, color: p(shade(color, 1.45)), alpha: 0.65 });
        g.circle(x + (r() - 0.5) * 6, y, 0.9).fill({ color: 0xffffff, alpha: 0.75 });
      }
      if (variant === 1) speckle(g, r, 6, 0xffffff, p, 0.45, 1.5);
      return;
    case FloorMat.SAND:
    case FloorMat.GRAVEL:
      speckle(g, r, id === FloorMat.GRAVEL ? 32 : 20, shade(color, 1.3), p, 0.65, id === FloorMat.GRAVEL ? 2 : 1.1);
      speckle(g, r, 16, shade(color, 0.7), p, 0.6, id === FloorMat.GRAVEL ? 2 : 1.1);
      return;
    case FloorMat.FOREST:
      speckle(g, r, 18, accent, p, 0.75, 2.2);
      for (let i = 0; i < 5; i++) {
        const [x, y] = uv(0.12 + r() * 0.76, 0.12 + r() * 0.76);
        g.ellipse(x, y, 3, 1.4).fill({ color: p(r() < 0.5 ? 0xa86028 : 0x7a8a2a), alpha: 0.85 });
      }
      tufts(g, r, 4 + variant, 0x4f6b35, p);
      if (variant === 3) g.moveTo(...uv(0.18, 0.65)).lineTo(...uv(0.65, 0.42)).stroke({ width: 2.2, color: p(0x4a3420) });
      return;
    case FloorMat.SCORCHED:
      // Burnt grass: black char, grey ash drifts, a few singed stubs and dying embers.
      for (let i = 0; i < 4; i++) blob(g, r, r() < 0.5 ? 0x1a1814 : 0x3a352c, p, 0.5, 7 + r() * 6);
      speckle(g, r, 18, 0x6a645a, p, 0.55, 1.3);
      tufts(g, r, 2 + variant, 0x4a3a22, p);
      if (variant === 0) speckle(g, r, 3, 0xd0602a, p, 0.7, 1.1);
      return;
    case FloorMat.ASH:
      // A burnt-out floor: charred boards, ash heaps and debris.
      strips(g, 5, 'u', 0x161412, p, 0.6, 1.2);
      for (let i = 0; i < 3; i++) blob(g, r, r() < 0.5 ? 0x5a544e : 0x1c1916, p, 0.55, 6 + r() * 6);
      speckle(g, r, 14, 0x8a847c, p, 0.5, 1.2);
      if (variant === 1) g.moveTo(...uv(0.2, 0.6)).lineTo(...uv(0.7, 0.35)).stroke({ width: 2.4, color: p(0x120f0c) });
      return;
    case FloorMat.FIELD:
    case FloorMat.PLOWED:
      for (let i = 1; i < 6; i++) {
        const [a, b] = [uv(i / 6, 0.02), uv(i / 6, 0.98)];
        g.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({
          width: id === FloorMat.FIELD ? 2.6 : 1.8,
          color: p(id === FloorMat.FIELD ? shade(accent, 0.9 + variant * 0.15) : shade(color, 0.68)),
          alpha: 0.88,
        });
      }
      if (id === FloorMat.FIELD) speckle(g, r, 12, 0xd0c04a, p, 0.75, 1.5);
      return;
    case FloorMat.BRIDGE:
      strips(g, 4, 'u', shade(color, 0.72), p, 0.75, 1.4);
      speckle(g, r, 12, shade(color, 1.25), p, 0.45);
      break;
    case FloorMat.HELIPAD:
      g.poly(diamond(0.08)).stroke({ width: 2, color: p(accent), alpha: 0.85 });
      break;
    default:
      break;
  }
  // Built floors keep a faint joint line; natural ground, roads and water stay seamless (no tile grid).
  if (!SEAMLESS.has(id)) g.poly(diamond()).stroke({ width: 1, color: p(shade(color, 0.75)), alpha: 0.45 });
}

/**
 * Ambient-occlusion strip along one side of a floor tile next to a wall.
 * N/W are the tile's own edges; S/E are the neighbours' edges.
 */
export function drawAo(g: Graphics, side: 'N' | 'W' | 'S' | 'E'): void {
  const steps = 5;
  for (let i = 0; i < steps; i++) {
    const d0 = (i / steps) * 0.22;
    const d1 = ((i + 1) / steps) * 0.22;
    const pts = side === 'N' ? [0, d0, 1, d0, 1, d1, 0, d1]
      : side === 'S' ? [0, 1 - d0, 1, 1 - d0, 1, 1 - d1, 0, 1 - d1]
        : side === 'W' ? [d0, 0, d1, 0, d1, 1, d0, 1]
          : [1 - d0, 0, 1 - d1, 0, 1 - d1, 1, 1 - d0, 1];
    g.poly(uvPoly(pts)).fill({ color: 0x000000, alpha: 0.18 * (1 - i / steps) });
  }
}
