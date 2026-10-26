import type { Graphics } from 'pixi.js';
import type { FurnitureDef } from '../../data/furniture_registry';
import { shade } from '../color';
import { uv, wallQuad, type Paint } from './iso_draw';
import { boxE, ext, faceE, faceS, topAt, topQuad } from './furniture_kit';

/**
 * Proportionate vehicle silhouettes for the 2.5D world:
 * Sedans, Police Cruisers, Taxis, Vans, Pickups, and Tractors.
 * Designed to match character height (~48px) and road lanes (~2 tiles).
 */

type Draw = (g: Graphics, d: FurnitureDef, p: Paint, angle?: number) => void;

const GLASS = 0x364858;
const GLASS_FRONT = 0x486074;
const HEADLIGHT = 0xffe888;
const TAILLIGHT = 0xcc2424;
const CHROME = 0xd0d4d8;
const RUST = 0x6e4830;

function wheel(g: Graphics, u: number, v: number, h = 4, r = 5.5, p: Paint): void {
  const [x, y] = uv(u, v, h);
  g.ellipse(x, y, r, r * 0.9).fill(p(0x1a1a1c));
  g.ellipse(x, y, r * 0.45, r * 0.4).fill(p(0x6a6d72));
  g.circle(x, y, 1.2).fill(p(CHROME));
}

function sedanGeometry(angle: number) {
  const e0 = angle === 0 || angle === 2;
  const fwd = angle === 0 || angle === 1;
  const body = e0 ? ext(-0.45, 1.45, -0.08, 1.08) : ext(-0.08, 1.08, -0.45, 1.45);
  const cab = e0
    ? (fwd ? ext(-0.25, 0.85, 0.02, 0.98) : ext(0.15, 1.25, 0.02, 0.98))
    : (fwd ? ext(0.02, 0.98, -0.25, 0.85) : ext(0.02, 0.98, 0.15, 1.25));
  return { e0, fwd, body, cab };
}

