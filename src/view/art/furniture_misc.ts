import type { Graphics } from 'pixi.js';
import type { FurnitureDef } from '../../data/furniture_registry';
import { shade } from '../color';
import { artRng } from './variants';
import { uv, uvPoly, wallLine, wallQuad, type Paint } from './iso_draw';
import { boxE, ext, faceE, faceS, legs, panel, topAt } from './furniture_kit';

/** Commercial, storage and outdoor furniture. */

type Draw = (g: Graphics, d: FurnitureDef, p: Paint, angle?: number) => void;
const S = 0.88;
const E = 0.72;

function shelving(g: Graphics, d: FurnitureDef, p: Paint, goods: number[]): void {
  const e = ext(0.12, 0.88, 0.22, 0.78);
  boxE(g, ext(0.12, 0.88, 0.22, 0.3), d.height, shade(d.color, 0.8), p);
  const r = artRng(d.id * 13);
  for (let k = 0; k < 4; k++) {
    const h = k * 13;
    boxE(g, e, 2, d.color, p, h);
    if (k === 3) break;
    for (let t = 0.05; t < 0.9; t += 0.16) {
      const c = goods[Math.floor(r() * goods.length)] as number;
      const w = 0.08 + r() * 0.05;
      boxE(g, ext(e.u0 + t, e.u0 + t + w * 0.76, 0.42, 0.62), 5 + r() * 5, c, p, h + 2);
    }
  }
  for (const u of [0.12, 0.84]) boxE(g, ext(u, u + 0.04, 0.74, 0.78), d.height, shade(d.color, 0.7), p);
}

const shelf: Draw = (g, d, p) => shelving(g, d, p, [0xc04a3a, 0xd8b040, 0x3a6ab0, 0x4a9a5a, 0xe8e0d0, 0x8a5a3a]);
const pharmacyShelf: Draw = (g, d, p) => shelving(g, d, p, [0xf4f4f0, 0xd84040, 0x4a7ac0, 0xf0f0e8, 0x7ac0a0]);

const crate: Draw = (g, d, p) => {
  const e = ext(0.14, 0.86, 0.14, 0.86);
  boxE(g, e, d.height, d.color, p);
  for (const [f, sh] of [[faceS(e), S], [faceE(e), E]] as const) {
    for (let k = 1; k < 4; k++) wallLine(g, f, 0, (k * d.height) / 4, 1, (k * d.height) / 4);
    g.stroke({ width: 1, color: p(shade(d.color, sh * 0.6)), alpha: 0.8 });
    wallLine(g, f, 0.05, 2, 0.95, d.height - 2).stroke({ width: 2.5, color: p(shade(d.color, sh * 1.05)) });
    for (const t of [0.06, 0.94]) for (const h of [3, d.height - 3]) { const [x, y] = f(t, h); g.circle(x, y, 0.8).fill(p(0x2a2a2a)); }
  }
};

const toolRack: Draw = (g, d, p) => {
  const e = ext(0.1, 0.9, 0.1, 0.18);
  boxE(g, e, d.height, d.color, p);
  const f = faceS(e);
  for (let t = 0.1; t < 0.95; t += 0.1) for (let h = 6; h < d.height - 3; h += 6) { const [x, y] = f(t, h); g.circle(x, y, 0.5).fill(p(shade(d.color, 0.5))); }
  wallLine(g, f, 0.2, 38, 0.2, 22).stroke({ width: 1.5, color: p(0x8a6a40) });
  g.poly(wallQuad(f, 0.14, 0.27, 36, 40)).fill(p(0x5a5d62));
  g.poly([...f(0.45, 38), ...f(0.7, 38), ...f(0.7, 28), ...f(0.45, 33)]).fill(p(0xb8bcc0));
  wallLine(g, f, 0.82, 36, 0.82, 18).stroke({ width: 2, color: p(0x8090a0) });
  boxE(g, ext(0.1, 0.9, 0.18, 0.42), 2, shade(d.color, 1.1), p, 14);
};

