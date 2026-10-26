import { Rectangle, type Graphics } from 'pixi.js';
import { shade } from '../color';
import { artRng } from './variants';
import type { Paint } from './iso_draw';
import { BUSH_HEIGHT, TREE_VARIANTS, foliageFor, treeHeightPx, type FoliagePalette } from './flora';

/**
 * Baked trees and bushes. Origin = the tile's top vertex, trunk on the tile
 * centre (0, 16); light comes from the upper left like the sun shadows.
 */

type Rnd = () => number;
interface Clump { x: number; y: number; r: number; c: number; }

const SNOW = 0xf2f6fa;
const SNOW_SHADE = 0xc4d0de;
const BASE_Y = 16;

export function treeFrame(variant: number): Rectangle {
  const h = treeHeightPx(variant);
  return new Rectangle(-80, -h - 16, 160, h + 48);
}

export function bushFrame(): Rectangle {
  return new Rectangle(-40, -BUSH_HEIGHT - 8, 80, BUSH_HEIGHT + 40);
}

function groundShadow(g: Graphics, rx: number): void {
  for (let i = 0; i < 3; i++) {
    const k = 1 - i * 0.25;
    g.ellipse(0, BASE_Y + 1, rx * k, rx * 0.45 * k).fill({ color: 0x000000, alpha: 0.12 });
  }
}

function trunk(g: Graphics, top: number, w0: number, w1: number, bark: number, p: Paint, birch = false): void {
  const y0 = BASE_Y;
  g.poly([-w0 - 3, y0 + 1, -w0, y0 - 4, -w1, top, w1, top, w0, y0 - 4, w0 + 3, y0 + 1]).fill(p(bark))
    .stroke({ width: 1, color: p(shade(bark, 0.4)), alpha: 0.7 });
  g.poly([w0 * 0.25, y0, w0 + 3, y0 + 1, w0, y0 - 4, w1, top, w1 * 0.2, top]).fill(p(shade(bark, birch ? 0.8 : 0.6)));
  g.poly([-w0, y0 - 4, -w0 * 0.45, y0 - 4, -w1 * 0.45, top, -w1, top]).fill(p(shade(bark, 1.25)));
  const r = artRng(Math.round(top * 7 + w0 * 13));
  for (let y = y0 - 6; y > top + 3; y -= birch ? 7 : 5) {
    const t = (y0 - y) / (y0 - top);
    const w = w0 + (w1 - w0) * t;
    if (birch) {
      const x = -w + r() * w;
      g.rect(x, y, w * (0.5 + r() * 0.6), 1.3).fill(p(0x2a2622));
    } else {
      const x = (r() - 0.5) * w * 1.2;
      g.moveTo(x, y).lineTo(x + (r() - 0.5) * 1.5, y - 4).stroke({ width: 0.8, color: p(shade(bark, 0.5)), alpha: 0.8 });
    }
  }
}

/** Recursive bare branches; snow settles on the upper side of thick limbs. */
function branches(g: Graphics, r: Rnd, x: number, y: number, ang: number, len: number, w: number, depth: number, bark: number, snow: number, p: Paint, tips: [number, number][]): void {
  const ex = x + Math.cos(ang) * len;
  const ey = y + Math.sin(ang) * len;
  g.moveTo(x, y).lineTo(ex, ey).stroke({ width: w, color: p(bark), cap: 'round' });
  if (snow > 0 && w > 1.1 && Math.abs(Math.cos(ang)) > 0.25) {
    g.moveTo(x, y - w * 0.5).lineTo(ex, ey - w * 0.5).stroke({ width: Math.max(1, w * 0.55 * snow), color: p(SNOW), cap: 'round' });
  }
  if (depth <= 0 || w < 0.7) { tips.push([ex, ey]); return; }
  const n = 2 + (r() < 0.35 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const spread = (i / (n - 1) - 0.5) * 1.15 + (r() - 0.5) * 0.4;
    branches(g, r, ex, ey, ang + spread, len * (0.62 + r() * 0.18), w * 0.64, depth - 1, bark, snow, p, tips);
  }
}