function drawSedanBase(g: Graphics, d: FurnitureDef, p: Paint, angle = 0, livery?: 'police' | 'taxi'): void {
  const { e0, fwd, body, cab } = sedanGeometry(angle);
  const col = d.color;
  const cabCol = livery === 'police' ? 0xe8eaec : shade(col, 0.96);

  // Wheels
  if (e0) {
    for (const u of [-0.2, 1.2]) for (const v of [0.0, 1.0]) wheel(g, u, v, 4, 5.5, p);
  } else {
    for (const v of [-0.2, 1.2]) for (const u of [0.0, 1.0]) wheel(g, u, v, 4, 5.5, p);
  }

  // Lower chassis & main body
  boxE(g, body, 13, col, p, 3);

  // Police door panel contrast
  if (livery === 'police') {
    if (e0) {
      g.poly(wallQuad(faceS(body), 0.28, 0.72, 4, 15)).fill(p(0xe8eaec));
    } else {
      g.poly(wallQuad(faceE(body), 0.28, 0.72, 4, 15)).fill(p(0xe8eaec));
    }
  }

  // Upper passenger cabin
  boxE(g, cab, 12, cabCol, p, 16);

  // Windows & lights
  if (e0) {
    const s = faceS(cab);
    g.poly(wallQuad(s, 0.1, 0.44, 17, 27)).fill(p(GLASS));
    g.poly(wallQuad(s, 0.52, 0.88, 17, 27)).fill(p(GLASS));
    g.poly(wallQuad(s, 0.12, 0.36, 20, 26)).fill({ color: 0xffffff, alpha: 0.2 });
    g.poly(wallQuad(s, 0.54, 0.78, 20, 26)).fill({ color: 0xffffff, alpha: 0.2 });
    g.poly(wallQuad(faceE(body), 0.08, 0.92, 4, 7)).fill(p(CHROME));
    if (fwd) {
      g.poly(wallQuad(faceE(cab), 0.12, 0.88, 17, 27)).fill(p(GLASS_FRONT));
      g.poly(wallQuad(faceE(cab), 0.18, 0.65, 20, 26)).fill({ color: 0xffffff, alpha: 0.22 });
      g.poly(wallQuad(faceE(body), 0.15, 0.35, 8, 14)).fill(p(HEADLIGHT));
      g.poly(wallQuad(faceE(body), 0.65, 0.85, 8, 14)).fill(p(HEADLIGHT));
      g.poly(wallQuad(faceS(body), 0.05, 0.18, 8, 13)).fill(p(TAILLIGHT));
    } else {
      g.poly(wallQuad(faceE(body), 0.15, 0.35, 8, 14)).fill(p(TAILLIGHT));
      g.poly(wallQuad(faceE(body), 0.65, 0.85, 8, 14)).fill(p(TAILLIGHT));
      g.poly(wallQuad(faceS(body), 0.82, 0.95, 8, 13)).fill(p(HEADLIGHT));
    }
  } else {
    const e = faceE(cab);
    g.poly(wallQuad(e, 0.1, 0.44, 17, 27)).fill(p(GLASS));
    g.poly(wallQuad(e, 0.52, 0.88, 17, 27)).fill(p(GLASS));
    g.poly(wallQuad(e, 0.12, 0.36, 20, 26)).fill({ color: 0xffffff, alpha: 0.2 });
    g.poly(wallQuad(e, 0.54, 0.78, 20, 26)).fill({ color: 0xffffff, alpha: 0.2 });
    g.poly(wallQuad(faceS(body), 0.08, 0.92, 4, 7)).fill(p(CHROME));
    if (fwd) {
      g.poly(wallQuad(faceS(cab), 0.12, 0.88, 17, 27)).fill(p(GLASS_FRONT));
      g.poly(wallQuad(faceS(cab), 0.18, 0.65, 20, 26)).fill({ color: 0xffffff, alpha: 0.22 });
      g.poly(wallQuad(faceS(body), 0.15, 0.35, 8, 14)).fill(p(HEADLIGHT));
      g.poly(wallQuad(faceS(body), 0.65, 0.85, 8, 14)).fill(p(HEADLIGHT));
      g.poly(wallQuad(faceE(body), 0.05, 0.18, 8, 13)).fill(p(TAILLIGHT));
    } else {
      g.poly(wallQuad(faceS(body), 0.15, 0.35, 8, 14)).fill(p(TAILLIGHT));
      g.poly(wallQuad(faceS(body), 0.65, 0.85, 8, 14)).fill(p(TAILLIGHT));
      g.poly(wallQuad(faceE(body), 0.82, 0.95, 8, 13)).fill(p(HEADLIGHT));
    }
  }

  // Livery extras
  if (livery === 'police') {
    const bar = e0 ? ext(0.25, 0.45, 0.25, 0.75) : ext(0.25, 0.75, 0.25, 0.45);
    boxE(g, bar, 4, 0x222224, p, 28);
    const [rx, ry] = topAt(bar, 0.25, 0.5, 32);
    g.circle(rx, ry, 2.5).fill(p(0xff2222));
    const [bx, by] = topAt(bar, 0.75, 0.5, 32);
    g.circle(bx, by, 2.5).fill(p(0x2266ff));
  } else if (livery === 'taxi') {
    const sign = e0 ? ext(0.25, 0.45, 0.3, 0.7) : ext(0.3, 0.7, 0.25, 0.45);
    boxE(g, sign, 4, 0xf0f4f8, p, 28);
    const [sx, sy] = topAt(sign, 0.5, 0.5, 32);
    g.ellipse(sx, sy, 3, 1.5).fill(p(0x181818));
  }

  // Weathering rust patch
  const [rx, ry] = topAt(body, 0.2, 0.3, 16);
  g.ellipse(rx, ry, 5, 2.5).fill({ color: p(RUST), alpha: 0.55 });
}

export const drawSedan: Draw = (g, d, p, angle = 0) => drawSedanBase(g, d, p, angle);
export const drawPolice: Draw = (g, d, p, angle = 0) => drawSedanBase(g, d, p, angle, 'police');
export const drawTaxi: Draw = (g, d, p, angle = 0) => drawSedanBase(g, d, p, angle, 'taxi');

