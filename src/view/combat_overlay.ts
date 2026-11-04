import { Graphics, type Container } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import { weaponOf } from '../data/items_registry';
import { scatterHalfAngle } from '../sim/combat/firearms';
import { facingAngle, viewLevel } from '../sim/entities/actor';
import { degToRad } from '../core/vec';
import { worldToRotatedScreen, type ViewAngle } from './view_rotation';

interface Tracer { x0: number; y0: number; x1: number; y1: number; z: number; age: number; }

export class CombatOverlay {
  private g = new Graphics();
  private tracers: Tracer[] = [];

  constructor(parent: Container, sim: Simulation) {
    parent.addChild(this.g);
    this.attach(sim);
  }

  attach(sim: Simulation): void {
    this.tracers = [];
    sim.bus.on('SHOT_FIRED', (e) => {
      this.tracers.push({
        x0: e.origin.x, y0: e.origin.y,
        x1: e.origin.x + Math.cos(e.angle) * e.range, y1: e.origin.y + Math.sin(e.angle) * e.range,
        z: e.origin.z, age: 0,
      });
    });
  }

  update(sim: Simulation, dt: number, angle: ViewAngle = 0): void {
    const g = this.g;
    g.clear();
    const p = sim.state.player;
    const a = p.actor;
    if (!a.dead && a.stance === 'AIM_STANCE') {
      const w = weaponOf(p.equipped);
      const firearm = w.kind === 'FIREARM';
      const half = firearm ? scatterHalfAngle(p, w) : degToRad(w.arcDeg / 2);
      const range = firearm ? Math.min(w.range, 14) : w.range + 0.3;
      const base = facingAngle(a);
      const z = a.pos.z;
      const pts: number[] = [];
      const c = worldToRotatedScreen(a.pos.x, a.pos.y, z, angle);
      pts.push(c.x, c.y);
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const ang = base - half + (2 * half * i) / steps;
        const s = worldToRotatedScreen(a.pos.x + Math.cos(ang) * range, a.pos.y + Math.sin(ang) * range, z, angle);
        pts.push(s.x, s.y);
      }
      const color = firearm ? 0xffd24a : 0xffffff;
      g.poly(pts).fill({ color, alpha: 0.1 }).stroke({ width: 1, color, alpha: 0.45 });
      const tip = worldToRotatedScreen(a.pos.x + Math.cos(base) * range, a.pos.y + Math.sin(base) * range, z, angle);
      g.moveTo(c.x, c.y).lineTo(tip.x, tip.y).stroke({ width: 1, color, alpha: 0.3 });
    }
    for (const t of this.tracers) {
      t.age += dt;
      const s0 = worldToRotatedScreen(t.x0, t.y0, t.z, angle);
      const s1 = worldToRotatedScreen(t.x1, t.y1, t.z, angle);
      const alpha = Math.max(0, 1 - t.age / 0.15);
      g.moveTo(s0.x, s0.y - 22).lineTo(s1.x, s1.y - 22).stroke({ width: 2, color: 0xfff2b0, alpha });
      if (t.age < 0.06) g.circle(s0.x, s0.y - 22, 7).fill({ color: 0xffe080, alpha: 0.9 });
    }
    for (const pr of sim.state.projectiles ?? []) {   // arrows / bolts in flight
      if (pr.z > viewLevel(a) || !sim.isVisible(pr.x, pr.y, pr.z)) continue;
      const head = worldToRotatedScreen(pr.x, pr.y, pr.z, angle);
      const tail = worldToRotatedScreen(pr.x - pr.dx * 0.55, pr.y - pr.dy * 0.55, pr.z, angle);
      g.moveTo(tail.x, tail.y - 24).lineTo(head.x, head.y - 24).stroke({ width: 2.5, color: 0xd8c090 });
      g.circle(tail.x, tail.y - 24, 2.4).fill({ color: 0xf4f0e4, alpha: 0.95 });
    }
    this.tracers = this.tracers.filter((t) => t.age < 0.15 && viewLevel(a) >= t.z - 1);
  }

  destroy(): void {
    this.g.destroy();
  }
}
