import { Rectangle, type Graphics } from 'pixi.js';
import { WALL_STYLES } from '../../data/materials';
import { FLOOR_HEIGHT_PX } from '../../core/iso_math';
import { shade } from '../color';
import { box, edgeAt, uvPoly, wallLine, wallQuad, type Paint } from './iso_draw';
import { drawDoor, drawWindow, facePattern, faceColor, solidRegions, type Side } from './wall_detail';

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
export function drawPlanks(g: Graphics, edge: 'N' | 'W', n: number): void {
  const at = edgeAt(edge);
  const nn = T + 0.05;
  const tones = [0x9a7444, 0x8d6a3e, 0xa47c4a, 0x7f5f38];
  for (let i = 0; i < n; i++) {
    const h = 24 + i * 15;
    const tilt = i % 2 === 0 ? 6 : -6;
    const wood = tones[i % tones.length] as number;
    const quad = [...at(0.04, h + tilt, nn), ...at(0.96, h - tilt, nn), ...at(0.96, h - tilt + 8, nn), ...at(0.04, h + tilt + 8, nn)];
    g.poly(quad).fill(wood);
    wallLine(g, at, 0.08, h + tilt + 3, 0.92, h - tilt + 3.5, nn).stroke({ width: 0.7, color: 0x5d4426, alpha: 0.6 });
    wallLine(g, at, 0.1, h + tilt + 5.5, 0.6, h + tilt * 0.1 + 5, nn).stroke({ width: 0.7, color: 0x5d4426, alpha: 0.45 });
    g.poly(quad).stroke({ width: 1, color: 0x4d3820 });
    for (const t of [0.1, 0.9]) {
      const [x, y] = at(t, h + (t < 0.5 ? tilt : -tilt) + 4, nn);
      g.circle(x, y, 1.3).fill(0x2a2a2a);
      g.circle(x - 0.4, y - 0.4, 0.5).fill(0x9a9a9a);
    }
  }
}

/** One step block of a stair run (k = 0..2, rising H/3 each). */
export function drawStairBlock(g: Graphics, k: number, p: Paint): void {
  const h = (k + 1) * (H / 3);
  const wood = 0x8b6a45;
  box(g, 0, h, wood, p);
  for (let i = 1; i < 4; i++) {
    const [a, b] = [uvPoly([0, i / 4], h), uvPoly([1, i / 4], h)];
    g.moveTo(a[0]!, a[1]!).lineTo(b[0]!, b[1]!).stroke({ width: 1, color: p(shade(wood, 0.7)), alpha: 0.6 });
  }
  const front = uvPoly([0, 1, 1, 1], h);
  g.moveTo(front[0]!, front[1]! + 1).lineTo(front[2]!, front[3]! + 1).stroke({ width: 1.5, color: p(shade(wood, 1.3)), alpha: 0.7 });
}
