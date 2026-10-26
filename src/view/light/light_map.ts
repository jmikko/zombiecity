import { BlurFilter, Container, Graphics, RenderTexture, Sprite, type Renderer, type Texture } from 'pixi.js';

/**
 * Low-resolution light map for one storey's ground plane. Each lit floor tile
 * contributes a tinted diamond; the map is rendered at 1/SCALE resolution and
 * stretched back with bilinear filtering, which feathers the edges between
 * VISIBLE and FOG tiles and along the vision/flashlight cone. The display
 * sprite multiplies over the storey's floors, under its walls and actors.
 * Re-rendered only when the tile layer rebuilds (never per frame).
 */
export const LIGHT_SCALE = 8;

export class LightMap {
  readonly sprite = new Sprite();
  private root = new Container();
  private inner = new Container();
  private pool: Sprite[] = [];
  private used = 0;
  private rt: RenderTexture | null = null;

  constructor(private renderer: Renderer, private diamond: Texture) {
    this.sprite.blendMode = 'multiply';
    this.sprite.visible = false;
    this.root.addChild(this.inner);
    // A small blur at 1/8 scale (~12 screen px) turns per-tile light steps into soft gradients:
    // vision edges, flashlight cones and lamp-lit rooms lose their staircase outline.
    this.inner.filters = [new BlurFilter({ strength: 1.5, quality: 2 })];
  }

  /** Bytes held by the render target. */
  get bytes(): number {
    return this.rt ? this.rt.width * this.rt.height * 4 : 0;
  }

  begin(): void {
    this.used = 0;
  }

  /** Light the tile whose top vertex projects to (sx, sy) with an 0xRRGGBB tint. */
  add(sx: number, sy: number, tint: number): void {
    let s = this.pool[this.used];
    if (!s) {
      s = new Sprite(this.diamond);
      s.anchor.set(0.5, 0);
      this.pool.push(s);
      this.inner.addChild(s);
    }
    this.used++;
    s.x = sx;
    s.y = sy - 1;
    s.tint = tint;
    s.visible = true;
  }

  end(minSX: number, minSY: number, maxSX: number, maxSY: number): void {
    for (let i = this.used; i < this.pool.length; i++) (this.pool[i] as Sprite).visible = false;
    if (this.used === 0) {
      this.sprite.visible = false;
      return;
    }
    const w = Math.max(1, Math.ceil((maxSX - minSX) / LIGHT_SCALE));
    const h = Math.max(1, Math.ceil((maxSY - minSY) / LIGHT_SCALE));
    if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
      this.rt?.destroy(true);
      this.rt = RenderTexture.create({ width: w, height: h, resolution: 1, antialias: false });
    }
    this.inner.scale.set(1 / LIGHT_SCALE);
    this.inner.position.set(-minSX / LIGHT_SCALE, -minSY / LIGHT_SCALE);
    this.renderer.render({ container: this.root, target: this.rt, clear: true, clearColor: [1, 1, 1, 1] });
    this.sprite.texture = this.rt;
    this.sprite.position.set(minSX, minSY);
    this.sprite.scale.set(LIGHT_SCALE);
    this.sprite.visible = true;
  }

  destroy(): void {
    this.root.destroy({ children: true });
    this.sprite.destroy();
    this.rt?.destroy(true);
    this.rt = null;
  }
}

/** White diamond (slightly oversized so neighbours overlap without seams). */
export function bakeLightDiamond(renderer: Renderer): Texture {
  const g = new Graphics().poly([0, 0, 34, 17, 0, 34, -34, 17]).fill(0xffffff);
  const t = renderer.generateTexture({ target: g, resolution: 1, antialias: false });
  g.destroy();
  return t;
}
