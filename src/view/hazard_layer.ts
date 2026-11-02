import { Graphics, type Container } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import type { Fire } from '../sim/game_state';
import { fuelOf } from '../sim/world/fire_spread';
import { DepthLayer } from '../core/iso_math';
import { rotatedDepthKey, worldToRotatedScreen, type ViewAngle } from './view_rotation';

/**
 * Burning tiles and ticking / ringing distractions, drawn on visible tiles only.
 * Each fire is its own Graphics in its storey's depth-sorted objects, so walls and roofs in
 * front hide it; burning rooms, trees and cars get tall flames and a smoke plume.
 */
export class HazardLayer {
  private g = new Graphics();
  private pool: Graphics[] = [];
  private t = 0;

  constructor(parent: Container, private containerFor: (level: number) => Container) {
    parent.addChild(this.g);
  }

  update(sim: Simulation, dt: number, viewLvl: number, angle: ViewAngle = 0): void {
    this.t += dt;
    const s = sim.state;
    let used = 0;
    for (const f of s.fires) {
      if (f.z > viewLvl || !sim.isVisible(f.x + 0.5, f.y + 0.5, f.z)) continue;
      let g = this.pool[used];
      if (!g) { g = new Graphics(); this.pool.push(g); }
      used++;
      const fuel = fuelOf(s.world, f.x, f.y, f.z)?.kind;
      const size = fuel === 'ROOM' || fuel === 'CAR' ? 1.9 : fuel === 'TREE' ? 2.4 : fuel === 'BRUSH' || fuel === 'PROP' ? 1.4 : 1;
      g.clear();
      this.flames(g, f, size);
      const c = worldToRotatedScreen(f.x + 0.5, f.y + 0.5, f.z, angle);
      g.position.set(c.x, c.y);
      g.zIndex = rotatedDepthKey(f.x + 0.5, f.y + 0.5, f.z, DepthLayer.ACTOR, angle, 0.99);
      const layer = this.containerFor(Math.max(0, Math.min(3, f.z)));
      if (g.parent !== layer) layer.addChild(g);
      g.visible = true;
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i]!.visible = false;

    const g = this.g;
    g.clear();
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

  /** Flames around the local origin (the tile centre); `size` scales their height. */
  private flames(g: Graphics, f: Fire, size: number): void {
    const fade = Math.min(1, f.remaining / 2);
    g.ellipse(0, 0, 28, 14).fill({ color: 0x140a04, alpha: 0.65 * fade });
    g.ellipse(0, 0, 36, 18).fill({ color: 0xff6611, alpha: 0.22 * fade });
    const n = size > 1.2 ? 8 : 6;
    for (let i = 0; i < n; i++) {
      const ph = this.t * 11 + i * 1.4 + f.x * 4.7 + f.y * 2.3;
      const ox = Math.sin(ph) * 11 + (i - (n - 1) / 2) * 5;
      const h = (16 + Math.sin(ph * 1.4) * 8 + (i % 2 === 0 ? 4 : 0)) * (size > 1 && i % 3 === 1 ? size : Math.sqrt(size));
      const w = size > 1 ? 1.25 : 1;
      g.ellipse(ox, -h * 0.45, 6 * w, h * 0.5).fill({ color: i % 2 ? 0xff7711 : 0xdd3311, alpha: 0.8 * fade });
      g.ellipse(ox * 0.7, -h * 0.38, 4 * w, h * 0.38).fill({ color: 0xffaa22, alpha: 0.9 * fade });
      g.ellipse(ox * 0.3, -h * 0.22, 2.5 * w, h * 0.22).fill({ color: 0xfff0aa, alpha: 0.95 * fade });
      const emberT = (this.t * 3.5 + i * 0.6 + f.x) % 1;
      const ey = -12 - emberT * 26 * size;
      const ex = Math.sin(ph + emberT * 5) * 8 + (i - (n - 1) / 2) * 4;
      g.circle(ex, ey, 1.2 * (1 - emberT)).fill({ color: 0xffe066, alpha: (1 - emberT) * 0.9 * fade });
    }
    if (size <= 1.2) return;
    // Smoke rolling up from big fires.
    for (let i = 0; i < 4; i++) {
      const k = (this.t * 0.35 + i * 0.25 + (f.x * 0.37 + f.y * 0.21)) % 1;
      const y = -30 * size - k * 70 * size;
      const x = Math.sin(this.t * 0.8 + i * 2.1 + f.x) * 6 + k * 14;
      g.circle(x, y, (8 + k * 16) * Math.sqrt(size)).fill({ color: 0x2a2624, alpha: 0.32 * (1 - k) * fade });
    }
  }

  destroy(): void {
    this.g.destroy();
    for (const g of this.pool) g.destroy();
    this.pool = [];
  }
}