/** Leaf clumps scattered inside an ellipse, sized by foliage density. */
function clumps(r: Rnd, cx: number, cy: number, rx: number, ry: number, pal: FoliagePalette, count: number, size: number): Clump[] {
  const out: Clump[] = [];
  const n = Math.round(count * Math.min(1, pal.density * 1.3));
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 0.78;
    const rr = size * (0.75 + r() * 0.45) * (0.55 + 0.45 * pal.density);
    out.push({ x: cx + Math.cos(a) * rx * d, y: cy + Math.sin(a) * ry * d, r: rr, c: pal.leaves[Math.floor(r() * pal.leaves.length)]! });
  }
  return out.sort((a, b) => a.y - b.y);
}

/** A lumpy leaf bunch: a core plus lobes around its rim (never a smooth ball). */
function lobes(g: Graphics, r: Rnd, x: number, y: number, rad: number, flat: number, grow: number, color: number): void {
  g.ellipse(x, y, rad * 0.72 + grow, rad * 0.72 * flat + grow).fill(color);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + r() * 0.6;
    const lr = rad * (0.34 + r() * 0.14);
    g.ellipse(x + Math.cos(a) * rad * 0.62, y + Math.sin(a) * rad * 0.62 * flat, lr + grow, lr * flat + grow).fill(color);
  }
}

/** Outline, shaded clumps lit from the upper left, leaf speckle and accents. */
function drawClumps(g: Graphics, r: Rnd, cs: Clump[], cy: number, ry: number, pal: FoliagePalette, p: Paint, flat = 1): void {
  if (!cs.length) return;
  const outline = p(shade(pal.leaves[0]!, 0.28));
  const seed = Math.floor(r() * 1e6);
  // Same lobe layout for the outline and the fills, so the outline hugs the silhouette.
  let rr = artRng(seed);
  for (const c of cs) lobes(g, rr, c.x, c.y + 1, c.r, flat, 1.6, outline);
  rr = artRng(seed);
  for (const c of cs) {
    const low = Math.max(0, Math.min(1, (c.y - cy) / ry));
    const base = shade(c.c, 1 - low * 0.22);
    const s = artRng(Math.floor(r() * 1e6));
    lobes(g, rr, c.x, c.y, c.r, flat, 0, p(shade(base, 0.62)));
    lobes(g, s, c.x - c.r * 0.12, c.y - c.r * 0.16 * flat, c.r * 0.8, flat, 0, p(base));
    if (c.y < cy + ry * 0.25) {
      for (let k = 0; k < 3; k++) g.ellipse(c.x - c.r * (0.25 + r() * 0.2), c.y - c.r * (0.35 + r() * 0.15) * flat, c.r * 0.22, c.r * 0.18 * flat).fill(p(shade(base, 1.3)));
    }
    for (let k = 0; k < 9; k++) {
      const a = r() * Math.PI * 2;
      const d = r() * c.r * 0.85;
      const lit = Math.cos(a) - Math.sin(a) * 0.5 < -0.2;
      g.rect(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d * flat, 1.5, 1.1).fill({ color: p(shade(base, lit ? 1.38 : 0.5)), alpha: 0.75 });
    }
    if (pal.accent && r() < 0.5) {
      for (let k = 0; k < 2; k++) g.circle(c.x + (r() - 0.5) * c.r * 1.4, c.y + (r() - 0.5) * c.r * flat, 1.1).fill(p(pal.accent));
    }
    if (pal.snow > 0 && c.y < cy + ry * 0.35) {
      g.ellipse(c.x - c.r * 0.1, c.y - c.r * 0.55 * flat, c.r * 0.72, c.r * 0.3 * flat * (0.6 + pal.snow * 0.5)).fill(p(SNOW));
    }
  }
}

