import { Rectangle, type Graphics } from 'pixi.js';
import { WALL_STYLES } from '../../data/materials';
import { FLOOR_HEIGHT_PX } from '../../core/iso_math';
import { shade } from '../color';
import { edgeAt, uv, wallLine, wallQuad, type Paint } from './iso_draw';
import { drawDoor, drawWindow, facePattern, faceColor, solidRegions, type Side } from './wall_detail';
import type { StairDir } from '../view_rotation';

/** Thin walls with thickness, material faces, openings, stubs, railings, planks and stairs. */

export type WallState = 'solid' | 'window' | 'window_open' | 'window_broken' | 'door' | 'door_open' | 'door_broken';
export const WALL_STATES: WallState[] = ['solid', 'window', 'window_open', 'window_broken', 'door', 'door_open', 'door_broken'];

const H = FLOOR_HEIGHT_PX;
/** Half wall thickness in tile units; the camera-facing face sits at n = +T. */
export const T = 0.04;

export function wallFrame(edge: 'N' | 'W'): Rectangle {
  return edge === 'N' ? new Rectangle(-21, -H - 8, 57, H + 36) : new Rectangle(-36, -H - 8, 57, H + 36);
}

const dirLight = (edge: 'N' | 'W'): number => (edge === 'N' ? 0.95 : 0.8);
const kindOf = (st: WallState): 'solid' | 'window' | 'door' => (st.startsWith('window') ? 'window' : st.startsWith('door') ? 'door' : 'solid');

function cap(g: Graphics, edge: 'N' | 'W', h: number, color: number, p: Paint): void {
  const at = edgeAt(edge);
  g.poly([...at(1, 0, -T), ...at(1, 0, T), ...at(1, h, T), ...at(1, h, -T)]).fill(p(shade(color, 0.62)));
  g.poly([...at(0, h, -T), ...at(1, h, -T), ...at(1, h, T), ...at(0, h, T)]).fill(p(shade(color, 1.18)));
  wallLine(g, at, 0, h, 1, h, T).stroke({ width: 1, color: p(shade(color, 0.55)), alpha: 0.6 });
}

export function drawWall(g: Graphics, edge: 'N' | 'W', st: WallState, mat: number, side: Side, p: Paint): void {
  const style = WALL_STYLES[mat] ?? { color: 0x999999, trim: 0xbbbbbb };
  const at = edgeAt(edge);
  const kind = kindOf(st);
  facePattern(g, at, solidRegions(kind, H), mat, style.color, side, dirLight(edge), H, T, p);
  if (kind === 'window') drawWindow(g, at, st as 'window', mat, style.trim, side, T, p);
  if (kind === 'door') drawDoor(g, at, st as 'door', style.trim, side, T, p);
  wallLine(g, at, 0, 0, 1, 0, T).stroke({ width: 1, color: 0x000000, alpha: 0.35 });
  cap(g, edge, H, faceColor(mat, style.color, 'out'), p);
}

/** Cut-down wall stub for camera-facing walls of the building the viewer is in. */
export function drawLowWall(g: Graphics, edge: 'N' | 'W', kind: 'solid' | 'window' | 'door', mat: number, side: Side, p: Paint): void {
  const style = WALL_STYLES[mat] ?? { color: 0x999999, trim: 0xbbbbbb };
  const at = edgeAt(edge);
  const h = kind === 'door' ? 3 : 14;
  facePattern(g, at, [[0, 1, 0, h]], mat, style.color, side, dirLight(edge), h, T, p);
  cap(g, edge, h, faceColor(mat, style.color, 'out'), p);
  if (kind === 'window') g.poly([...at(0.2, h, -T), ...at(0.8, h, -T), ...at(0.8, h, T + 0.08), ...at(0.2, h, T + 0.08)]).fill(p(style.trim));
  if (kind === 'door') g.poly([...at(0.2, h, -T), ...at(0.8, h, -T), ...at(0.8, h, T), ...at(0.2, h, T)]).fill(p(0x6b4a2e));
}

/** Waist-high banister used around stair runs and stairwells. */
export function drawRailing(g: Graphics, edge: 'N' | 'W', color: number, trim: number, p: Paint): void {
  const at = edgeAt(edge);
  for (const t of [0.04, 0.29, 0.54, 0.79]) {
    const [x0, y0] = at(t, 0, 0);
    const [, y1] = at(t, 30, 0);
    g.rect(x0 - 1.4, y1, 2.8, y0 - y1).fill(p(t === 0.04 ? shade(color, 0.8) : color));
  }
  g.poly([...at(0, 30, -0.05), ...at(1, 30, -0.05), ...at(1, 30, 0.05), ...at(0, 30, 0.05)]).fill(p(shade(trim, 1.15)));
  g.poly(wallQuad(at, 0, 1, 26, 30, 0.05)).fill(p(trim)).stroke({ width: 1, color: p(shade(color, 0.6)), alpha: 0.8 });
}

