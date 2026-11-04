import { GraphicsContext } from 'pixi.js';
import type { PoseId } from '../anim/pose';
import { project, skeleton, BUILDS, type Build, type Joint } from '../anim/skeleton';
import { BANDAGE } from '../anim/injury';
import { artRng } from './variants';
import { drawFace, drawVeins } from './illness_art';

/**
 * Overlays drawn on top of a character's cached layers, cached the same way
 * (one GraphicsContext per build/pose/frame/direction/variant, shared by every
 * actor): `rips` (torn clothing, white = tinted with the actor's skin), `gore`
 * (blood by damage level, torn-off arm stump, missing jaw), `band` (bandages) and the
 * illness overlays `veins` / `face` (art/illness_art.ts).
 * Far-side limbs are skipped: they sit behind the torso.
 */
export type MarkKind = 'rips' | 'gore' | 'band' | 'veins' | 'face';

type Pt = [number, number, number];
type Pts = Record<Joint, Pt>;

const BLOOD = 0x6a0e0a;
const BLOOD_DARK = 0x3c0606;
const BONE = 0xd8d0b4;
const GAUZE = 0xf0ece2;
const GAUZE_SHADE = 0xbab4a6;
const OUT = 0x3a3a3a;

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Point on the torso panel: u across the shoulders (0 = left), v down to the hips. */
const onTorso = (P: Pts, u: number, v: number): Pt => lerp(lerp(P.shL, P.shR, u), lerp(P.hipL, P.hipR, u), v * 0.88);

function jagged(c: GraphicsContext, x: number, y: number, r: number, rnd: () => number, color: number, alpha = 1): void {
  const pts: number[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const k = r * (0.55 + rnd() * 0.6);
    pts.push(x + Math.cos(a) * k, y + Math.sin(a) * k * 0.75);
  }
  c.poly(pts).fill({ color, alpha });
}

/** Short thick wrap along a limb segment around `t`. */
function wrap(c: GraphicsContext, a: Pt, b: Pt, t: number, w: number): void {
  const p = lerp(a, b, t - 0.18);
  const q = lerp(a, b, t + 0.18);
  c.moveTo(p[0], p[1]).lineTo(q[0], q[1]).stroke({ width: w + 2, color: OUT, cap: 'butt' });
  c.moveTo(p[0], p[1]).lineTo(q[0], q[1]).stroke({ width: w, color: GAUZE, cap: 'butt' });
  const m = lerp(a, b, t);
  c.moveTo(m[0] - w * 0.45, m[1] - 0.6).lineTo(m[0] + w * 0.45, m[1] + 0.6).stroke({ width: 0.8, color: GAUZE_SHADE });
}

export class ActorMarksArt {
  private cache = new Map<string, GraphicsContext>();

  get size(): number {
    return this.cache.size;
  }

  /** Overlay context; `variant` is the tear pattern, gore code or bandage mask (0 = empty). */
  get(kind: MarkKind, build: Build, pose: PoseId, frame: number, dir: number, variant: number): GraphicsContext {
    const key = `${kind}|${build}|${pose}|${frame}|${dir}|${variant}`;
    let c = this.cache.get(key);
    if (!c) {
      c = new GraphicsContext();
      if (variant !== 0) {
        const a = (dir * Math.PI) / 4;
        const s = skeleton(build, pose, frame);
        const P = {} as Pts;
        for (const j of Object.keys(s) as Joint[]) P[j] = project(s[j], a);
        const sides = (['L', 'R'] as const).slice().sort((x, y) => P[`ha${x}`][2] + P[`ft${x}`][2] - (P[`ha${y}`][2] + P[`ft${y}`][2]));
        const near = sides[1]!;
        const facing = Math.cos(a) + Math.sin(a);
        if (kind === 'rips') this.rips(c, P, near, variant);
        else if (kind === 'gore') this.gore(c, build, P, s.head, a, near, facing, variant);
        else if (kind === 'veins') drawVeins(c, build, P, near, variant, facing);
        else if (kind === 'face') drawFace(c, s.head, P, a, variant);
        else this.bandages(c, build, P, near, variant);
      }
      this.cache.set(key, c);
    }
    return c;
  }

  /** Holes torn through shirt and trousers showing skin (tinted with the skin colour). */
  private rips(c: GraphicsContext, P: Pts, near: 'L' | 'R', tear: number): void {
    const r = artRng(tear * 41 + 7);
    const holes = tear + 1;
    for (let i = 0; i < holes; i++) {
      const p = onTorso(P, 0.2 + r() * 0.6, 0.15 + r() * 0.7);
      jagged(c, p[0], p[1], 2.4 + r() * 1.4, r, 0x5a5a5a);
      jagged(c, p[0], p[1], 1.7 + r() * 1.0, r, 0xffffff);
    }
    if (tear >= 2) {
      const p = lerp(P[`hip${near}`], P[`kn${near}`], 0.4 + r() * 0.4);
      jagged(c, p[0], p[1], 2.2, r, 0x5a5a5a);
      jagged(c, p[0], p[1], 1.6, r, 0xffffff);
    }
  }

