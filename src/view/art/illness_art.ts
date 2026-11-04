import type { GraphicsContext } from 'pixi.js';
import { project, BUILDS, type Build, type Joint, type P3 } from '../anim/skeleton';
import { BANDAGE } from '../anim/injury';
import { decodeFace } from '../anim/illness';
import { artRng } from './variants';

/**
 * Illness overlays (see anim/illness.ts), drawn into cached contexts by
 * ActorMarksArt like the other marks:
 *  - `face` (fixed colours, tinted with the light): eye rings, bloodshot eyes,
 *    flushed cheeks, blue lips, sweat sheen and drops. Same eye / mouth anchors
 *    as the character's detail layer; nothing when the face is turned away.
 *  - `veins` (white = the actor's own lit skin): a torn patch at the infectious
 *    wound with dark veins branching along the limb; neck / temple veins.
 */

type Pt = [number, number, number];
type Pts = Record<Joint, Pt>;

const OUT = 0x5a5a5a;
const VEIN = 0x3c3646;
const RING = 0x3a2232;
const BLOOD_EYE = 0xb02a22;
const PUPIL = 0x1a0a08;
const FLUSH = 0xd2483a;
const LIPS_BLUE = 0x4c5c9e;
const SWEAT = 0xeaf4ff;

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Face overlay; `head` is the 3D head joint, `a` the facing angle. */
export function drawFace(c: GraphicsContext, head: P3, P: Pts, a: number, code: number): void {
  const facing = Math.cos(a) + Math.sin(a);
  if (code === 0 || facing < -0.2 || head[2] <= 20) return;
  const f = decodeFace(code);
  const side = facing <= 0.5;
  const at = (fw: number, r: number, z: number): [number, number] => {
    const p = project([head[0] + fw, r, head[2] + z], a);
    return [p[0], p[1]];
  };
  const eyes: [number, number][] = side ? [[P.head[0] + 2.5, P.head[1] + 0.2]] : [at(0.045, -0.042, 0.4), at(0.045, 0.042, 0.4)];
  const cheeks: [number, number][] = side ? [[P.head[0] + 1.6, P.head[1] + 2.0]] : [at(0.04, -0.062, -1.3), at(0.04, 0.062, -1.3)];
  const mouth: [number, number] = side ? [P.head[0] + 3.2, P.head[1] + 3.0] : at(0.05, 0, -2.8);
  for (const e of eyes) {
    if (f.rings > 0) c.ellipse(e[0], e[1] + 1.0, 1.35, 0.6).fill({ color: RING, alpha: f.rings > 1 ? 0.62 : 0.36 });
    if (f.bloodshot) {
      c.ellipse(e[0], e[1], 1.15, 0.75).fill({ color: BLOOD_EYE, alpha: 0.7 });
      c.circle(e[0] + (side ? 0.1 : 0), e[1], 0.42).fill(PUPIL);
    }
  }
  if (f.flush > 0) for (const k of cheeks) c.ellipse(k[0], k[1], 1.7, 1.05).fill({ color: FLUSH, alpha: f.flush > 1 ? 0.5 : 0.32 });
  if (f.blueLips) {
    const w = side ? 1.0 : 1.1;
    c.moveTo(mouth[0] - w, mouth[1]).lineTo(mouth[0] + w, mouth[1]).stroke({ width: 1.2, color: LIPS_BLUE, alpha: 0.9, cap: 'round' });
  }
  if (f.sweat > 0) {
    // Sheen on the brow plus a drop or two at the temple.
    const brow: [number, number] = side ? [P.head[0] + 2.2, P.head[1] - 2.0] : at(0.04, 0, 1.9);
    c.ellipse(brow[0], brow[1], side ? 1.6 : 2.4, 0.7).fill({ color: SWEAT, alpha: 0.28 });
    const drops: [number, number][] = side ? [[P.head[0] + 3.6, P.head[1] - 0.8], [P.head[0] + 1.2, P.head[1] + 2.6]]
      : [at(0.035, -0.07, 0.9), at(0.035, 0.07, -0.4)];
    for (let i = 0; i < f.sweat; i++) {
      const d = drops[i]!;
      c.ellipse(d[0], d[1], 0.42, 0.6).fill({ color: SWEAT, alpha: 0.85 });
    }
  }
}

