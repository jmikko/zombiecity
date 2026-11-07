import { Graphics, Rectangle, type Renderer } from 'pixi.js';
import type { TexEntry } from '../textures';
import { uv, uvPoly } from '../art/iso_draw';

/**
 * Cheap projected shadows: one baked parallelogram per (edge, sun bucket) for
 * walls, plus a soft blob texture stretched along the sun for trees, cars and
 * actors. Shadow textures are black; opacity comes from the sprite alpha.
 */
export interface Sun { dx: number; dy: number; len: number; alpha: number; }

/** Wall height expressed in ground tiles for shadow length. */
export const WALL_SHADOW_TILES = 2.2;

export function sunBucket(hour: number): number {
  return Math.round(hour * 2);
}

/** Screen-space vector (px) of a ground offset of `tiles` along the shadow direction. */
export function shadowScreen(sun: Sun, tiles: number): { x: number; y: number } {
  return { x: (sun.dx - sun.dy) * 32 * tiles, y: (sun.dx + sun.dy) * 16 * tiles };
}

export class ShadowBank {
  private walls = new Map<string, TexEntry>();
  readonly blob: TexEntry;
  /** Contact shadows grounding furniture: [low piece, tall piece, vehicle]. */
  readonly contact: TexEntry[] = [];
  bytes = 0;

  constructor(private renderer: Renderer) {
    const g = new Graphics();
    const rings = 10;
    for (let i = 0; i < rings; i++) {
      const k = (rings - i) / rings;
      const alpha = 0.10 * (1 - i / rings);
      g.ellipse(0, 0, 32 * k, 16 * k).fill({ color: 0x000000, alpha });
    }
    const frame = new Rectangle(-32, -16, 64, 32);
    this.blob = { texture: renderer.generateTexture({ target: g, frame, resolution: 1 }), ox: -32, oy: -16 };
    g.destroy();
    this.bytes += 64 * 32 * 4;
    this.contact.push(this.bakeContact(0.05, 8, 0.034), this.bakeContact(0.0, 9, 0.042));
    const v = new Graphics();
    for (let i = 0; i < 9; i++) v.ellipse(0, 18, 62 - i * 5.5, 27 - i * 2.4).fill({ color: 0x000000, alpha: 0.045 });
    const vf = new Rectangle(-64, -12, 128, 60);
    this.contact.push({ texture: renderer.generateTexture({ target: v, frame: vf, resolution: 1 }), ox: vf.x, oy: vf.y });
    v.destroy();
    this.bytes += 128 * 60 * 4;
  }

  /** Feathered footprint diamond under a piece of furniture: stacked insets darken toward the middle. */
  private bakeContact(inset: number, rings: number, alpha: number): TexEntry {
    const g = new Graphics();
    for (let i = 0; i < rings; i++) {
      const k = inset + i * 0.03;
      g.poly(uvPoly([k, k, 1 - k, k, 1 - k, 1 - k, k, 1 - k])).fill({ color: 0x000000, alpha });
    }
    const frame = new Rectangle(-34, -2, 68, 36);
    const e = { texture: this.renderer.generateTexture({ target: g, frame, resolution: 1 }), ox: frame.x, oy: frame.y };
    g.destroy();
    this.bytes += 68 * 36 * 4;
    return e;
  }

  /** Shadow cast by the wall on edge N or W of a tile, for the current sun bucket (baked lazily). */
  wall(edge: 'N' | 'W', sun: Sun, bucket: number): TexEntry {
    const key = `${edge}:${bucket}`;
    let e = this.walls.get(key);
    if (e) return e;
    const L = sun.len * WALL_SHADOW_TILES;
    const ox = sun.dx * L;
    const oy = sun.dy * L;
    const pts = edge === 'N' ? [0, 0, 1, 0, 1 + ox, oy, ox, oy] : [0, 0, 0, 1, ox, 1 + oy, ox, oy];
    const scr: number[] = [];
    for (let i = 0; i < pts.length; i += 2) scr.push(...uv(pts[i] as number, pts[i + 1] as number));
    const xs = scr.filter((_, i) => i % 2 === 0);
    const ys = scr.filter((_, i) => i % 2 === 1);
    const frame = new Rectangle(Math.floor(Math.min(...xs)) - 2, Math.floor(Math.min(...ys)) - 2, 0, 0);
    frame.width = Math.ceil(Math.max(...xs)) + 2 - frame.x;
    frame.height = Math.ceil(Math.max(...ys)) + 2 - frame.y;
    const g = new Graphics().poly(scr).fill(0x000000);
    e = { texture: this.renderer.generateTexture({ target: g, frame, resolution: 0.5 }), ox: frame.x, oy: frame.y };
    g.destroy();
    this.walls.set(key, e);
    this.bytes += Math.ceil(frame.width / 2) * Math.ceil(frame.height / 2) * 4;
    return e;
  }

  destroy(): void {
    for (const e of this.walls.values()) e.texture.destroy(true);
    this.walls.clear();
    this.blob.texture.destroy(true);
    for (const e of this.contact) e.texture.destroy(true);
  }
}
