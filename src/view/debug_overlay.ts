import { Graphics, Text, type Container } from 'pixi.js';
import { isoEllipseRadii } from '../core/iso_math';
import type { Simulation } from '../sim/sim_loop';
import type { ZombieMode } from '../sim/game_state';
import { worldToRotatedScreen, type ViewAngle } from './view_rotation';

const MODE_COLORS: Record<ZombieMode, number> = {
  DORMANT: 0x777777, WANDER: 0x9ad08a, INVESTIGATE_SOUND: 0xffc04a, PURSUE: 0xff5a3a,
  ATTACK: 0xff2020, BASH: 0xc070ff, SCREAM: 0xfff060, PRONE: 0x60a0ff,
};

export class DebugOverlay {
  private g = new Graphics();
  private labels: Text[] = [];
  private usedLabels = 0;
  enabled = false;

  constructor(private parent: Container) {
    parent.addChild(this.g);
  }

  private label(text: string, x: number, y: number, color: number): void {
    let t = this.labels[this.usedLabels];
    if (!t) {
      t = new Text({ text, style: { fontFamily: 'monospace', fontSize: 10, fill: 0xffffff, stroke: { color: 0x000000, width: 3 } } });
      t.anchor.set(0.5, 1);
      this.labels.push(t);
      this.parent.addChild(t);
    }
    this.usedLabels++;
    t.text = text;
    t.style.fill = color;
    t.x = x;
    t.y = y;
    t.visible = true;
  }

  update(sim: Simulation, angle: ViewAngle = 0): void {
    const g = this.g;
    g.clear();
    this.usedLabels = 0;
    if (this.enabled) this.draw(sim, angle);
    for (let i = this.usedLabels; i < this.labels.length; i++) (this.labels[i] as Text).visible = false;
  }

  private draw(sim: Simulation, angle: ViewAngle): void {
    const g = this.g;
    const s = sim.state;
    for (const snd of sim.sounds) {
      const c = worldToRotatedScreen(snd.origin.x, snd.origin.y, snd.origin.z, angle);
      const grow = Math.min(1, snd.age / 0.6);
      const r = isoEllipseRadii(snd.radius * grow);
      const full = isoEllipseRadii(snd.radius);
      const alpha = Math.max(0, 1 - snd.age / 2.5);
      const color = snd.radius >= 30 ? 0xff5050 : snd.radius >= 10 ? 0xffb040 : 0x60c0ff;
      g.ellipse(c.x, c.y, r.x, r.y).stroke({ width: 2, color, alpha: alpha * 0.9 });
      g.ellipse(c.x, c.y, full.x, full.y).stroke({ width: 1, color, alpha: alpha * 0.25 });
    }
    for (const z of s.zombies) {
      if (z.actor.dead) continue;
      const a = z.actor;
      const color = MODE_COLORS[z.ai.mode];
      const c = worldToRotatedScreen(a.pos.x, a.pos.y, a.pos.z, angle);
      const path = z.ai.path;
      if (path.length >= 3) {
        g.moveTo(c.x, c.y);
        for (let i = z.ai.pathIdx * 3; i + 2 < path.length; i += 3) {
          const p = worldToRotatedScreen((path[i] as number) + 0.5, (path[i + 1] as number) + 0.5, path[i + 2] as number, angle);
          g.lineTo(p.x, p.y);
        }
        g.stroke({ width: 1.5, color, alpha: 0.7 });
      }
      if (z.ai.target && (z.ai.mode === 'INVESTIGATE_SOUND' || z.ai.mode === 'PURSUE')) {
        const t = worldToRotatedScreen(z.ai.target.x, z.ai.target.y, z.ai.target.z, angle);
        g.moveTo(c.x, c.y - 20).lineTo(t.x, t.y).stroke({ width: 1, color, alpha: 0.5 });
        g.circle(t.x, t.y, 3).fill({ color, alpha: 0.8 });
      }
      g.circle(c.x, c.y, 4).stroke({ width: 1.5, color });
      this.label(`${z.type[0]}:${z.ai.mode}`, c.x, c.y - 46, color);
    }
    for (const n of s.npcs) {
      if (n.actor.dead) continue;
      const c = worldToRotatedScreen(n.actor.pos.x, n.actor.pos.y, n.actor.pos.z, angle);
      this.label(`${n.brain.mode}${n.hostile ? ' (hostile)' : ''}`, c.x, c.y - 52, 0x9cf0ff);
    }
    for (const h of s.director.hordes) {
      const c = worldToRotatedScreen(h.x, h.y, 0, angle);
      g.circle(c.x, c.y, 10 + h.count).fill({ color: 0xff2020, alpha: 0.25 }).stroke({ width: 2, color: 0xff4040 });
      this.label(`HORDE x${h.count}`, c.x, c.y - 14, 0xff8080);
      if (h.target) {
        const t = worldToRotatedScreen(h.target.x, h.target.y, h.target.z, angle);
        g.moveTo(c.x, c.y).lineTo(t.x, t.y).stroke({ width: 1, color: 0xff4040, alpha: 0.4 });
      }
    }
    const w = s.world;
    const corners = [
      worldToRotatedScreen(0, 0, 0, angle),
      worldToRotatedScreen(w.width, 0, 0, angle),
      worldToRotatedScreen(w.width, w.height, 0, angle),
      worldToRotatedScreen(0, w.height, 0, angle),
    ];
    g.poly(corners.flatMap((p) => [p.x, p.y])).stroke({ width: 1, color: 0xff4040, alpha: 0.35 });
  }

  destroy(): void {
    this.g.destroy();
    for (const t of this.labels) t.destroy();
    this.labels = [];
  }
}
