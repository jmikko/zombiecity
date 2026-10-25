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

      // Scorched ground & warm ambient glow
      g.ellipse(c.x, c.y, 28, 14).fill({ color: 0x140a04, alpha: 0.65 * fade });
      g.ellipse(c.x, c.y, 36, 18).fill({ color: 0xff6611, alpha: 0.22 * fade });

      // Dynamic flame tongues
      for (let i = 0; i < 6; i++) {
        const ph = this.t * 11 + i * 1.4 + f.x * 4.7 + f.y * 2.3;
        const ox = Math.sin(ph) * 11 + (i - 2.5) * 5;
        const h = 16 + Math.sin(ph * 1.4) * 8 + (i % 2 === 0 ? 4 : 0);
        // Outer flame
        g.ellipse(c.x + ox, c.y - h * 0.45, 6, h * 0.5).fill({ color: i % 2 ? 0xff7711 : 0xdd3311, alpha: 0.8 * fade });
        // Hot amber body
        g.ellipse(c.x + ox * 0.7, c.y - h * 0.38, 4, h * 0.38).fill({ color: 0xffaa22, alpha: 0.9 * fade });
        // White-hot core
        g.ellipse(c.x + ox * 0.3, c.y - h * 0.22, 2.5, h * 0.22).fill({ color: 0xfff0aa, alpha: 0.95 * fade });

        // Rising spark embers
        const emberT = (this.t * 3.5 + i * 0.6 + f.x) % 1;
        const ey = c.y - 12 - emberT * 26;
        const ex = c.x + Math.sin(ph + emberT * 5) * 8 + (i - 2.5) * 4;
        g.circle(ex, ey, 1.2 * (1 - emberT)).fill({ color: 0xffe066, alpha: (1 - emberT) * 0.9 * fade });
      }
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