/** n barricade planks nailed across a window/door, with grain and nail heads. */
export function drawPlanks(g: Graphics, edge: 'N' | 'W', n: number, kind: 'WINDOW' | 'DOOR' = 'WINDOW'): void {
  const at = edgeAt(edge);
  const nn = T + 0.05;
  const tones = [0x9a7444, 0x8d6a3e, 0xa47c4a, 0x7f5f38];
  const heights = kind === 'WINDOW'
    ? (n === 1 ? [53] : n === 2 ? [45, 62] : n === 3 ? [42, 53, 65] : [39, 48, 58, 68])
    : (n === 1 ? [34] : n === 2 ? [24, 46] : n === 3 ? [18, 34, 50] : [15, 28, 42, 56]);
  for (let i = 0; i < n; i++) {
    const h = heights[i] ?? (34 + i * 14);
    const tilt = i % 2 === 0 ? 6 : -6;
    const wood = tones[i % tones.length] as number;
    const shadowQuad = [...at(0.04, h + tilt - 2.5, nn - 0.02), ...at(0.96, h - tilt - 2.5, nn - 0.02), ...at(0.96, h - tilt + 5.5, nn - 0.02), ...at(0.04, h + tilt + 5.5, nn - 0.02)];
    g.poly(shadowQuad).fill({ color: 0x000000, alpha: 0.35 });
    const quad = [...at(0.04, h + tilt, nn), ...at(0.96, h - tilt, nn), ...at(0.96, h - tilt + 8, nn), ...at(0.04, h + tilt + 8, nn)];
    g.poly(quad).fill(wood);
    wallLine(g, at, 0.08, h + tilt + 3, 0.92, h - tilt + 3.5, nn).stroke({ width: 0.7, color: 0x5d4426, alpha: 0.6 });
    wallLine(g, at, 0.1, h + tilt + 5.5, 0.6, h + tilt * 0.1 + 5, nn).stroke({ width: 0.7, color: 0x5d4426, alpha: 0.45 });
    g.poly(quad).stroke({ width: 1, color: 0x4d3820 });
    for (const t of [0.09, 0.91]) {
      const [x, y] = at(t, h + (t < 0.5 ? tilt : -tilt) + 4, nn);
      g.circle(x, y, 1.4).fill(0x1a1a1a);
      g.circle(x - 0.4, y - 0.4, 0.6).fill(0xb0b0b0);
    }
  }
}

const TREAD = 0x937048;
const NOSING = 0xb48f5e;
const SHADOW = 0x3d2816;
const RISER_S = 0x765636;
const RISER_E = 0x684b2f;
const STRINGER = 0x6c4e30;
const APRON_E = 0x5e4328;
const APRON_S = 0x6e4f32;
const GROOVE = 0x3d2b1a;
const RAIL = 0x48321c;
const RAIL_HI = 0x7a5634;
const BALUSTER = 0x583e24;
const NEWEL = 0x422d18;
const RAIL_H = 26;
const STEPS = 4;

/**
 * Detailed 4-step architectural staircase tile ascending in camera direction `dir`.
 * k = 0..2 (run tile index, rising H/3 each).
 * Features individual wooden steps with risers and nosing, enclosed tongue-and-groove
 * carriage apron, diagonal stringers, balusters, handrail, and newel post at the bottom.
 */
/**
 * Stairwell opening seen from the storey above: the treads of run tile k laid flat in the
 * hole, each darker the deeper it sits below this floor, with riser shadows on the drops.
 */
export function drawStairwell(g: Graphics, dir: StairDir, k: number, p: Paint): void {
  const isNS = dir === 'N' || dir === 'S';
  const fwd = dir === 'S' || dir === 'E';
  const coord = (s: number): number => (fwd ? s / STEPS : 1 - s / STEPS);
  const pt = (a: number, lat: number): [number, number] => (isNS ? uv(lat, a) : uv(a, lat));
  for (let s = 0; s < STEPS; s++) {
    const depth = H - (k * (H / 3) + ((s + 1) * H) / (3 * STEPS));
    const lit = 1.15 - 0.95 * (depth / H);
    const aLow = coord(s);
    const aHigh = coord(s + 1);
    g.poly([...pt(aLow, 0), ...pt(aHigh, 0), ...pt(aHigh, 1), ...pt(aLow, 1)]).fill(p(shade(NOSING, lit)));
    g.moveTo(...pt(aLow, 0)).lineTo(...pt(aLow, 1)).stroke({ width: 3, color: p(shade(GROOVE, lit * 0.7)) });
    g.moveTo(...pt(aHigh, 0)).lineTo(...pt(aHigh, 1)).stroke({ width: 1, color: p(shade(0xe0c090, lit)) });
  }
}

