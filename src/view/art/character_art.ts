import { GraphicsContext } from 'pixi.js';
import type { PoseId } from '../anim/pose';
import { project, skeleton, BUILDS, type Build, type Joint, type Skeleton } from '../anim/skeleton';
import { drawWeapon, weaponInFront, type WeaponArt } from './weapon_art';
import { artRng } from './variants';

/**
 * Procedural humanoids as cached GraphicsContexts, one per (build, pose,
 * frame, direction, layer). Geometry is drawn in white/greys so each layer
 * (pants, shirt, skin, hair) takes its colour from the sprite tint; `detail`
 * holds fixed-colour bits (eyes, shoes, blood). Contexts are shared by every
 * actor showing the same frame, so nothing is tessellated per frame.
 */
export type Layer = 'pants' | 'shirt' | 'skin' | 'hair' | 'detail';
export const LAYERS: Layer[] = ['pants', 'shirt', 'skin', 'hair', 'detail'];

const OUT = 0x3a3a3a;
const FAR = 0x8e8e8e;
type Pt = [number, number, number];

/** Scale a grey (tint mask) value; layers are tinted, so greys darken the actor's own colour. */
const grey = (c: number, k: number): number => {
  const v = Math.max(0, Math.min(255, Math.round((c & 0xff) * k)));
  return (v << 16) | (v << 8) | v;
};

function path(c: GraphicsContext, pts: Pt[]): void {
  c.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i]![0], pts[i]![1]);
}

/**
 * Outlined limb shaded as a cylinder: darker flanks, lit centre line. Shading is
 * symmetric because three of the eight facings are mirrored copies.
 */
function limb(c: GraphicsContext, pts: Pt[], w: number, color: number): void {
  path(c, pts);
  c.stroke({ width: w + 2, color: OUT, cap: 'round', join: 'round' });
  path(c, pts);
  c.stroke({ width: w, color: grey(color, 0.84), cap: 'round', join: 'round' });
  path(c, pts);
  c.stroke({ width: w * 0.45, color, cap: 'round', join: 'round' });
}

function quad(c: GraphicsContext, pts: Pt[], color: number): void {
  c.poly(pts.flatMap((p) => [p[0], p[1]])).fill(color).stroke({ width: 1.2, color: OUT, join: 'round' });
}