/** Broadleaf tree: trunk, a branch skeleton and a crown of clumps (thin or bare out of season). */
function broadleaf(g: Graphics, h: number, kind: 'OAK' | 'MAPLE' | 'BIRCH', pal: FoliagePalette, p: Paint, seed: number): void {
  const r = artRng(seed);
  const birch = kind === 'BIRCH';
  const bark = birch ? 0xe6e1d6 : kind === 'OAK' ? 0x4a3420 : 0x55402c;
  const rx = h * (kind === 'OAK' ? 0.4 : kind === 'MAPLE' ? 0.32 : 0.22);
  const ry = h * (kind === 'OAK' ? 0.28 : kind === 'MAPLE' ? 0.33 : 0.34);
  const cy = BASE_Y - h + ry + 4;
  const top = cy + ry * 0.35;
  const w0 = h * (birch ? 0.028 : kind === 'OAK' ? 0.05 : 0.04);
  groundShadow(g, rx * 0.55);
  trunk(g, top, w0, w0 * 0.6, bark, p, birch);
  const tips: [number, number][] = [];
  const limb = birch ? 0x8a8478 : shade(bark, 0.9);
  const reach = (kind === 'OAK' ? 0.42 : 0.36) * ry;
  for (const ang of [-2.35, -1.6, -0.8]) branches(g, r, (r() - 0.5) * w0, top + 2, ang + (r() - 0.5) * 0.3, reach, w0 * 0.9, 3, limb, pal.snow, p, tips);
  const cs = clumps(r, 0, cy, rx, ry, pal, kind === 'OAK' ? 30 : 26, rx * (birch ? 0.36 : 0.3));
  drawClumps(g, r, cs, cy, ry, pal, p);
}

/** Pine: a tall bare trunk under a flat, clumpy dark crown. */
function pine(g: Graphics, h: number, pal: FoliagePalette, p: Paint, seed: number): void {
  const r = artRng(seed);
  const rx = h * 0.2;
  const ry = h * 0.26;
  const cy = BASE_Y - h + ry + 2;
  groundShadow(g, rx * 0.7);
  trunk(g, cy, h * 0.03, h * 0.018, 0x6a4430, p);
  const tips: [number, number][] = [];
  for (let i = 0; i < 4; i++) branches(g, r, 0, cy + ry * (0.1 + i * 0.12), i % 2 ? -0.5 : -2.6, rx * 0.6, 1.6, 1, 0x4a3020, 0, p, tips);
  const cs = clumps(r, 0, cy, rx, ry, pal, 18, rx * 0.42);
  drawClumps(g, r, cs, cy, ry, pal, p, 0.62);
}

/** Spruce: stacked jagged skirts from near the ground to a spire. */
function spruce(g: Graphics, h: number, pal: FoliagePalette, p: Paint, seed: number): void {
  const r = artRng(seed);
  const maxW = h * 0.27;
  const bottom = BASE_Y - h * 0.08;
  const apex = BASE_Y - h;
  groundShadow(g, maxW * 0.7);
  trunk(g, bottom - 4, h * 0.03, h * 0.025, 0x4a3020, p);
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const yb = bottom + (apex - bottom) * t * 0.88;
    const yt = yb - (bottom - apex) * 0.3;
    const hw = maxW * (1 - t * 0.85) * (0.9 + r() * 0.15);
    const c = pal.leaves[i % pal.leaves.length]!;
    const pts: number[] = [0, yt];
    const teeth = 5;
    for (let k = 0; k <= teeth * 2; k++) {
      const x = hw - (k / (teeth * 2)) * hw * 2;
      pts.push(x, yb + (k % 2 === 0 ? 2 : -2.5) - Math.abs(x) * 0.12);
    }
    g.poly(pts).fill(p(shade(c, 0.62))).stroke({ width: 1.6, color: p(shade(c, 0.3)), join: 'round' });
    g.poly([0, yt + 1, -hw * 0.92, yb - 1.5, -hw * 0.2, yb - 1, 0, yb - 2]).fill(p(c));
    g.moveTo(0, yt + 2).lineTo(-hw * 0.7, yb - 3).stroke({ width: 1.4, color: p(shade(c, 1.3)), alpha: 0.7 });
    for (let k = 0; k < 6; k++) {
      const x = (r() - 0.5) * hw * 1.6;
      const y = yb - 2 - r() * (yb - yt) * 0.6;
      if (Math.abs(x) < hw * (1 - (yb - y) / (yb - yt))) g.moveTo(x, y).lineTo(x + (x < 0 ? -2 : 2), y + 2).stroke({ width: 0.9, color: p(shade(c, x < 0 ? 1.35 : 0.5)), alpha: 0.8 });
    }
    if (pal.snow > 0) {
      g.moveTo(0, yt + 1).lineTo(-hw * 0.85, yb - 2).stroke({ width: 1.5 + pal.snow * 2, color: p(SNOW), cap: 'round' });
      g.moveTo(0, yt + 1).lineTo(hw * 0.8, yb - 2).stroke({ width: 1 + pal.snow * 1.5, color: p(SNOW_SHADE), cap: 'round' });
    }
  }
}

