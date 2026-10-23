/**
 * Pure particle integration for view effects (no Pixi). Particles live in
 * world tile units (x, y, z = storey) plus a height h in px above the floor.
 * Randomness is injected (the view may use Math.random; tests pass a seeded fn).
 */
export type ParticleKind = 'BLOOD' | 'GLASS' | 'SPLINTER' | 'DUST' | 'SMOKE' | 'FLASH';

export interface Particle {
  kind: ParticleKind;
  x: number; y: number; z: number; h: number;
  vx: number; vy: number; vh: number;   // tiles/s, tiles/s, px/s
  life: number; maxLife: number;
  size: number;
  spin: number; rot: number;
  landed: boolean;
}

export interface KindDef { gravity: number; drag: number; bounce: number; grow: number; life: [number, number]; }

export const KINDS: Readonly<Record<ParticleKind, KindDef>> = {
  BLOOD: { gravity: 260, drag: 1.5, bounce: 0, grow: 0, life: [0.5, 0.9] },
  GLASS: { gravity: 300, drag: 1.2, bounce: 0.3, grow: 0, life: [0.9, 1.4] },
  SPLINTER: { gravity: 280, drag: 1.4, bounce: 0.25, grow: 0, life: [0.8, 1.3] },
  DUST: { gravity: -8, drag: 2.5, bounce: 0, grow: 1.4, life: [0.6, 1.1] },
  SMOKE: { gravity: -26, drag: 1.2, bounce: 0, grow: 1.8, life: [0.7, 1.3] },
  FLASH: { gravity: 0, drag: 0, bounce: 0, grow: 0, life: [0.06, 0.06] },
};

export const MAX_PARTICLES = 600;

export interface Burst {
  kind: ParticleKind;
  x: number; y: number; z: number; h: number;
  count: number;
  /** Preferred direction (radians, world) and spread; spread >= PI = all around. */
  dir: number; spread: number;
  speed: [number, number];   // tiles/s
  up: [number, number];      // px/s
  size: [number, number];
}

export class ParticleSim {
  readonly list: Particle[] = [];
  /** Positions where blood landed since the last drain (for small floor decals). */
  readonly landings: { x: number; y: number; z: number }[] = [];

  constructor(private rand: () => number = Math.random) {}

  private r(a: number, b: number): number {
    return a + (b - a) * this.rand();
  }

  emit(b: Burst): void {
    const def = KINDS[b.kind];
    for (let i = 0; i < b.count; i++) {
      if (this.list.length >= MAX_PARTICLES) this.list.shift();
      const ang = b.dir + (this.rand() - 0.5) * Math.min(Math.PI * 2, b.spread);
      const sp = this.r(b.speed[0], b.speed[1]);
      const life = this.r(def.life[0], def.life[1]);
      this.list.push({
        kind: b.kind, x: b.x, y: b.y, z: b.z, h: b.h,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vh: this.r(b.up[0], b.up[1]),
        life, maxLife: life, size: this.r(b.size[0], b.size[1]), spin: this.r(-12, 12), rot: this.r(0, Math.PI * 2), landed: false,
      });
    }
  }

  step(dt: number): void {
    let w = 0;
    for (const p of this.list) {
      const def = KINDS[p.kind];
      p.life -= dt;
      if (p.life <= 0) continue;
      if (!p.landed) {
        const k = Math.max(0, 1 - def.drag * dt);
        p.vx *= k;
        p.vy *= k;
        p.vh -= def.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.h += p.vh * dt;
        p.rot += p.spin * dt;
        if (p.h <= 0 && def.gravity > 0) {
          p.h = 0;
          if (def.bounce > 0 && Math.abs(p.vh) > 40) {
            p.vh = -p.vh * def.bounce;
            p.vx *= 0.5;
            p.vy *= 0.5;
          } else {
            p.landed = true;
            p.vh = 0;
            if (p.kind === 'BLOOD') this.landings.push({ x: p.x, y: p.y, z: p.z });
          }
        }
      }
      if (def.grow) p.size += def.grow * p.size * dt;
      this.list[w++] = p;
    }
    this.list.length = w;
  }

  /** Remaining-life fraction 0..1, used for fading. */
  static fade(p: Particle): number {
    return Math.max(0, Math.min(1, p.life / p.maxLife));
  }
}