/** Torso panel (shoulders → hips) with rounded-off flanks and a shadowed lower band. */
function torso(c: GraphicsContext, pts: [Pt, Pt, Pt, Pt]): void {
  const flat = pts.flatMap((p) => [p[0], p[1]]);
  c.poly(flat).fill(0xffffff);
  const mix = (a: Pt, b: Pt, t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const [tl, tr, br, bl] = pts;
  for (const [a, b, d, e] of [[tl, tr, bl, br], [tr, tl, br, bl]] as const) {
    c.poly([a[0], a[1], ...mix(a, b, 0.2), ...mix(d, e, 0.2), d[0], d[1]]).fill(0xdcdcdc);
  }
  c.poly([...mix(tl, bl, 0.68), ...mix(tr, br, 0.68), br[0], br[1], bl[0], bl[1]]).fill({ color: 0x000000, alpha: 0.14 });
  c.poly(flat).stroke({ width: 1.2, color: OUT, join: 'round' });
}

/** `missing`: 1 = the left arm is torn off at the elbow (zombies; see anim/looks). */
export interface Look { build: Build; zombie: boolean; hair: number; stains: number; missing?: number; }

export class CharacterArt {
  private cache = new Map<string, GraphicsContext>();
  private fronts = new Map<string, boolean>();
  readonly shadow = new GraphicsContext();

  constructor() {
    for (let i = 0; i < 6; i++) {
      const k = (6 - i) / 6;
      this.shadow.ellipse(0, 0, 14 * k, 7 * k).fill({ color: 0x000000, alpha: 0.08 });
    }
  }

  get size(): number {
    return this.cache.size;
  }

  private key(look: Look, pose: PoseId, frame: number, dir: number): string {
    return `${look.build}|${pose}|${frame}|${dir}`;
  }

  /** Context for one layer; `variant` selects hair style / stain pattern. */
  layer(look: Look, pose: PoseId, frame: number, dir: number, layer: Layer): GraphicsContext {
    const arm = look.missing === 1 ? 1 : 0;
    const v = layer === 'hair' ? look.hair : layer === 'detail' ? look.stains + (look.zombie ? 10 : 0)
      : layer === 'shirt' && look.zombie ? look.stains + arm * 3 : layer === 'skin' ? arm : 0;
    const key = `${this.key(look, pose, frame, dir)}|${layer}|${v}`;
    let c = this.cache.get(key);
    if (!c) {
      c = new GraphicsContext();
      const a = (dir * Math.PI) / 4;
      const s = skeleton(look.build, pose, frame);
      const P = {} as Record<Joint, Pt>;
      for (const j of Object.keys(s) as Joint[]) P[j] = project(s[j], a);
      this.drawLayer(c, look, s, P, layer, a);
      this.cache.set(key, c);
    }
    return c;
  }

  weapon(look: Look, pose: PoseId, frame: number, dir: number, kind: WeaponArt): GraphicsContext {
    const key = `${this.key(look, pose, frame, dir)}|w|${kind}`;
    let c = this.cache.get(key);
    if (!c) {
      c = new GraphicsContext();
      drawWeapon(c, skeleton(look.build, pose, frame), pose, kind, (dir * Math.PI) / 4);
      this.cache.set(key, c);
    }
    return c;
  }

  weaponFront(look: Look, pose: PoseId, frame: number, dir: number): boolean {
    const key = this.key(look, pose, frame, dir);
    let f = this.fronts.get(key);
    if (f === undefined) {
      f = weaponInFront(skeleton(look.build, pose, frame), (dir * Math.PI) / 4);
      this.fronts.set(key, f);
    }
    return f;
  }

  private drawLayer(c: GraphicsContext, look: Look, s: Skeleton, P: Record<Joint, Pt>, layer: Layer, a: number): void {
    const b = BUILDS[look.build];
    const chest = (P.shL[2] + P.shR[2]) / 2;
    const sides = (['L', 'R'] as const).slice().sort((x, y) => P[`ha${x}`][2] + P[`ft${x}`][2] - (P[`ha${y}`][2] + P[`ft${y}`][2]));
    const near = (side: 'L' | 'R'): boolean => side === sides[1];
    switch (layer) {
      case 'pants': {
        const leg = (sd: 'L' | 'R'): void => limb(c, [P[`hip${sd}`], P[`kn${sd}`], P[`ft${sd}`]], b.limb + 1, near(sd) ? 0xffffff : FAR);
        leg(sides[0]!);
        quad(c, [P.hipL, P.hipR, [P.hipR[0], P.hipR[1] + 3, 0], [P.hipL[0], P.hipL[1] + 3, 0]], 0xf0f0f0);
        leg(sides[1]!);
        break;
      }
      case 'shirt': {
        const arm = (sd: 'L' | 'R'): void => {
          const stump: Pt = [P.shL[0] + (P.elL[0] - P.shL[0]) * 0.55, P.shL[1] + (P.elL[1] - P.shL[1]) * 0.55, P.shL[2]];
          const pts = look.missing === 1 && sd === 'L' ? [P.shL, stump] : look.zombie ? [P[`sh${sd}`], P[`el${sd}`]] : [P[`sh${sd}`], P[`el${sd}`], P[`ha${sd}`]];
          limb(c, pts, b.limb, near(sd) ? 0xffffff : FAR);
        };
        arm(sides[0]!);
        const hipUp = (p: Pt): Pt => [p[0], p[1] - 3, p[2]];
        torso(c, [P.shL, P.shR, hipUp(P.hipR), hipUp(P.hipL)]);
        if (look.zombie) {
          const r = artRng(look.stains * 7 + 3);
          const hl = hipUp(P.hipL);
          const hr = hipUp(P.hipR);
          const pts: number[] = [];
          for (let i = 0; i <= 4; i++) {
            const t = i / 4;
            pts.push(hl[0] + (hr[0] - hl[0]) * t, hl[1] + (hr[1] - hl[1]) * t + (i % 2 ? 3 + r() * 3 : 0));
          }
          c.poly([...pts, hr[0], hr[1], hl[0], hl[1]]).fill(0xffffff);
        }
        arm(sides[1]!);
        break;
      }
      case 'skin': {
        const handHidden = (sd: 'L' | 'R'): boolean => P[`ha${sd}`][2] < chest - 0.02 && Math.abs(P[`ha${sd}`][0] - (P.shL[0] + P.shR[0]) / 2) < 7;
        const hand = (sd: 'L' | 'R'): void => {
          if (look.missing === 1 && sd === 'L') return;
          if (look.zombie) limb(c, [P[`el${sd}`], P[`ha${sd}`]], b.limb - 0.6, near(sd) ? 0xffffff : FAR);
          else if (!handHidden(sd)) c.circle(P[`ha${sd}`][0], P[`ha${sd}`][1], b.limb * 0.55).fill(near(sd) ? 0xffffff : FAR).stroke({ width: 1, color: OUT });
        };
        hand(sides[0]!);
        limb(c, [P.neck, [P.neck[0], P.neck[1] - 2, 0]], 3.5, 0xe8e8e8);
        // Shaded underside: a darker disc with the lit part of the head on top of it.
        c.circle(P.head[0], P.head[1], b.head).fill(0xcfcfcf).stroke({ width: 1.3, color: OUT });
        c.circle(P.head[0], P.head[1] - b.head * 0.14, b.head * 0.84).fill(0xffffff);
        c.ellipse(P.head[0], P.head[1] + b.head * 0.55, b.head * 0.65, b.head * 0.35).fill(0xdedede);
        if (look.zombie) {
          c.ellipse(P.head[0], P.head[1] - 0.5, b.head * 0.65, b.head * 0.45).fill(0xcccccc);
        }
        hand(sides[1]!);
        break;
      }
      case 'hair': {
        if (look.hair === 2) break; // bald
        const facing = Math.cos(a) + Math.sin(a);
        if (look.zombie && look.hair !== 3) {
          const rr = artRng(look.hair + 5);
          for (let i = 0; i < 4; i++) c.circle(P.head[0] + (rr() - 0.5) * 6, P.head[1] - 2 + (rr() - 0.5) * 3, 1.8).fill(0xffffff);
          break;
        }
        if (facing < -0.2) {
          const back = project([s.head[0] - 0.035, 0, s.head[2] + 1.5], a);
          const r = b.head * (look.hair === 1 ? 1.05 : 0.98);
          c.circle(back[0], back[1], r).fill(0xffffff);
          if (look.hair === 1) c.ellipse(back[0], back[1] + 5, r * 0.85, 6).fill(0xffffff);
          if (look.hair === 3) c.ellipse(back[0], back[1] - 1.5, r * 1.1, r * 0.55).fill(0xffffff);
        } else if (facing <= 0.5) {
          if (look.hair === 0 || look.hair === 1) {
            c.ellipse(P.head[0] - 1.8, P.head[1] - 2.2, 4.4, 3.6).fill(0xffffff);
            c.ellipse(P.head[0] - 3.2, P.head[1] + 1.2, 2.2, 2.8).fill(0xffffff);
            c.rect(P.head[0] - 0.6, P.head[1] - 1.0, 1.4, 2.4).fill(0xffffff);
            if (look.hair === 1) c.ellipse(P.head[0] - 2.8, P.head[1] + 4.5, 2.2, 5.5).fill(0xffffff);
          } else if (look.hair === 3) {
            c.ellipse(P.head[0] - 1.5, P.head[1] - 2.5, 4.6, 3.2).fill(0xffffff);
            c.poly([
              P.head[0] + 0.8, P.head[1] - 2.2,
              P.head[0] + 6.6, P.head[1] - 1.0,
              P.head[0] + 6.2, P.head[1] - 0.2,
              P.head[0] + 1.0, P.head[1] - 1.2,
            ]).fill(0xffffff);
            c.ellipse(P.head[0] - 4.8, P.head[1] + 0.4, 1.5, 0.9).fill(0x2a2a2a);
          }
        } else {
          const top = project([s.head[0] - 0.02, 0, s.head[2] + 2.8], a);
          if (look.hair === 0) {
            c.ellipse(top[0], top[1], b.head * 1.02, 2.8).fill(0xffffff);
            c.ellipse(P.head[0] - b.head * 0.8, P.head[1] - 0.5, 1.4, 2.5).fill(0xffffff);
            c.ellipse(P.head[0] + b.head * 0.8, P.head[1] - 0.5, 1.4, 2.5).fill(0xffffff);
          } else if (look.hair === 1) {
            c.ellipse(top[0], top[1], b.head * 1.04, 3.0).fill(0xffffff);
            c.ellipse(P.head[0] - b.head * 0.85, P.head[1] + 3, 1.8, 5.0).fill(0xffffff);
            c.ellipse(P.head[0] + b.head * 0.85, P.head[1] + 3, 1.8, 5.0).fill(0xffffff);
          } else if (look.hair === 3) {
            c.ellipse(top[0], top[1], b.head * 1.05, 3.0).fill(0xffffff);
            const brim = project([s.head[0] + 0.07, 0, s.head[2] + 1.2], a);
            c.ellipse(brim[0], brim[1], 4.2, 1.5).fill(0xffffff);
          }
        }
        break;
      }
      case 'detail': {
        for (const sd of sides) {
          c.ellipse(P[`ft${sd}`][0], P[`ft${sd}`][1] + 0.6, 3.4, 1.3).fill(0x11100e);
          c.ellipse(P[`ft${sd}`][0], P[`ft${sd}`][1] - 0.4, 3.0, 1.4).fill(near(sd) ? 0x3a3632 : 0x22201c);
        }
        const facing = Math.cos(a) + Math.sin(a);
        if (facing >= -0.2 && s.head[2] > 20) {
          if (facing <= 0.5) {
            if (look.zombie) {
              c.ellipse(P.head[0] + 2.5, P.head[1] + 0.2, 1.2, 0.8).fill(0x280c0a);
              c.circle(P.head[0] + 2.6, P.head[1] + 0.2, 0.5).fill(0xd0caa4);
              c.ellipse(P.head[0] + 3.2, P.head[1] + 3.0, 1.6, 1.0).fill(0x2a0808);
            } else {
              c.ellipse(P.head[0] + 2.5, P.head[1] + 0.2, 1.0, 0.65).fill(0x281c16);
              c.circle(P.head[0] + 2.6, P.head[1] + 0.2, 0.55).fill(0x11100e);
              c.moveTo(P.head[0] + 3.4, P.head[1] - 1.3).lineTo(P.head[0] + 1.4, P.head[1] - 1.7).stroke({ width: 0.9, color: 0x241a12, cap: 'round' });
              c.moveTo(P.head[0] + 3.4, P.head[1] + 0.4).lineTo(P.head[0] + 4.6, P.head[1] + 1.3).stroke({ width: 0.8, color: 0x36281e, cap: 'round' });
              c.moveTo(P.head[0] + 2.2, P.head[1] + 3.0).lineTo(P.head[0] + 4.2, P.head[1] + 3.0).stroke({ width: 0.8, color: 0x301e16, cap: 'round' });
              c.moveTo(P.head[0] - 0.2, P.head[1] + 2.4).lineTo(P.head[0] + 2.6, P.head[1] + 4.8).stroke({ width: 0.8, color: 0x2a1c14, alpha: 0.35, cap: 'round' });
            }
          } else {
            for (const r of [-0.042, 0.042]) {
              const e = project([s.head[0] + 0.045, r, s.head[2] + 0.4], a);
              if (look.zombie) {
                c.ellipse(e[0], e[1], 1.3, 0.85).fill(0x280c0a);
                c.circle(e[0], e[1], 0.55).fill(0xd0caa4);
                c.circle(e[0], e[1], 0.25).fill(0x1a0808);
              } else {
                c.ellipse(e[0], e[1], 1.1, 0.7).fill(0x281c16);
                c.circle(e[0], e[1], 0.6).fill(0x11100e);
                const bIn = project([s.head[0] + 0.05, r * 0.4, s.head[2] + 1.5], a);
                const bOut = project([s.head[0] + 0.035, r * 1.25, s.head[2] + 1.8], a);
                c.moveTo(bIn[0], bIn[1]).lineTo(bOut[0], bOut[1]).stroke({ width: 0.9, color: 0x241a12, cap: 'round' });
              }
            }
            if (look.build === 'SCREAMER' || look.zombie) {
              const m = project([s.head[0] + 0.05, 0, s.head[2] - 3], a);
              c.ellipse(m[0], m[1], look.build === 'SCREAMER' ? 2.2 : 1.4, look.build === 'SCREAMER' ? 3 : 0.9).fill(0x2a0808);
            } else {
              const nTop = project([s.head[0] + 0.05, 0, s.head[2] + 0.8], a);
              const nTip = project([s.head[0] + 0.07, 0, s.head[2] - 1.2], a);
              c.moveTo(nTop[0], nTop[1]).lineTo(nTip[0], nTip[1]).stroke({ width: 0.9, color: 0x36281e, cap: 'round' });
              const m = project([s.head[0] + 0.05, 0, s.head[2] - 2.8], a);
              c.moveTo(m[0] - 0.9, m[1]).lineTo(m[0] + 0.9, m[1]).stroke({ width: 0.8, color: 0x301e16, cap: 'round' });
            }
          }
        }
        if (look.zombie) {
          const r = artRng(look.stains * 31 + 1);
          for (let i = 0; i < 2; i++) {
            const t = 0.2 + r() * 0.6;
            const x = P.shL[0] + (P.shR[0] - P.shL[0]) * t;
            const y = P.shL[1] + (P.hipL[1] - P.shL[1]) * (0.2 + r() * 0.6);
            c.ellipse(x, y, 1.5 + r() * 2, 1.2 + r() * 1.5).fill({ color: 0x4a0c08, alpha: 0.7 });
          }
        } else {
          c.moveTo(P.hipL[0], P.hipL[1] - 3).lineTo(P.hipR[0], P.hipR[1] - 3).stroke({ width: 1.5, color: 0x241a12 });
          const bx = (P.hipL[0] + P.hipR[0]) / 2;
          const by = (P.hipL[1] + P.hipR[1]) / 2 - 3;
          c.rect(bx - 1.2, by - 0.9, 2.4, 1.8).fill(0xd0c090);
        }
        break;
      }
    }
  }

  destroy(): void {
    for (const c of this.cache.values()) c.destroy();
    this.cache.clear();
    this.shadow.destroy();
  }
}
