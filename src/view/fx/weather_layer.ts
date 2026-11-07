import { Container, Graphics, Sprite, Texture, TilingSprite, type Renderer } from 'pixi.js';
import { artRng } from '../art/variants';
import { nextWeather, weatherAmounts, weatherIntensity, type WeatherMode } from './fx_state';

/**
 * View-only weather in screen space: wind-blown rain streaks with splashes,
 * drifting fog banks, a rain-darkening wash and storm lightning. Driven by
 * the simulated weather (living world) or previewed with the F4 debug key.
 * Never touches the simulation.
 */
const MAX_DROPS = 320;

interface Drop { x: number; y: number; len: number; speed: number; }

export class WeatherLayer {
  readonly root = new Container();
  mode: WeatherMode = 'clear';
  /** Rain falling outdoors (simulated or previewed) and storm state, for ground wetness and wind. */
  outdoorRain = 0;
  /** Fog density as last seen by the viewer (0..1), for the screen grade. */
  fogAmount = 0;
  storm = false;
  private wash = new Sprite(Texture.WHITE);
  private fog: TilingSprite;
  private fog2: TilingSprite;
  private rain = new Container();
  private drops: Drop[] = [];
  private sprites: Sprite[] = [];
  private splashes: { s: Sprite; age: number }[] = [];
  private nextSplash = 0;
  private streak: Texture;
  private ring: Texture;
  private flash = new Sprite(Texture.WHITE);
  private flashAlpha = 0;
  /** Accessibility: lightning brightness multiplier (reduce flashes). */
  flashScale = 1;
  private nextBolt = 6;
  private t = 0;

  constructor(renderer: Renderer) {
    const r = artRng(5);
    const fg = new Graphics();
    for (let i = 0; i < 26; i++) fg.circle(r() * 256, r() * 256, 18 + r() * 40).fill({ color: 0xffffff, alpha: 0.07 });
    const fogTex = renderer.generateTexture({ target: fg, frame: undefined, resolution: 1 });
    fg.destroy();
    this.fog = new TilingSprite({ texture: fogTex, width: 64, height: 64 });
    this.fog2 = new TilingSprite({ texture: fogTex, width: 64, height: 64 });
    this.fog2.tileScale.set(1.8);
    const sg = new Graphics();
    sg.moveTo(0, 0).lineTo(0, 10).stroke({ width: 0.8, color: 0xa8c4e0, alpha: 0.4 });
    sg.moveTo(0, 10).lineTo(0, 16).stroke({ width: 1.3, color: 0xe8f0ff, alpha: 0.85 });
    this.streak = renderer.generateTexture({ target: sg, resolution: 2 });
    sg.destroy();
    const rg = new Graphics();
    rg.ellipse(0, 0, 5.5, 2.4).stroke({ width: 1, color: 0xd8e8ff, alpha: 0.75 });
    rg.ellipse(0, 0, 2.5, 1.1).stroke({ width: 0.8, color: 0xffffff, alpha: 0.9 });
    this.ring = renderer.generateTexture({ target: rg, resolution: 2 });
    rg.destroy();
    this.wash.tint = 0x0a1420;
    this.flash.tint = 0xdde8ff;
    this.flash.alpha = 0;
    this.root.addChild(this.wash, this.fog, this.fog2, this.rain, this.flash);
    this.root.visible = false;
  }

  cycle(): WeatherMode {
    this.mode = nextWeather(this.mode);
    return this.mode;
  }

  /**
   * `sky` is the simulated weather (living world); the F4 preview mode, when
   * not 'clear', overrides it for looking at the effects.
   */
  update(dt: number, w: number, h: number, indoors: boolean, ambient: number, sky: { rain: number; fog: number } | null = null): void {
    this.t += dt;
    const sim = sky && this.mode === 'clear'
      ? { rain: indoors ? sky.rain * 0.3 : sky.rain, fog: indoors ? sky.fog * 0.5 : sky.fog } : null;
    const { rain, fog } = sim ?? weatherAmounts(this.mode, weatherIntensity(this.t), indoors);
    const storm = this.mode === 'storm' || (!!sim && !!sky && sky.rain > 0.85);
    this.fogAmount = fog;
    this.outdoorRain = sim && sky ? sky.rain : weatherAmounts(this.mode, weatherIntensity(this.t), false).rain;
    this.storm = storm;
    this.root.visible = this.mode !== 'clear' || (!!sim && (rain > 0.02 || fog > 0.02));
    if (!this.root.visible) return;
    for (const s of [this.wash, this.flash]) { s.width = w; s.height = h; }
    this.wash.alpha = rain * 0.18 + fog * 0.08;
    for (const [f, sp, a] of [[this.fog, 9, 0.9], [this.fog2, 4, 0.6]] as const) {
      f.width = w;
      f.height = h;
      f.tilePosition.x -= dt * sp;
      f.tilePosition.y += dt * sp * 0.3;
      f.alpha = fog * a;
      f.tint = ambient > 0.5 ? 0xd8dde2 : 0x56606e;
    }
    this.updateRain(dt, w, h, rain);
    if (storm && !indoors) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) { this.flashAlpha = 0.45; this.nextBolt = 7 + Math.random() * 14; }
    }
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.8);
    this.flash.alpha = this.flashAlpha * this.flashScale * (Math.random() < 0.85 ? 1 : 0.4);
  }

  private updateRain(dt: number, w: number, h: number, amount: number): void {
    const want = Math.round(MAX_DROPS * amount);
    while (this.drops.length < want) this.drops.push({ x: Math.random() * w, y: Math.random() * h, len: 0.7 + Math.random() * 0.8, speed: 520 + Math.random() * 260 });
    this.drops.length = Math.min(this.drops.length, want);
    const wind = -0.22;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i] as Drop;
      d.y += d.speed * dt;
      d.x += d.speed * wind * dt;
      if (d.y > h || d.x < -20) {
        if (Math.random() < 0.25) this.splash(d.x, Math.random() * h);
        d.y = -20;
        d.x = Math.random() * (w + 120);
      }
      let s = this.sprites[i];
      if (!s) {
        s = new Sprite(this.streak);
        s.rotation = -wind;
        this.sprites.push(s);
        this.rain.addChild(s);
      }
      s.visible = true;
      s.position.set(d.x, d.y);
      s.scale.set(1, d.len * 1.4);
      s.alpha = 0.18 + 0.25 * amount;
      s.tint = 0xb8c8d8;
    }
    for (let i = this.drops.length; i < this.sprites.length; i++) (this.sprites[i] as Sprite).visible = false;
    for (const sp of this.splashes) {
      sp.age += dt;
      sp.s.visible = sp.age < 0.25;
      sp.s.alpha = Math.max(0, 0.5 - sp.age * 2);
      sp.s.scale.set(1 + sp.age * 3);
    }
  }

  /** Recycle one of 40 pooled splash rings. */
  private splash(x: number, y: number): void {
    let sp = this.splashes[this.nextSplash];
    if (!sp) {
      const s = new Sprite(this.ring);
      s.anchor.set(0.5);
      s.tint = 0xb8c8d8;
      this.rain.addChild(s);
      sp = { s, age: 1 };
      this.splashes.push(sp);
    }
    this.nextSplash = (this.nextSplash + 1) % 40;
    sp.age = 0;
    sp.s.position.set(x, y);
  }

  destroy(): void {
    this.root.destroy({ children: true });
    this.streak.destroy(true);
    this.ring.destroy(true);
  }
}