const workbench: Draw = (g, d, p) => {
  const e = ext(0.08, 0.92, 0.14, 0.8);
  legs(g, e, d.height - 4, shade(d.color, 0.75), p, 0.07);
  boxE(g, ext(0.1, 0.9, 0.16, 0.78), 2, shade(d.color, 0.85), p, 5);
  boxE(g, e, 4, d.color, p, d.height - 4);
  boxE(g, ext(0.12, 0.26, 0.6, 0.8), 6, 0x4a5a6a, p, d.height);
  const [x, y] = topAt(e, 0.6, 0.45, d.height);
  g.rect(x - 7, y - 1, 10, 2).fill(p(0x8a6a40));
  g.rect(x + 3, y - 2.5, 4, 5).fill(p(0x5a5d62));
};

const checkout: Draw = (g, d, p) => {
  const e = ext(0.06, 0.94, 0.2, 0.8);
  boxE(g, e, d.height, d.color, p);
  panel(g, faceS(e), 0.06, 0.94, 3, d.height - 4, shade(d.color, S), p, 'none');
  boxE(g, ext(0.08, 0.6, 0.28, 0.72), 1, 0x1c1c1e, p, d.height);
  const reg = ext(0.66, 0.9, 0.3, 0.7);
  boxE(g, reg, 7, 0x3a3d42, p, d.height);
  boxE(g, ext(0.7, 0.86, 0.3, 0.38), 8, 0x26292d, p, d.height + 7);
  g.poly(wallQuad(faceS(ext(0.7, 0.86, 0.3, 0.38)), 0.1, 0.9, d.height + 9, d.height + 14)).fill(p(0x4ab070));
};

const hospitalBed: Draw = (g, d, p) => {
  const metal = 0xa0a8b0;
  legs(g, ext(0.1, 0.9, 0.08, 0.92), 8, metal, p, 0.04);
  for (const [u, v] of [[0.12, 0.1], [0.84, 0.1], [0.12, 0.88], [0.84, 0.88]] as const) {
    const [x, y] = uv(u, v);
    g.circle(x, y - 1, 1.6).fill(p(0x2a2a2a));
  }
  boxE(g, ext(0.1, 0.9, 0.08, 0.92), 3, metal, p, 8);
  boxE(g, ext(0.12, 0.88, 0.1, 0.9), 4, d.color, p, 11);
  boxE(g, ext(0.12, 0.88, 0.1, 0.3), 6, shade(d.color, 1.05), p, 15);
  boxE(g, ext(0.25, 0.75, 0.13, 0.25), 2, 0xffffff, p, 21);
  for (const u of [0.1, 0.9]) {
    const a = uvPoly([u, 0.35, u, 0.85], 20);
    g.moveTo(a[0]!, a[1]!).lineTo(a[2]!, a[3]!).stroke({ width: 1.2, color: p(metal) });
  }
  boxE(g, ext(0.08, 0.92, 0.06, 0.1), 26, metal, p);
};

const filingCabinet: Draw = (g, d, p) => {
  const e = ext(0.28, 0.72, 0.16, 0.7);
  boxE(g, e, d.height, d.color, p);
  for (let k = 0; k < 3; k++) {
    const h0 = 2 + k * 10.5;
    panel(g, faceS(e), 0.08, 0.92, h0, h0 + 9, shade(d.color, S), p, 'none');
    const f = faceS(e);
    g.poly(wallQuad(f, 0.35, 0.65, h0 + 5.5, h0 + 7.5)).fill(p(0xe8e4d8));
    wallLine(g, f, 0.4, h0 + 3.5, 0.6, h0 + 3.5).stroke({ width: 1.4, color: p(0x3a3d42) });
  }
};

