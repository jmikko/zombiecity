import type { Graphics } from 'pixi.js';
import { FURNITURE, furnitureByKey, type FurnitureDef } from '../../data/furniture_registry';
import { rgb, pack, shade } from '../color';
import { wallLine, wallQuad, type Paint } from './iso_draw';
import { boxE, ext, topAt } from './furniture_kit';
import { carAt, carFrame, endFace, inset, prism, sideFace, span, tyre, type CarFrame } from './vehicle_kit';

/**
 * Vehicle silhouettes built from tapered prisms: a body with a glass
 * greenhouse, sloped windscreens, wheel arches, bumpers and lights.
 * Sized to characters (~48 px) and two-tile road lanes.
 */

type Draw = (g: Graphics, d: FurnitureDef, p: Paint, angle?: number) => void;

const GLASS = 0x2e3e4e;
const HEADLIGHT = 0xfff0b0;
const TAILLIGHT = 0xc81e1e;
const CHROME = 0xc8ccd2;
const RUBBER = 0x26282c;
const RUST = 0x6e4830;

/** Far-side tyres sit behind the body; near-side ones are drawn after it inside dark arches. */
function farTyres(g: Graphics, f: CarFrame, ls: number[], r: number, p: Paint): void {
  for (const l of ls) tyre(g, f, l, 0.06, r, p);
}

function nearTyres(g: Graphics, f: CarFrame, ls: number[], r: number, p: Paint): void {
  const side = sideFace(f, 0, 1);
  for (const l of ls) {
    const [x, y] = side(l, r * 0.9);
    g.ellipse(x, y, r * 1.25, r * 1.15).fill(p(0x121214));
    tyre(g, f, l, 1, r, p);
  }
}

/** Glass cabin: tapered prism, pillars at its ends and a B-pillar, plus a sky reflection. */
function greenhouse(g: Graphics, f: CarFrame, l0: number, l1: number, t0: number, t1: number, h0: number, h1: number, roof: number, p: Paint, bPillar = 0.5): void {
  prism(g, span(f, l0, l1, 0.05, 0.95), span(f, t0, t1, 0.14, 0.86), h0, h1, { side: GLASS, top: roof }, p);
  const pillar = p(shade(roof, 0.8));
  for (const [a, b] of [[l0, t0], [l1, t1], [l0 + (l1 - l0) * bPillar, t0 + (t1 - t0) * bPillar]] as const) {
    const [x0, y0] = carAt(f, a, 0.95, h0);
    const [x1, y1] = carAt(f, b, 0.86, h1);
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 2.2, color: pillar, cap: 'round' });
  }
  const [ax, ay] = carAt(f, l0 + (l1 - l0) * 0.15, 0.94, h0 + 2);
  const [bx, by] = carAt(f, t0 + (t1 - t0) * 0.35, 0.87, h1 - 1);
  const [cx, cy] = carAt(f, t0 + (t1 - t0) * 0.5, 0.87, h1 - 1);
  const [dx, dy] = carAt(f, l0 + (l1 - l0) * 0.32, 0.94, h0 + 2);
  g.poly([ax, ay, bx, by, cx, cy, dx, dy]).fill({ color: 0xbfd4e8, alpha: 0.18 });
}

/** Bumper, lights and grille on the visible end; dark rocker strip and door seams on the side. */
function trim(g: Graphics, f: CarFrame, h: number, col: number, p: Paint, doors: number[]): void {
  const end = endFace(f, 0.04, 0.96);
  g.poly(wallQuad(end, 0, 1, 4, 7)).fill(p(f.fwd ? CHROME : RUBBER));
  if (f.fwd) {
    g.poly(wallQuad(end, 0.06, 0.24, h - 6, h - 2.5)).fill(p(HEADLIGHT));
    g.poly(wallQuad(end, 0.76, 0.94, h - 6, h - 2.5)).fill(p(HEADLIGHT));
    g.poly(wallQuad(end, 0.32, 0.68, 7.5, h - 3)).fill(p(0x1c1e22));
    for (let k = 1; k < 4; k++) wallLine(g, end, 0.32, 7.5 + k * ((h - 10.5) / 4), 0.68, 7.5 + k * ((h - 10.5) / 4)).stroke({ width: 0.7, color: p(0x5a5e66) });
  } else {
    g.poly(wallQuad(end, 0.05, 0.22, h - 6, h - 2.5)).fill(p(TAILLIGHT));
    g.poly(wallQuad(end, 0.78, 0.95, h - 6, h - 2.5)).fill(p(TAILLIGHT));
    g.poly(wallQuad(end, 0.4, 0.6, 7.5, 10.5)).fill(p(0xe8e4d0));
  }
  const side = sideFace(f, 0.02, 0.98);
  g.poly(wallQuad(side, 0, 1, 4, 6.5)).fill(p(RUBBER));
  wallLine(g, side, 0.02, h - 4, 0.98, h - 4).stroke({ width: 0.8, color: p(shade(col, 1.3)), alpha: 0.6 });
  for (const t of doors) wallLine(g, side, t, 6.5, t, h - 0.5).stroke({ width: 0.9, color: p(shade(col, 0.5)), alpha: 0.85 });
  for (const t of doors.slice(0, -1)) g.poly(wallQuad(side, t + 0.04, t + 0.09, h - 3.5, h - 2.5)).fill(p(CHROME));
}