export function drawStairBlock(g: Graphics, dir: StairDir, k: number, p: Paint): void {
  const hBase = k * (H / 3);
  const stepH = (H / 3) / STEPS;
  const stepD = 1 / STEPS;
  const isNS = dir === 'N' || dir === 'S';
  const fwd = dir === 'S' || dir === 'E';
  const coord = (s: number): number => (fwd ? s * stepD : 1 - s * stepD);
  const pt = (a: number, h: number, lat = 1): [number, number] => (isNS ? uv(lat, a, h) : uv(a, lat, h));

  const a0 = coord(0);
  const a1 = coord(STEPS);
  const apronPts: number[] = [...pt(a0, 0, 1), ...pt(a1, 0, 1), ...pt(a1, hBase + 32, 1)];
  for (let s = STEPS - 1; s >= 0; s--) {
    const aBack = coord(s + 1);
    const aFront = coord(s);
    apronPts.push(...pt(aBack, hBase + (s + 1) * stepH, 1), ...pt(aFront, hBase + (s + 1) * stepH, 1), ...pt(aFront, hBase + s * stepH, 1));
  }
  g.poly(apronPts).fill(p(isNS ? shade(APRON_E, 0.76) : shade(APRON_S, 0.88)));

  for (let s = 1; s < STEPS; s++) {
    const aG = coord(s);
    const [gx0, gy0] = pt(aG, 0, 1);
    const [gx1, gy1] = pt(aG, hBase + s * stepH, 1);
    g.moveTo(gx0, gy0).lineTo(gx1, gy1).stroke({ width: 0.8, color: p(GROOVE), alpha: 0.5 });
  }
  g.moveTo(...pt(a0, hBase, 1)).lineTo(...pt(a1, hBase + 32, 1)).stroke({ width: 2.5, color: p(STRINGER) });
  g.moveTo(...pt(a0, hBase, 0)).lineTo(...pt(a1, hBase + 32, 0)).stroke({ width: 1.5, color: p(shade(STRINGER, 0.65)) });

  const riserCol = isNS ? p(shade(RISER_S, 0.95)) : p(shade(RISER_E, 0.85));
  const treadCol = isNS ? p(shade(TREAD, 1.05)) : p(shade(TREAD, 1.02));
  const stepIndices = fwd ? [0, 1, 2, 3] : [3, 2, 1, 0];

  for (const s of stepIndices) {
    const aLow = coord(s);
    const aHigh = coord(s + 1);
    const h0 = hBase + s * stepH;
    const h1 = hBase + (s + 1) * stepH;
    if (!fwd) {
      g.poly([...pt(aLow, h0, 0), ...pt(aLow, h0, 1), ...pt(aLow, h1, 1), ...pt(aLow, h1, 0)]).fill(riserCol);
    }
    g.poly([...pt(aHigh, h1, 0), ...pt(aHigh, h1, 1), ...pt(aLow, h1, 1), ...pt(aLow, h1, 0)]).fill(treadCol);
    const noseA = fwd ? aHigh : aLow;
    const [nx0, ny0] = pt(noseA, h1, 0);
    const [nx1, ny1] = pt(noseA, h1, 1);
    g.moveTo(nx0, ny0).lineTo(nx1, ny1).stroke({ width: 1.2, color: p(NOSING) });
    if (!fwd) {
      g.moveTo(nx0, ny0 + 1).lineTo(nx1, ny1 + 1).stroke({ width: 0.8, color: p(SHADOW), alpha: 0.6 });
    } else {
      g.poly([...pt(noseA, h1, 0), ...pt(noseA, h1, 1), ...pt(noseA, h0, 1), ...pt(noseA, h0, 0)]).fill(p(shade(isNS ? RISER_S : RISER_E, 0.75)));
    }
  }

  for (let s = 0; s < STEPS; s++) {
    const aMid = (coord(s) + coord(s + 1)) / 2;
    const hT = hBase + (s + 1) * stepH;
    const hR = hBase + (s + 0.5) * stepH + RAIL_H;
    const [bx0, by0] = pt(aMid, hT, 1);
    const [bx1, by1] = pt(aMid, hR, 1);
    g.moveTo(bx0, by0).lineTo(bx1, by1).stroke({ width: 1.8, color: p(BALUSTER) });
  }
  const [rx0, ry0] = pt(a0, hBase + RAIL_H, 1);
  const [rx1, ry1] = pt(a1, hBase + 32 + RAIL_H, 1);
  g.moveTo(rx0, ry0).lineTo(rx1, ry1).stroke({ width: 2.8, color: p(RAIL) });
  g.moveTo(rx0, ry0 - 1).lineTo(rx1, ry1 - 1).stroke({ width: 1.0, color: p(RAIL_HI) });

  if (k === 0) {
    const [px, py0] = pt(a0, 0, 1);
    const [, py1] = pt(a0, RAIL_H + 4, 1);
    g.rect(px - 1.8, py1, 3.6, py0 - py1).fill(p(NEWEL));
    g.ellipse(px, py1, 2.5, 1.8).fill(p(RAIL_HI));
  }
}