const locker: Draw = (g, d, p) => {
  const e = ext(0.12, 0.88, 0.1, 0.36);
  boxE(g, e, d.height, d.color, p);
  const f = faceS(e);
  for (const [t0, t1] of [[0.04, 0.33], [0.36, 0.64], [0.67, 0.96]] as const) {
    panel(g, f, t0, t1, 2, d.height - 3, shade(d.color, S), p, 'none');
    for (let k = 0; k < 3; k++) wallLine(g, f, t0 + 0.06, d.height - 8 - k * 2, t1 - 0.06, d.height - 8 - k * 2);
    g.stroke({ width: 0.8, color: p(shade(d.color, 0.4)) });
    wallLine(g, f, t1 - 0.06, 20, t1 - 0.06, 26).stroke({ width: 1.4, color: p(0xc0c4c8) });
  }
};

function canopy(g: Graphics, cx: number, cy: number, rad: number, color: number, p: Paint, seed: number): void {
  const r = artRng(seed);
  // Deep ambient shadow underneath canopy
  for (let i = 0; i < 10; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * rad * 0.6;
    g.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.65 + 4, rad * (0.42 + r() * 0.18), rad * 0.32).fill(p(shade(color, 0.58)));
  }
  // Midtone body foliage
  for (let i = 0; i < 12; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * rad * 0.52;
    g.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.62 + 1, rad * (0.38 + r() * 0.16), rad * 0.28).fill(p(shade(color, 0.92 + r() * 0.18)));
  }
  // Sunlit highlight clumps on top-left
  for (let i = 0; i < 7; i++) {
    const d = r() * rad * 0.45;
    g.ellipse(cx - rad * 0.28 + (r() - 0.5) * d, cy - rad * 0.32 + (r() - 0.5) * d * 0.5, rad * (0.24 + r() * 0.14), rad * 0.18).fill(p(shade(color, 1.32)));
  }
}

const tree: Draw = (g, d, p) => {
  const h = d.height;
  // Ground contact shadow
  g.ellipse(0, 16, 12, 6).fill(p(0x20160d));
  // Bark trunk with root flare
  g.poly([-6, 17, -2, 16, -2, -h + 34, 2, -h + 34, 2, 16, 6, 17, 3, 16, -3, 16]).fill(p(0x4a321d));
  // Shaded trunk right-side
  g.poly([0, 16, 5, 17, 3, 16, 2, -h + 34, 0, -h + 34]).fill(p(0x2f1f12));
  // Bark groove texture
  g.moveTo(-1, 16).lineTo(-1, -h + 36).stroke({ width: 0.9, color: p(0x24180e), alpha: 0.7 });
  // Main supporting branches
  g.moveTo(0, -h + 40).lineTo(-12, -h + 26).moveTo(1, -h + 44).lineTo(13, -h + 30).stroke({ width: 3, color: p(0x4a321d), cap: 'round' });
  // Layered canopy masses
  canopy(g, 0, -h + 34, 24, d.color, p, 3);
  canopy(g, -3, -h + 17, 18, shade(d.color, 1.08), p, 5);
  canopy(g, 5, -h + 24, 14, shade(d.color, 0.96), p, 7);
};

/** A tree after a fire: a charred trunk and a few bare, blackened limbs. */
const burntTree: Draw = (g, d, p) => {
  const h = d.height;
  g.ellipse(0, 16, 14, 7).fill(p(0x141210));
  g.poly([-6, 17, -2, 15, -3, -h + 30, 0, -h + 22, 2, -h + 30, 2, 15, 6, 17]).fill(p(d.color));
  g.poly([0, 16, 5, 17, 2, 15, 2, -h + 30, 0, -h + 22]).fill(p(shade(d.color, 0.6)));
  g.moveTo(-1, -h + 52).lineTo(-13, -h + 36).lineTo(-16, -h + 38)
    .moveTo(0, -h + 44).lineTo(11, -h + 30).lineTo(15, -h + 31)
    .moveTo(-1, -h + 36).lineTo(-7, -h + 24)
    .stroke({ width: 2.2, color: p(shade(d.color, 0.8)), cap: 'round' });
  for (const [x, y] of [[-2, -10], [1, -26], [-1, 4]] as const) g.circle(x, y, 0.9).fill({ color: p(0xc0542a), alpha: 0.7 });
};