function drawSedanBase(g: Graphics, d: FurnitureDef, p: Paint, angle = 0, livery?: 'police' | 'taxi'): void {
  const f = carFrame(angle, 1.9, 1.16);
  const col = d.color;
  const lower = livery === 'police' ? 0x1e2024 : col;
  const roof = livery === 'police' ? 0xe8eaec : col;
  const wheels = [0.19, 0.8];
  farTyres(g, f, wheels, 5.5, p);
  const body = span(f, 0, 1, 0, 1);
  prism(g, body, inset(body, 0.025), 4, 15, { side: lower, top: lower }, p);
  if (livery === 'police') g.poly(wallQuad(sideFace(f, 0.24, 0.72), 0, 1, 6.5, 14)).fill(p(0xe8eaec));
  trim(g, f, 15, lower, p, [0.26, 0.48, 0.72]);
  nearTyres(g, f, wheels, 5.5, p);
  greenhouse(g, f, 0.22, 0.76, 0.32, 0.64, 15, 26, roof, p);
  const [mx, my] = carAt(f, 0.72, 1.03, 17);
  g.ellipse(mx, my, 2.2, 1.4).fill(p(shade(lower, 0.6)));
  if (livery === 'police') {
    prism(g, span(f, 0.44, 0.52, 0.2, 0.8), span(f, 0.44, 0.52, 0.2, 0.8), 26, 29, { side: 0x222224, top: 0x2a2a2e }, p, 0);
    const [rx, ry] = carAt(f, 0.48, 0.32, 29);
    const [bx, by] = carAt(f, 0.48, 0.68, 29);
    g.ellipse(rx, ry, 2.6, 1.6).fill(p(0xff2a2a));
    g.ellipse(bx, by, 2.6, 1.6).fill(p(0x2a6aff));
  } else if (livery === 'taxi') {
    prism(g, span(f, 0.44, 0.52, 0.3, 0.7), span(f, 0.45, 0.51, 0.32, 0.68), 26, 30, { side: 0xf0ece0, top: 0xf6f2e6 }, p, 0);
  } else {
    const [rx, ry] = carAt(f, 0.86, 0.35, 15);
    g.ellipse(rx, ry, 4.5, 2.2).fill({ color: p(RUST), alpha: 0.5 });
  }
}

export const drawSedan: Draw = (g, d, p, angle = 0) => drawSedanBase(g, d, p, angle);
export const drawPolice: Draw = (g, d, p, angle = 0) => drawSedanBase(g, d, p, angle, 'police');
export const drawTaxi: Draw = (g, d, p, angle = 0) => drawSedanBase(g, d, p, angle, 'taxi');

/** Draw car parts rear-to-front when the front faces the camera, else front-to-rear. */
function inOrder(f: CarFrame, parts: (() => void)[]): void {
  (f.fwd ? parts : [...parts].reverse()).forEach((part) => part());
}

