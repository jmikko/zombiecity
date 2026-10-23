import { Graphics, Rectangle, type Renderer, type Texture } from 'pixi.js';
import { artRng } from '../art/variants';
import { FOGGED, NORMAL, type Paint } from '../art/iso_draw';
import type { ParticleKind } from './particles';
import type { DecalKind } from './fx_state';

/** Baked particle sprites (white, tinted per kind) and floor decals (normal + fog tone). */

export interface FxTex { texture: Texture; ox: number; oy: number; }

export const PARTICLE_COLORS: Record<ParticleKind, number> = {
  BLOOD: 0x8a1410, GLASS: 0xcfe6f4, SPLINTER: 0x8a6436, DUST: 0xb8b0a0, SMOKE: 0x8a8a8a, FLASH: 0xffc060,
};

export const DECAL_VARIANTS: Record<DecalKind, number> = { BLOOD_SPLAT: 3, BLOOD_POOL: 2, BLOOD_DROP: 2, GLASS: 2, DEBRIS: 2 };

function splat(g: Graphics, seed: number, rx: number, ry: number, color: number, blobs: number, p: Paint): void {
  const r = artRng(seed);
  g.ellipse(0, 0, rx * 0.6, ry * 0.6).fill({ color: p(color), alpha: 0.85 });
  for (let i = 0; i < blobs; i++) {
    const a = r() * Math.PI * 2;
    const d = 0.3 + r() * 0.8;
    const s = 0.12 + r() * 0.25;
    g.ellipse(Math.cos(a) * rx * d, Math.sin(a) * ry * d, rx * s, ry * s).fill({ color: p(color), alpha: 0.8 });
  }
}

export class FxTextures {
  private particles = new Map<string, FxTex>();
  private decals = new Map<string, FxTex>();

  constructor(private renderer: Renderer) {
    this.bakeParticle('dot', 8, (g) => { g.circle(0, 0, 3).fill(0xffffff); g.circle(0, 0, 4).fill({ color: 0xffffff, alpha: 0.4 }); });
    this.bakeParticle('shard', 8, (g) => g.poly([-3, 2, 0, -3, 3, 1]).fill(0xffffff));
    this.bakeParticle('chip', 8, (g) => g.rect(-3.5, -1, 7, 2).fill(0xffffff));
    this.bakeParticle('puff', 32, (g) => { for (let i = 0; i < 5; i++) g.circle(0, 0, 14 - i * 2.6).fill({ color: 0xffffff, alpha: 0.16 }); });
    this.bakeParticle('flash', 32, (g) => {
      g.circle(0, 0, 9).fill({ color: 0xffffff, alpha: 0.5 });
      g.poly([0, -15, 3, -3, 15, 0, 3, 3, 0, 15, -3, 3, -15, 0, -3, -3]).fill(0xffffff);
    });
    for (const [tone, p] of [['normal', NORMAL], ['fog', FOGGED]] as const) {
      for (let v = 0; v < 3; v++) this.bakeDecal(`BLOOD_SPLAT:${v}:${tone}`, 40, (g) => splat(g, 11 + v, 13, 6.5, 0x6a0c08, 9, p));
      for (let v = 0; v < 2; v++) this.bakeDecal(`BLOOD_POOL:${v}:${tone}`, 64, (g) => { splat(g, 31 + v, 22, 11, 0x4e0806, 6, p); g.ellipse(-3, -2, 9, 4).fill({ color: p(0x7a1410), alpha: 0.6 }); });
      for (let v = 0; v < 2; v++) this.bakeDecal(`BLOOD_DROP:${v}:${tone}`, 16, (g) => splat(g, 51 + v, 3.5, 1.8, 0x6a0c08, 3, p));
      for (let v = 0; v < 2; v++) {
        this.bakeDecal(`GLASS:${v}:${tone}`, 48, (g) => {
          const r = artRng(71 + v);
          for (let i = 0; i < 12; i++) {
            const x = (r() - 0.5) * 36;
            const y = (r() - 0.5) * 16;
            g.poly([x, y, x + 2 + r() * 3, y + 1, x + 1, y + 2 + r() * 2]).fill({ color: p(0xd8eef8), alpha: 0.75 });
          }
        });
        this.bakeDecal(`DEBRIS:${v}:${tone}`, 48, (g) => {
          const r = artRng(91 + v);
          for (let i = 0; i < 9; i++) {
            const x = (r() - 0.5) * 34;
            const y = (r() - 0.5) * 14;
            const a = r() * Math.PI;
            const l = 3 + r() * 6;
            g.moveTo(x, y).lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.5).stroke({ width: 1.6, color: p(i % 3 ? 0x7a5a34 : 0xa0a0a0) });
          }
        });
      }
    }
  }

  private bakeParticle(key: string, size: number, draw: (g: Graphics) => void): void {
    this.particles.set(key, this.bake(size, draw));
  }

  private bakeDecal(key: string, size: number, draw: (g: Graphics) => void): void {
    this.decals.set(key, this.bake(size, draw));
  }

  private bake(size: number, draw: (g: Graphics) => void): FxTex {
    const g = new Graphics();
    draw(g);
    const frame = new Rectangle(-size / 2, -size / 2, size, size);
    const t = this.renderer.generateTexture({ target: g, frame, resolution: 2, antialias: true });
    g.destroy();
    return { texture: t, ox: frame.x, oy: frame.y };
  }

  particle(kind: ParticleKind): FxTex {
    const key = kind === 'BLOOD' ? 'dot' : kind === 'GLASS' ? 'shard' : kind === 'SPLINTER' ? 'chip' : kind === 'FLASH' ? 'flash' : 'puff';
    return this.particles.get(key) as FxTex;
  }

  decal(kind: DecalKind, variant: number, fog: boolean): FxTex {
    return this.decals.get(`${kind}:${variant % DECAL_VARIANTS[kind]}:${fog ? 'fog' : 'normal'}`) as FxTex;
  }

  destroy(): void {
    for (const e of [...this.particles.values(), ...this.decals.values()]) e.texture.destroy(true);
  }
}
