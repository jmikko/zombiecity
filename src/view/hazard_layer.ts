import { Graphics, type Container } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import { worldToRotatedScreen, type ViewAngle } from './view_rotation';

/** Burning tiles (Molotov) and ticking / ringing distractions, drawn on visible tiles only. */
export class HazardLayer {
  private g = new Graphics();
  private t = 0;

  constructor(parent: Container) {
    parent.addChild(this.g);
  }

  update(sim: Simulation, dt: number, angle: ViewAngle = 0): void {
    this.t += dt;
    const g = this.g;
    g.clear();
    const s = sim.state;
    for (const f of s.fires) {
      if (!sim.isVisible(f.x + 0.5, f.y + 0.5, f.z)) continue;
      const c = worldToRotatedScreen(f.x + 0.5, f.y + 0.5, f.z, angle);
      const fade = Math.min(1, f.remaining / 2);
      for (let i = 0; i < 4; i++) {
        const ph = this.t * 9 + i * 1.7 + f.x * 3.1 + f.y * 1.3;
        const ox = Math.sin(ph) * 9 + (i - 1.5) * 6;
        const h = 14 + Math.sin(ph * 1.3) * 6;
        g.ellipse(c.x + ox, c.y - h / 2, 5, h / 2).fill({ color: i % 2 ? 0xffb030 : 0xff5a1a, alpha: 0.75 * fade });
      }
      g.ellipse(c.x, c.y, 26, 12).fill({ color: 0xff7a2a, alpha: 0.18 * fade });
    }
    for (const nm of s.noiseMakers) {
      if (!sim.isVisible(nm.x, nm.y, nm.z)) continue;
      const c = worldToRotatedScreen(nm.x, nm.y, nm.z, angle);
      const active = nm.delay <= 0;
      g.rect(c.x - 4, c.y - 6, 8, 6).fill(nm.kind === 'ALARM' ? 0xd8d8d0 : 0xc0302a);
      if (active && Math.floor(this.t * 6) % 2 === 0) {
        g.circle(c.x, c.y - 10, nm.kind === 'ALARM' ? 10 : 14).stroke({ width: 2, color: 0xffe066, alpha: 0.8 });
      }
    }
  }

  destroy(): void {
    this.g.destroy();
  }
}