export const drawVan: Draw = (g, d, p, angle = 0) => {
  const f = carFrame(angle, 2.1, 1.2);
  const col = d.color;
  const wheels = [0.17, 0.8];
  farTyres(g, f, wheels, 6, p);
  inOrder(f, [
    () => {
      const cargo = span(f, 0, 0.74, 0, 1);
      prism(g, cargo, inset(cargo, 0.015), 4, 28, { side: col, top: shade(col, 1.05) }, p);
      if (!f.fwd) wallLine(g, endFace(f), 0.5, 7, 0.5, 26).stroke({ width: 1, color: p(shade(col, 0.5)) });
    },
    () => {
      const nose = span(f, 0.74, 1, 0, 1);
      prism(g, nose, inset(nose, 0.02), 4, 14, { side: col, top: col }, p);
      greenhouse(g, f, 0.74, 0.96, 0.74, 0.84, 14, 27, col, p, 0);
    },
  ]);
  trim(g, f, 14, col, p, [0.38, 0.72, 0.94]);
  g.poly(wallQuad(sideFace(f, 0.02, 0.72), 0, 1, 16, 18)).fill(p(shade(col, 1.25)));
  nearTyres(g, f, wheels, 6, p);
};

export const drawTruck: Draw = (g, d, p, angle = 0) => {
  const f = carFrame(angle, 2.1, 1.16);
  const col = d.color;
  const wheels = [0.18, 0.8];
  farTyres(g, f, wheels, 6.2, p);
  inOrder(f, [
    () => {
      const bed = span(f, 0, 0.46, 0, 1);
      prism(g, bed, bed, 4, 16, { side: shade(col, 0.9), top: 0x2a2c30 }, p, 0);
      const rim = span(f, 0.02, 0.44, 0.06, 0.94);
      prism(g, rim, rim, 16, 16.5, { side: 0x2a2c30, top: 0x1e2024 }, p, 0);
    },
    () => {
      const cab = span(f, 0.46, 0.74, 0, 1);
      prism(g, cab, inset(cab, 0.02), 4, 17, { side: col, top: col }, p);
      greenhouse(g, f, 0.48, 0.73, 0.5, 0.64, 17, 28, col, p, 0);
    },
    () => {
      const hood = span(f, 0.74, 1, 0, 1);
      prism(g, hood, inset(hood, 0.025), 4, 15, { side: col, top: col }, p);
    },
  ]);
  trim(g, f, 15, col, p, [0.47, 0.72]);
  nearTyres(g, f, wheels, 6.2, p);
};

export const drawTractor: Draw = (g, d, p) => {
  const f = carFrame(0, 1.6, 0.8);
  farTyres(g, f, [0.12], 9, p);
  farTyres(g, f, [0.88], 5.5, p);
  const hood = ext(0.2, 1.25, 0.2, 0.8);
  boxE(g, hood, 16, d.color, p, 5);
  boxE(g, ext(-0.35, 0.2, 0.2, 0.8), 22, shade(d.color, 0.75), p, 5);
  boxE(g, ext(-0.25, 0.05, 0.35, 0.65), 5, 0x1e1e20, p, 27);
  const [sx, sy] = topAt(hood, 0.1, 0.5, 24);
  g.circle(sx, sy, 3.5).stroke({ width: 1.5, color: p(0x222224) });
  const [ex, ey] = topAt(hood, 0.7, 0.3, 21);
  g.rect(ex - 1.5, ey - 14, 3, 14).fill(p(0x323438));
  g.ellipse(ex, ey - 14, 2.5, 1.2).fill(p(0x181818));
  tyre(g, f, 0.12, 1, 9, p);
  tyre(g, f, 0.88, 1, 5.5, p);
};

const SOOT = 0x241e1a;

/** Paint charred by fire: soot over everything, a trace of the old colour, glass and lamps gone black. */
function charred(p: Paint): Paint {
  return (c) => {
    if (c === GLASS || c === HEADLIGHT || c === TAILLIGHT) return p(0x121110);
    const [r, g, b] = rgb(c);
    const [sr, sg, sb] = rgb(SOOT);
    const k = 0.86;
    return p(pack(r + (sr - r) * k, g + (sg - g) * k, b + (sb - b) * k));
  };
}

export const VEHICLE_DRAWS: Record<string, Draw> = {
  CAR: drawSedan,
  CAR_RED: drawSedan,
  CAR_WHITE: drawSedan,
  CAR_POLICE: drawPolice,
  CAR_TAXI: drawTaxi,
  VAN: drawVan,
  TRUCK: drawTruck,
  TRACTOR: drawTractor,
};

// A burnt-out wreck is its own model (same shape) with charred paint.
for (const d of FURNITURE.values()) {
  const model = d.burntOf;
  if (!model) continue;
  const draw = VEHICLE_DRAWS[model] ?? drawSedan;
  VEHICLE_DRAWS[d.key] = (g, _d, p, angle) => draw(g, furnitureByKey(model), charred(p), angle);
}