export const drawVan: Draw = (g, d, p, angle = 0) => {
  const e0 = angle === 0 || angle === 2;
  const fwd = angle === 0 || angle === 1;
  const body = e0 ? ext(-0.55, 1.55, -0.1, 1.1) : ext(-0.1, 1.1, -0.55, 1.55);
  const cab = e0
    ? (fwd ? ext(0.85, 1.45, 0.0, 1.0) : ext(-0.45, 0.15, 0.0, 1.0))
    : (fwd ? ext(0.0, 1.0, 0.85, 1.45) : ext(0.0, 1.0, -0.45, 0.15));

  for (const u of [-0.3, 1.25]) for (const v of [0.0, 1.0]) wheel(g, e0 ? u : v, e0 ? v : u, 4, 6, p);

  // Tall van cargo body
  boxE(g, body, 22, d.color, p, 4);

  // Front cabin cutdown
  boxE(g, cab, 8, shade(d.color, 1.05), p, 18);

  // Windows & details
  if (e0) {
    if (fwd) {
      g.poly(wallQuad(faceE(cab), 0.1, 0.9, 18, 26)).fill(p(GLASS_FRONT));
      g.poly(wallQuad(faceS(cab), 0.2, 0.8, 18, 25)).fill(p(GLASS));
      g.poly(wallQuad(faceE(body), 0.15, 0.35, 10, 17)).fill(p(HEADLIGHT));
      g.poly(wallQuad(faceE(body), 0.65, 0.85, 10, 17)).fill(p(HEADLIGHT));
    } else {
      g.poly(wallQuad(faceS(body), 0.1, 0.9, 8, 24)).stroke({ width: 1, color: p(shade(d.color, 0.6)) });
      g.poly(wallQuad(faceE(body), 0.15, 0.35, 10, 17)).fill(p(TAILLIGHT));
      g.poly(wallQuad(faceE(body), 0.65, 0.85, 10, 17)).fill(p(TAILLIGHT));
    }
  } else {
    if (fwd) {
      g.poly(wallQuad(faceS(cab), 0.1, 0.9, 18, 26)).fill(p(GLASS_FRONT));
      g.poly(wallQuad(faceE(cab), 0.2, 0.8, 18, 25)).fill(p(GLASS));
      g.poly(wallQuad(faceS(body), 0.15, 0.35, 10, 17)).fill(p(HEADLIGHT));
      g.poly(wallQuad(faceS(body), 0.65, 0.85, 10, 17)).fill(p(HEADLIGHT));
    } else {
      g.poly(wallQuad(faceE(body), 0.1, 0.9, 8, 24)).stroke({ width: 1, color: p(shade(d.color, 0.6)) });
      g.poly(wallQuad(faceS(body), 0.15, 0.35, 10, 17)).fill(p(TAILLIGHT));
      g.poly(wallQuad(faceS(body), 0.65, 0.85, 10, 17)).fill(p(TAILLIGHT));
    }
  }
};

