import { Container, Graphics } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import { isIndoors } from '../sim/entities/body_temperature';

/**
 * Screen-space weather: slanted rain streaks, a grey fog veil and a slight
 * darkening under heavy cloud. Indoors the rain thins out (you hear it, you
 * see it through windows) instead of falling through the roof.
 */
interface Drop { x: number; y: number; len: number; speed: number; }

const MAX_DROPS = 420;

export class WeatherLayer {
  private g = new Graphics();
  private drops: Drop[] = [];

  constructor(parent: Container) {
    parent.addChild(this.g);
  }

  update(sim: Simulation, dt: number, width: number, height: number): void {
    const env = sim.state.env;
    const w = env.weather;
    const g = this.g;
    g.clear();
    if (!env.living || (w.rain < 0.02 && w.fog < 0.02)) { this.drops.length = 0; return; }
    const indoors = isIndoors(sim.state, sim.state.player);
    if (w.rain > 0.02) g.rect(0, 0, width, height).fill({ color: 0x0a0f18, alpha: 0.18 * w.rain });
    const want = Math.floor(MAX_DROPS * w.rain * (indoors ? 0.25 : 1));
    while (this.drops.length < want) {
      this.drops.push({ x: Math.random() * (width + 200), y: Math.random() * height, len: 10 + Math.random() * 14, speed: 700 + Math.random() * 400 });
    }
    this.drops.length = Math.min(this.drops.length, want);
    for (const d of this.drops) {
      d.y += d.speed * dt;
      d.x -= d.speed * 0.25 * dt;
      if (d.y > height || d.x < -20) { d.y = -d.len; d.x = Math.random() * (width + 200); }
      g.moveTo(d.x, d.y).lineTo(d.x - d.len * 0.25, d.y + d.len);
    }
    if (this.drops.length > 0) g.stroke({ color: 0xaab8cc, alpha: 0.35, width: 1 });
    if (w.fog > 0.02) g.rect(0, 0, width, height).fill({ color: 0x9aa0a6, alpha: 0.42 * w.fog });
  }

  destroy(): void {
    this.g.destroy();
  }
}
