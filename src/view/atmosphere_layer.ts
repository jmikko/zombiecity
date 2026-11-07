import { Container, Graphics, Sprite, Texture, TilingSprite, type Renderer } from 'pixi.js';
import type { GameState } from '../sim/game_state';
import { totalBleed } from '../sim/entities/body_health';
import { artRng } from './art/variants';
import { heartbeatInterval } from './game_feel';

/**
 * Screen-space post-processing atmosphere layer:
 *  - Cinematic vignette framing with smooth quadratic radial falloff.
 *  - Dynamic injury / danger vignette: pulses crimson when health is low or bleeding.
 *  - Subtle film grain texture jitter that eliminates flat digital banding and adds grit.
 *  - Atmospheric ambient wash: warm golden dusk/dawn, deep cold nocturnal gloom.
 */
export class AtmosphereLayer {
  readonly root = new Container();
  private vignette: Sprite;
  private dangerVignette: Sprite;
  private grain: TilingSprite;
  private wash: Sprite;
  private pulseTime = 0;
  private tensionPhase = 0;

  constructor(renderer: Renderer) {
    // 1. Perfectly smooth radial vignette via Canvas2D radial gradient
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const half = 256;
    const grad = ctx.createRadialGradient(half, half, half * 0.2, half, half, half);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.04)');
    grad.addColorStop(0.78, 'rgba(0, 0, 0, 0.32)');
    grad.addColorStop(0.95, 'rgba(0, 0, 0, 0.78)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.95)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    const vigTex = Texture.from(canvas);

    this.vignette = new Sprite(vigTex);
    this.vignette.alpha = 0.32;

    // 2. Danger / bleeding vignette (crimson tinted)
    this.dangerVignette = new Sprite(vigTex);
    this.dangerVignette.tint = 0xcc1122;
    this.dangerVignette.alpha = 0;

    // 3. Film grain micro-noise texture
    const gg = new Graphics();
    const r = artRng(77);
    for (let i = 0; i < 400; i++) {
      const x = r() * 128;
      const y = r() * 128;
      const c = r() < 0.5 ? 0x000000 : 0xffffff;
      gg.rect(x, y, 1.2, 1.2).fill({ color: c, alpha: 0.15 + r() * 0.2 });
    }
    const grainTex = renderer.generateTexture({ target: gg, resolution: 1 });
    gg.destroy();

    this.grain = new TilingSprite({ texture: grainTex, width: 128, height: 128 });
    this.grain.alpha = 0.038;

    // 4. Ambient wash
    this.wash = new Sprite(Texture.WHITE);
    this.wash.alpha = 0;

    this.root.addChild(this.wash, this.grain, this.vignette, this.dangerVignette);
  }

  update(dt: number, w: number, h: number, state: GameState, ambient: number, hour: number, tension = 0): void {
    this.pulseTime += dt;

    // Resize screen-space elements
    this.vignette.width = w;
    this.vignette.height = h;
    this.dangerVignette.width = w;
    this.dangerVignette.height = h;
    this.wash.width = w;
    this.wash.height = h;
    this.grain.width = w;
    this.grain.height = h;

    // Jitter film grain offset each frame for living cinematic grain
    this.grain.tilePosition.x = (this.grain.tilePosition.x + 37.1 + dt * 100) % 128;
    this.grain.tilePosition.y = (this.grain.tilePosition.y + 53.7 + dt * 100) % 128;

    // Night deepens vignette slightly
    const night = Math.max(0, 1 - ambient * 1.5);
    this.vignette.alpha = 0.22 + night * 0.22;

    // Calculate health & injury danger level
    const p = state.player;
    const hp = p.body.health;
    const bleed = totalBleed(p.body);
    const pain = p.vitals.pain;

    let danger = 0;
    if (hp < 60) danger += (60 - hp) / 60;
    if (bleed > 0) danger += Math.min(0.5, 0.25 + bleed * 0.5);
    if (pain > 30) danger += 0.2;
    danger = Math.min(1, danger);

    if (danger > 0.01) {
      // Pulsing heartbeat frequency increases when more hurt
      const pulseSpeed = 3.0 + danger * 4.0;
      const pulse = 0.5 + 0.5 * Math.sin(this.pulseTime * pulseSpeed);
      this.dangerVignette.alpha = danger * (0.35 + 0.45 * pulse);
    } else {
      this.dangerVignette.alpha = 0;
    }
    if (tension > 0.02) {
      // Something unseen is hunting you close by: the edges darken red in time with the heartbeat.
      this.tensionPhase = (this.tensionPhase + dt / heartbeatInterval(tension)) % 1;
      const beat = Math.max(0, 1 - this.tensionPhase * 4);
      this.dangerVignette.alpha = Math.max(this.dangerVignette.alpha, tension * (0.18 + 0.32 * beat));
    }

    // Subtle atmospheric color wash depending on time of day
    if (state.story?.tally && ambient < 0.5) {
      // Horde night: a bruised, blood-red gloom until dawn
      this.wash.tint = 0x2a0608;
      this.wash.alpha = 0.16 + 0.03 * Math.sin(this.pulseTime * 0.8);
    } else if (ambient < 0.35) {
      // Midnight deep blue gloom
      this.wash.tint = 0x060c18;
      this.wash.alpha = (0.35 - ambient) * 0.3;
    } else if (hour >= 5.5 && hour <= 8.5) {
      // Golden dawn
      const dawnT = 1 - Math.abs(hour - 7) / 1.5;
      this.wash.tint = 0xffa040;
      this.wash.alpha = Math.max(0, dawnT) * 0.06;
    } else if (hour >= 17.5 && hour <= 20.5) {
      // Amber sunset
      const duskT = 1 - Math.abs(hour - 19) / 1.5;
      this.wash.tint = 0xf07030;
      this.wash.alpha = Math.max(0, duskT) * 0.08;
    } else {
      this.wash.alpha = 0;
    }
  }

  destroy(): void {
    this.vignette.texture.destroy(true);
    this.grain.texture.destroy(true);
    this.root.destroy({ children: true });
  }
}
