import { Container, Graphics, Sprite, type Renderer, type Texture } from 'pixi.js';
import type { FloraTex, TextureBank } from '../textures';
import { SpritePool } from '../sprite_pool';
import { leafAlpha, leafRate, stepLeaves, swayAngle, swayHash, LEAF_COLORS, MAX_LEAVES, type Leaf } from './wind';

/**
 * Wind on the tile layer's tree and bush sprites (no vertex work): each VISIBLE
 * plant is sheared about its trunk base with a per-plant phase. The shear is
 * set with a compensating pivot, so the sprite pool's cached position stays
 * valid. Autumn wind also blows leaves off broadleaf crowns.
 */
interface Swayer { s: Sprite; info: FloraTex; hash: number; baseY: number; }

export class FloraWind {
  private swayers: Swayer[] = [];
  private swayed = new Set<Sprite>();
  private version = -1;
  private leaves: Leaf[] = [];
  private pools: SpritePool[];
  private leafTex: Texture;
  private carry = 0;
  private t = 0;

  constructor(renderer: Renderer, private bank: TextureBank, private objects: Container[], fx: Container[]) {
    const g = new Graphics();
    g.ellipse(0, 0, 2.6, 1.2).fill(0xffffff);
    g.moveTo(-2.6, 0).lineTo(2.6, 0).stroke({ width: 0.4, color: 0x9a9a9a });
    this.leafTex = renderer.generateTexture({ target: g, resolution: 2 });
    g.destroy();
    this.pools = fx.map((c) => new SpritePool(c));
  }

  /** Re-collect plant sprites after each tile rebuild (sprites are pooled and reused). */
  private collect(): void {
    const next: Swayer[] = [];
    const keep = new Set<Sprite>();
    for (let z = 0; z < this.objects.length; z++) {
      for (const c of this.objects[z]!.children) {
        if (!(c instanceof Sprite) || !c.visible) continue;
        const info = this.bank.flora.get(c.texture);
        if (!info || info.fog) continue;
        // Trunk base in texture-local px: the tile centre (0, 16) relative to the frame origin.
        next.push({ s: c, info, hash: swayHash(c.x, c.y) + z, baseY: 16 - info.oy });
        keep.add(c);
      }
    }
    for (const s of this.swayed) if (!keep.has(s) && !s.destroyed) { s.skew.x = 0; s.pivot.set(0, 0); }
    this.swayers = next;
    this.swayed = keep;
  }

  update(dt: number, tileVersion: number, wind: number, phase: number): void {
    this.t += dt;
    if (tileVersion !== this.version) { this.version = tileVersion; this.collect(); }
    for (const w of this.swayers) {
      const k = swayAngle(w.hash, this.t, wind, w.info.kind);
      // Shear about the trunk base: pivot = b - M⁻¹·b keeps the base pixel in place.
      w.s.skew.x = k;
      w.s.pivot.set(Math.tan(k) * w.baseY, w.baseY * (1 - 1 / Math.cos(k)));
    }
    this.updateLeaves(dt, wind, phase);
  }

  private updateLeaves(dt: number, wind: number, phase: number): void {
    const droppers = this.swayers.filter((w) => w.info.drops && w.s.alpha > 0.9);
    const rate = leafRate(phase, wind) * Math.min(12, droppers.length) * 0.35;
    this.carry += rate * dt;
    while (this.carry >= 1 && this.leaves.length < MAX_LEAVES && droppers.length) {
      this.carry -= 1;
      const w = droppers[Math.floor(Math.random() * droppers.length)]!;
      const s = w.s;
      const top = s.y + 10;
      const base = s.y + w.baseY;
      const z = this.objects.findIndex((o) => o === s.parent);
      this.leaves.push({
        x: s.x - w.info.ox + (Math.random() - 0.5) * 70, y: top + Math.random() * (base - top) * 0.45, z: Math.max(0, z),
        vx: (Math.random() - 0.5) * 10, vy: 14 + Math.random() * 12, ground: base - 4 + Math.random() * 18,
        rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 6, age: 0, life: 7 + Math.random() * 5,
        color: multiply(LEAF_COLORS[Math.floor(Math.random() * LEAF_COLORS.length)]!, s.tint as number), landed: false,
      });
    }
    if (this.carry > 1) this.carry = 1;
    stepLeaves(this.leaves, dt, wind, this.t);
    for (const p of this.pools) p.begin();
    for (const l of this.leaves) {
      const pool = this.pools[Math.min(this.pools.length - 1, l.z)]!;
      const sp = pool.put({ texture: this.leafTex, ox: 0, oy: 0 }, l.x, l.y, l.color, leafAlpha(l), 0);
      pool.shapeLast();
      sp.anchor.set(0.5);
      sp.rotation = l.rot;
      sp.scale.set(1, l.landed ? 0.6 : 0.6 + 0.4 * Math.abs(Math.sin(l.rot)));
    }
    for (const p of this.pools) p.end();
  }

  /** Leaves change level containers with the view; dropped on a world swap. */
  clear(): void {
    this.leaves.length = 0;
    this.version = -1;
  }

  destroy(): void {
    for (const p of this.pools) p.destroy();
    this.leafTex.destroy(true);
  }
}

function multiply(c: number, light: number): number {
  const ch = (sh: number): number => Math.round((((c >> sh) & 255) * ((light >> sh) & 255)) / 255);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