const bush: Draw = (g, d, p) => {
  g.ellipse(0, 14, 14, 6).fill(p(0x1a2612));
  canopy(g, -7, 10, 13, d.color, p, 9);
  canopy(g, 7, 11, 12, shade(d.color, 0.96), p, 11);
  canopy(g, 0, 7, 10, shade(d.color, 1.15), p, 13);
};

const pew: Draw = (g, d, p) => {
  boxE(g, ext(0.06, 0.94, 0.3, 0.75), 9, d.color, p);
  boxE(g, ext(0.06, 0.94, 0.22, 0.32), 20, shade(d.color, 0.9), p);
  for (const u of [0.06, 0.88]) boxE(g, ext(u, u + 0.06, 0.22, 0.75), 14, shade(d.color, 0.8), p);
};

const gunLocker: Draw = (g, d, p) => {
  const e = ext(0.12, 0.88, 0.1, 0.4);
  boxE(g, e, d.height, d.color, p);
  const f = faceS(e);
  panel(g, f, 0.05, 0.95, 3, d.height - 4, shade(d.color, S), p, 'none');
  g.poly(wallQuad(f, 0.15, 0.85, 16, d.height - 10)).fill(p(0x1a2028));
  for (const t of [0.3, 0.5, 0.7]) wallLine(g, f, t, 18, t, d.height - 12).stroke({ width: 2, color: p(0x2a2c30) });
  const [x, y] = f(0.88, 26);
  g.rect(x - 1.5, y - 3, 3, 6).fill(p(0xc8b070));
};

const pump: Draw = (g, d, p) => {
  boxE(g, ext(0.2, 0.8, 0.2, 0.8), 4, 0x8a8a84, p);
  const e = ext(0.32, 0.68, 0.36, 0.64);
  boxE(g, e, d.height - 4, d.color, p, 4);
  const f = faceS(e);
  g.poly(wallQuad(f, 0.15, 0.85, 24, 32)).fill(p(0x1c2a20));
  g.poly(wallQuad(f, 0.2, 0.8, 8, 14)).fill(p(0xe8e4d8));
  const [x, y] = faceE(e)(0.5, 18);
  g.moveTo(x, y).quadraticCurveTo(x + 8, y + 6, x + 4, y + 16).stroke({ width: 2, color: p(0x1a1a1a) });
};

const bell: Draw = (g, d, p) => {
  const wood = 0x5a3e24;
  for (const u of [0.2, 0.74]) boxE(g, ext(u, u + 0.06, 0.45, 0.55), d.height, wood, p);
  boxE(g, ext(0.18, 0.82, 0.45, 0.55), 4, wood, p, d.height - 4);
  const [x, y] = topAt(ext(0.2, 0.8, 0.45, 0.55), 0.5, 0.5, d.height - 8);
  g.poly([x - 4, y, x + 4, y, x + 9, y + 16, x - 9, y + 16]).fill(p(d.color)).stroke({ width: 1, color: p(shade(d.color, 0.5)) });
  g.ellipse(x, y + 16, 9, 2.5).fill(p(shade(d.color, 0.6)));
  g.poly([x - 2, y + 2, x, y + 2, x - 4, y + 14, x - 6, y + 14]).fill({ color: 0xffffff, alpha: 0.25 });
};

export const MISC_DRAWS: Record<string, Draw> = {
  SHELF: shelf, PHARMACY_SHELF: pharmacyShelf, CRATE: crate, TOOL_RACK: toolRack, WORKBENCH: workbench,
  CHECKOUT: checkout, HOSPITAL_BED: hospitalBed, FILING_CABINET: filingCabinet, LOCKER: locker,
  TREE: tree, BURNT_TREE: burntTree, BUSH: bush, PEW: pew, GUN_LOCKER: gunLocker, PUMP: pump, BELL: bell,
};