/** Dark branching lines from `from` toward `to` (`n` veins, `len` 0..1 of the way). */
function branches(c: GraphicsContext, from: Pt, to: Pt, n: number, len: number, rnd: () => number, spread: number): void {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const d = Math.hypot(dx, dy) || 1;
  const nx = -dy / d;
  const ny = dx / d;
  for (let i = 0; i < n; i++) {
    const off = (rnd() - 0.5) * spread;
    const l = len * (0.6 + rnd() * 0.4);
    const mid: [number, number] = [from[0] + dx * l * 0.5 + nx * (off + (rnd() - 0.5) * 1.2), from[1] + dy * l * 0.5 + ny * (off + (rnd() - 0.5) * 1.2)];
    const end: [number, number] = [from[0] + dx * l + nx * off * 1.6, from[1] + dy * l + ny * off * 1.6];
    c.moveTo(from[0] + nx * off * 0.3, from[1] + ny * off * 0.3).lineTo(mid[0], mid[1]).lineTo(end[0], end[1])
      .stroke({ width: 0.7, color: VEIN, alpha: 0.85, cap: 'round', join: 'round' });
    if (rnd() < 0.5) c.moveTo(mid[0], mid[1]).lineTo(mid[0] + nx * spread * 0.5, mid[1] + ny * spread * 0.5 + 1).stroke({ width: 0.5, color: VEIN, alpha: 0.7, cap: 'round' });
  }
}

/** Skin patch torn open at the wound (white = tinted with the skin colour). */
function patch(c: GraphicsContext, p: Pt, r: number, rnd: () => number): void {
  const pts: number[] = [];
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2;
    const k = r * (0.7 + rnd() * 0.45);
    pts.push(p[0] + Math.cos(ang) * k, p[1] + Math.sin(ang) * k * 0.8);
  }
  c.poly(pts).fill(OUT);
  c.poly(pts.map((v, i) => (i % 2 ? p[1] + (v - p[1]) * 0.8 : p[0] + (v - p[0]) * 0.8))).fill(0xffffff);
}

/** Vein overlay; `code` = region mask (7 bits) + level * 128 (see anim/illness.veinCode). */
export function drawVeins(c: GraphicsContext, build: Build, P: Pts, near: 'L' | 'R', code: number, facing = 1): void {
  const mask = code & 127;
  const level = code >> 7;
  if (mask === 0 || level === 0) return;
  const b = BUILDS[build];
  const rnd = artRng(code * 13 + 5);
  const n = 1 + level;
  const len = 0.35 + level * 0.18;
  const limb = (bit: number, root: Pt, mid: Pt, tip: Pt, t: number): void => {
    if (!(mask & bit)) return;
    const w = lerp(mid, tip, t);
    patch(c, w, b.limb * 0.62, rnd);
    branches(c, w, mid, n, len * 1.4, rnd, b.limb * 0.7);
    branches(c, w, tip, Math.max(1, n - 1), len, rnd, b.limb * 0.6);
    if (level >= 3) branches(c, mid, root, 2, 0.6, rnd, b.limb * 0.6);
  };
  limb(near === 'L' ? BANDAGE.ARM_L : BANDAGE.ARM_R, P[`sh${near}`], P[`el${near}`], P[`ha${near}`], 0.5);
  limb(near === 'L' ? BANDAGE.LEG_L : BANDAGE.LEG_R, P[`hip${near}`], P[`kn${near}`], P[`ft${near}`], 0.4);
  if (mask & BANDAGE.TORSO) {
    const w = lerp(lerp(P.shL, P.shR, 0.55), lerp(P.hipL, P.hipR, 0.55), 0.35);
    patch(c, w, 3.2, rnd);
    branches(c, w, P.neck, n, len, rnd, 3);
    branches(c, w, lerp(P.hipL, P.hipR, 0.5), n - 1, len * 0.8, rnd, 3);
  }
  if (mask & BANDAGE.NECK) {
    // The neck is bare skin: veins climb from the collar toward the jaw.
    const base: Pt = [P.neck[0], P.neck[1] + 1.5, P.neck[2]];
    const jaw: Pt = [P.head[0], P.head[1] + b.head * 0.7, P.head[2]];
    branches(c, base, jaw, n, 0.5 + level * 0.15, rnd, 3.2);
  }
  if ((mask & BANDAGE.HEAD || level >= 3) && facing >= -0.2) {
    // Side views face +x (the eye sits there): the temple is just behind the eye; front views use the left temple.
    const sx = facing <= 0.5 ? 0.2 : -0.5;
    const temple: Pt = [P.head[0] + b.head * sx, P.head[1] + b.head * 0.15, P.head[2]];
    branches(c, temple, [P.head[0] + b.head * (sx + 0.25), P.head[1] - b.head * 0.55, 0], level >= 3 ? 2 : 1, 0.6, rnd, 2.2);
  }
}