/** Dead snag: grey trunk with a broken top and a few bare limbs. */
function snag(g: Graphics, h: number, pal: FoliagePalette, p: Paint, seed: number): void {
  const r = artRng(seed);
  const bark = 0x6a5a48;
  const top = BASE_Y - h * 0.82;
  groundShadow(g, h * 0.12);
  trunk(g, top, h * 0.045, h * 0.03, bark, p);
  g.poly([-h * 0.03, top, -h * 0.01, top - 9, h * 0.008, top - 3, h * 0.03, top - 6, h * 0.03, top]).fill(p(shade(bark, 0.85)));
  const tips: [number, number][] = [];
  for (const [y, ang] of [[0.55, -2.5], [0.42, -0.6], [0.7, -2.1], [0.3, -1.0]] as const) {
    branches(g, r, 0, BASE_Y - h * y, ang, h * 0.16, h * 0.022, 2, shade(bark, 0.9), pal.snow, p, tips);
  }
}

export function drawTree(g: Graphics, variant: number, phase: number, p: Paint): void {
  const v = TREE_VARIANTS[variant] ?? TREE_VARIANTS[0]!;
  const h = treeHeightPx(variant);
  const pal = foliageFor(v.species, phase);
  const seed = variant * 101 + 17;
  switch (v.species) {
    case 'PINE': pine(g, h, pal, p, seed); break;
    case 'SPRUCE': spruce(g, h, pal, p, seed); break;
    case 'SNAG': snag(g, h, pal, p, seed); break;
    default: broadleaf(g, h, v.species, pal, p, seed);
  }
}

/** Bush variants: 0 deciduous shrub, 1 evergreen shrub, 2 flowering/berry shrub. */
export function drawBush(g: Graphics, variant: number, phase: number, p: Paint): void {
  const r = artRng(variant * 37 + 5);
  const evergreen = variant === 1;
  const pal = foliageFor(evergreen ? 'SPRUCE' : 'MAPLE', phase);
  const shrub: FoliagePalette = evergreen
    ? { ...pal, leaves: [0x2f5e30, 0x3c6e38, 0x2a5228] }
    : { ...pal, accent: variant === 2 ? (phase <= 1 ? 0xb8282a : phase >= 4 ? 0xe86a9a : 0) : pal.accent };
  const rx = evergreen ? 20 : 17;
  const ry = evergreen ? 10 : 12;
  const cy = BASE_Y - ry + 2;
  groundShadow(g, rx * 0.95);
  if (pal.density < 0.6 && !evergreen) {
    const tips: [number, number][] = [];
    for (const ang of [-2.4, -1.9, -1.5, -1.1, -0.7]) branches(g, r, (r() - 0.5) * 6, BASE_Y, ang, ry * 0.8, 1.6, 2, 0x5a4232, pal.snow, p, tips);
  }
  drawClumps(g, r, clumps(r, 0, cy, rx, ry, shrub, 11, rx * 0.5), cy, ry, shrub, p, evergreen ? 0.75 : 0.9);
}
