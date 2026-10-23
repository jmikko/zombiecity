import { Sprite, type Container, type Texture } from 'pixi.js';
import type { TexEntry } from './textures';

/**
 * Reusable sprites inside one container: begin() → put()* → end() hides the
 * rest. Mirrors each sprite's last texture/tint/alpha in plain arrays so
 * unchanged values skip Pixi's setters (the tint setter parses a Color).
 */
export class SpritePool {
  private sprites: Sprite[] = [];
  private tex: (Texture | null)[] = [];
  private tints: number[] = [];
  private alphas: number[] = [];
  private xs: number[] = [];
  private ys: number[] = [];
  private shaped: boolean[] = [];
  private used = 0;

  constructor(readonly container: Container) {}

  get size(): number {
    return this.used;
  }

  begin(): void {
    this.used = 0;
  }

  put(e: TexEntry, sx: number, sy: number, tint: number, alpha: number, zIndex: number): Sprite {
    const i = this.used++;
    let s = this.sprites[i];
    if (!s) {
      s = new Sprite(e.texture);
      s.roundPixels = true;
      this.sprites.push(s);
      this.tex.push(e.texture);
      this.tints.push(0xffffff);
      this.alphas.push(1);
      this.xs.push(NaN);
      this.ys.push(NaN);
      this.shaped.push(false);
      this.container.addChild(s);
    }
    if (this.tex[i] !== e.texture) { s.texture = e.texture; this.tex[i] = e.texture; }
    if (this.shaped[i]) {
      this.xs[i] = NaN;
      s.rotation = 0;
      s.anchor.set(0);
      s.scale.set(1);
      this.shaped[i] = false;
    }
    const x = sx + e.ox;
    const y = sy + e.oy;
    if (this.xs[i] !== x || this.ys[i] !== y) { s.position.set(x, y); this.xs[i] = x; this.ys[i] = y; }
    if (this.tints[i] !== tint) { s.tint = tint; this.tints[i] = tint; }
    if (this.alphas[i] !== alpha) { s.alpha = alpha; this.alphas[i] = alpha; }
    s.zIndex = zIndex;
    if (!s.visible) s.visible = true;
    return s;
  }

  /** Mark the last put() sprite as rotated/scaled so the next reuse resets it. */
  shapeLast(): void {
    this.shaped[this.used - 1] = true;
  }

  end(): void {
    for (let i = this.used; i < this.sprites.length; i++) {
      const s = this.sprites[i] as Sprite;
      if (s.visible) s.visible = false;
    }
  }

  destroy(): void {
    for (const s of this.sprites) s.destroy();
    this.sprites = [];
  }
}