export const drawTruck: Draw = (g, d, p, angle = 0) => {
  const e0 = angle === 0 || angle === 2;
  const fwd = angle === 0 || angle === 1;

  for (const u of [-0.3, 1.25]) for (const v of [-0.05, 1.05]) wheel(g, e0 ? u : v, e0 ? v : u, 4, 6.2, p);

  // Cab and bed
  const cab = e0
    ? (fwd ? ext(0.45, 1.5, -0.08, 1.08) : ext(-0.5, 0.55, -0.08, 1.08))
    : (fwd ? ext(-0.08, 1.08, 0.45, 1.5) : ext(-0.08, 1.08, -0.5, 0.55));
  const bed = e0
    ? (fwd ? ext(-0.5, 0.45, -0.08, 1.08) : ext(0.55, 1.5, -0.08, 1.08))
    : (fwd ? ext(-0.08, 1.08, -0.5, 0.45) : ext(-0.08, 1.08, 0.55, 1.5));

  boxE(g, bed, 15, shade(d.color, 0.88), p, 4);
  g.poly(topQuad(bed, 0.08, 0.92, 0.08, 0.92, 19)).fill(p(0x282a2e));

  boxE(g, cab, 22, d.color, p, 4);
  if (e0) {
    if (fwd) {
      g.poly(wallQuad(faceE(cab), 0.12, 0.88, 16, 25)).fill(p(GLASS_FRONT));
      g.poly(wallQuad(faceS(cab), 0.25, 0.85, 16, 24)).fill(p(GLASS));
      g.poly(wallQuad(faceE(cab), 0.15, 0.35, 7, 14)).fill(p(HEADLIGHT));
      g.poly(wallQuad(faceE(cab), 0.65, 0.85, 7, 14)).fill(p(HEADLIGHT));
    } else {
      g.poly(wallQuad(faceS(cab), 0.15, 0.75, 16, 24)).fill(p(GLASS));
      g.poly(wallQuad(faceE(bed), 0.15, 0.35, 6, 12)).fill(p(TAILLIGHT));
      g.poly(wallQuad(faceE(bed), 0.65, 0.85, 6, 12)).fill(p(TAILLIGHT));
    }
  } else {
    if (fwd) {
      g.poly(wallQuad(faceS(cab), 0.12, 0.88, 16, 25)).fill(p(GLASS_FRONT));
      g.poly(wallQuad(faceE(cab), 0.25, 0.85, 16, 24)).fill(p(GLASS));
      g.poly(wallQuad(faceS(cab), 0.15, 0.35, 7, 14)).fill(p(HEADLIGHT));
      g.poly(wallQuad(faceS(body(cab)), 0.65, 0.85, 7, 14)).fill(p(HEADLIGHT));
    } else {
      g.poly(wallQuad(faceE(cab), 0.15, 0.75, 16, 24)).fill(p(GLASS));
      g.poly(wallQuad(faceS(bed), 0.15, 0.35, 6, 12)).fill(p(TAILLIGHT));
      g.poly(wallQuad(faceS(bed), 0.65, 0.85, 6, 12)).fill(p(TAILLIGHT));
    }
  }
};

function body(e: ReturnType<typeof ext>) { return e; }

export const drawTractor: Draw = (g, d, p) => {
  // Big rear wheels, small front wheels
  wheel(g, -0.3, 0.85, 7, 9, p);
  wheel(g, -0.3, 0.15, 7, 9, p);
  wheel(g, 1.1, 0.85, 4, 5.5, p);
  wheel(g, 1.1, 0.15, 4, 5.5, p);

  // Engine hood & frame
  const hood = ext(0.2, 1.25, 0.2, 0.8);
  boxE(g, hood, 16, d.color, p, 5);

  // Driver station & seat
  const seat = ext(-0.35, 0.2, 0.2, 0.8);
  boxE(g, seat, 22, shade(d.color, 0.75), p, 5);
  boxE(g, ext(-0.25, 0.05, 0.35, 0.65), 5, 0x1e1e20, p, 27);

  // Steering wheel & exhaust pipe
  const [sx, sy] = topAt(hood, 0.1, 0.5, 24);
  g.circle(sx, sy, 3.5).stroke({ width: 1.5, color: p(0x222224) });

  const [ex, ey] = topAt(hood, 0.7, 0.3, 21);
  g.rect(ex - 1.5, ey - 14, 3, 14).fill(p(0x323438));
  g.ellipse(ex, ey - 14, 2.5, 1.2).fill(p(0x181818));
};

/** A car gutted by fire: the sedan shape in soot black, glass gone, rust showing through. */
const drawBurnt: Draw = (g, d, p, angle = 0) => {
  const charred: Paint = (c) => p(c === GLASS || c === GLASS_FRONT ? 0x141414 : shade(c, 0.45));
  drawSedanBase(g, d, charred, angle);
  const { body } = sedanGeometry(angle);
  for (const [u, v] of [[0.25, 0.3], [0.6, 0.7], [0.8, 0.25]] as const) {
    const [x, y] = topAt(body, u, v, 14);
    g.ellipse(x, y, 5, 2.5).fill(p(RUST));
  }
};

export const VEHICLE_DRAWS: Record<string, Draw> = {
  CAR: drawSedan,
  CAR_RED: drawSedan,
  CAR_WHITE: drawSedan,
  CAR_POLICE: drawPolice,
  CAR_TAXI: drawTaxi,
  VAN: drawVan,
  TRUCK: drawTruck,
  TRACTOR: drawTractor,
  BURNT_CAR: drawBurnt,
};