  /** gore code = damage level (0..3) + stain variant * 4 + missing * 16. */
  private gore(c: GraphicsContext, build: Build, P: Pts, head: Pt, a: number, near: 'L' | 'R', facing: number, code: number): void {
    const level = code & 3;
    const stains = (code >> 2) & 3;
    const missing = code >> 4;
    const b = BUILDS[build];
    const r = artRng(stains * 97 + 13);
    const splats = [0, 2, 5, 9][level]!;
    for (let i = 0; i < splats; i++) {
      // Same random sequence per variant: higher damage levels add to the lower ones.
      const onLimb = r() < 0.35;
      const p = onLimb ? lerp(P[`hip${near}`], P[`ft${near}`], 0.2 + r() * 0.6) : onTorso(P, 0.15 + r() * 0.7, r());
      const size = 1.3 + r() * (1.2 + level * 0.5);
      jagged(c, p[0], p[1], size, r, i % 3 === 0 ? BLOOD_DARK : BLOOD, 0.85);
      if (level >= 2 && r() < 0.6) {
        const len = 3 + r() * 5;
        c.moveTo(p[0], p[1]).lineTo(p[0] + (r() - 0.5), p[1] + len).stroke({ width: 0.9 + r() * 0.6, color: BLOOD, alpha: 0.8, cap: 'round' });
      }
    }
    if (level === 3) {
      jagged(c, P.head[0] + (r() - 0.5) * 3, P.head[1] - b.head * 0.3, b.head * 0.45, r, BLOOD_DARK, 0.75);
      jagged(c, P.neck[0], P.neck[1] + 1, 2.2, r, BLOOD, 0.8);
    }
    if (missing === 1) {
      const end = lerp(P.shL, P.elL, 0.55);
      const visible = near === 'L' || end[2] >= (P.shL[2] + P.shR[2]) / 2 - 0.02;
      if (visible) {
        jagged(c, end[0], end[1], b.limb * 0.62, r, BLOOD_DARK);
        c.circle(end[0], end[1], b.limb * 0.22).fill(BONE);
        c.moveTo(end[0], end[1]).lineTo(end[0], end[1] + 4 + r() * 3).stroke({ width: 1, color: BLOOD, alpha: 0.85, cap: 'round' });
      }
    }
    if (missing === 2 && facing >= -0.2 && head[2] > 20) {
      // Lower jaw gone: a raw wound with the upper teeth showing, blood down the chest.
      const m = project([head[0] + 0.05, 0, head[2] - 3.2], a);
      const side = facing <= 0.5 ? 2.6 : 0;
      c.ellipse(m[0] + side, m[1] + 0.8, 2.8, 2.4).fill(BLOOD_DARK);
      for (let i = -1; i <= 1; i++) c.rect(m[0] + side + i * 1.2 - 0.45, m[1] - 0.9, 0.9, 1.2).fill(BONE);
      c.moveTo(m[0] + side, m[1] + 2.6).lineTo(P.neck[0] + side * 0.3, P.neck[1] + 6).stroke({ width: 2.2, color: BLOOD, alpha: 0.8, cap: 'round' });
    }
  }

  private bandages(c: GraphicsContext, build: Build, P: Pts, near: 'L' | 'R', mask: number): void {
    const b = BUILDS[build];
    if (mask & BANDAGE.TORSO) {
      for (const v of [0.35, 0.62]) {
        const p = onTorso(P, 0.02, v - 0.08);
        const q = onTorso(P, 0.98, v + 0.08);
        c.moveTo(p[0], p[1]).lineTo(q[0], q[1]).stroke({ width: 3.6, color: OUT });
        c.moveTo(p[0], p[1]).lineTo(q[0], q[1]).stroke({ width: 2.4, color: GAUZE });
      }
    }
    if (mask & BANDAGE.NECK) wrap(c, P.neck, [P.neck[0], P.neck[1] - 2, 0], 0.5, 4.2);
    if (mask & BANDAGE.HEAD) {
      // Front half of a band round the brow (the back half is hidden by the head).
      const arc = (): void => {
        for (let i = 0; i <= 10; i++) {
          const t = (i / 10) * Math.PI;
          const x = P.head[0] + Math.cos(t) * b.head * 0.96;
          const y = P.head[1] - b.head * 0.38 + Math.sin(t) * b.head * 0.3;
          if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
      };
      arc();
      c.stroke({ width: 3.2, color: OUT, cap: 'round' });
      arc();
      c.stroke({ width: 2, color: GAUZE, cap: 'round' });
    }
    const arm = near === 'L' ? BANDAGE.ARM_L : BANDAGE.ARM_R;
    const leg = near === 'L' ? BANDAGE.LEG_L : BANDAGE.LEG_R;
    if (mask & arm) wrap(c, P[`el${near}`], P[`ha${near}`], 0.5, b.limb + 1);
    if (mask & leg) wrap(c, P[`kn${near}`], P[`ft${near}`], 0.45, b.limb + 1.8);
  }

  destroy(): void {
    for (const c of this.cache.values()) c.destroy();
    this.cache.clear();
  }
}
