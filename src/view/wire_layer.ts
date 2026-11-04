import { Graphics, type Container } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import { SeenState } from '../core/types';
import { poweredNodes, wireLinked, type WireNode } from '../sim/entities/wiring';
import { worldToRotatedScreen, type ViewAngle } from './view_rotation';
import { drawEscapeProps } from './escape_layer';

const COPPER = 0xb8733a;
const LIVE = 0xffc04a;
const POST_H = 16;
const PANEL_H = 12;

/** Copper wire nodes, solar panels and the cables linking them; powered parts glow warm. */
export class WireLayer {
  private g = new Graphics();
  private t = 0;

  constructor(parent: Container) {
    parent.addChild(this.g);
  }

  update(sim: Simulation, dt: number, viewLvl: number, angle: ViewAngle = 0): void {
    this.t += dt;
    const g = this.g;
    g.clear();
    const s = sim.state;
    drawEscapeProps(g, sim, viewLvl, angle, this.t);
    const nodes = s.wireNodes ?? [];
    if (nodes.length === 0) return;
    const shown = nodes.map((n) => n.z <= viewLvl && s.world.seen(n.x, n.y, n.z) !== SeenState.UNSEEN);
    const live = poweredNodes(s);
    const pulse = 0.75 + 0.25 * Math.sin(this.t * 5);
    const at = (n: WireNode, h: number): { x: number; y: number } => {
      const c = worldToRotatedScreen(n.x + 0.5, n.y + 0.5, n.z, angle);
      return { x: c.x, y: c.y - h };
    };
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i]!;
        const b = nodes[j]!;
        if ((!shown[i] && !shown[j]) || !wireLinked(a, b)) continue;
        const p = at(a, a.isSolar ? PANEL_H : POST_H);
        const q = at(b, b.isSolar ? PANEL_H : POST_H);
        const on = live.has(i) && live.has(j);
        // Cables sag a little between posts.
        g.moveTo(p.x, p.y).quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 + 8, q.x, q.y)
          .stroke({ width: 1.6, color: on ? LIVE : COPPER, alpha: on ? pulse : 0.85 });
      }
    }
    nodes.forEach((n, i) => {
      if (!shown[i]) return;
      const c = at(n, 0);
      g.ellipse(c.x, c.y, 9, 4).fill({ color: 0x000000, alpha: 0.25 });
      if (n.isSolar) drawSolarPanel(g, c.x, c.y, live.has(i));
      else drawWirePost(g, c.x, c.y, live.has(i), pulse);
    });
  }
}

/** A tilted photovoltaic panel on a short stand; glints while it produces. */
export function drawSolarPanel(g: Graphics, x: number, y: number, on: boolean): void {
  const k = 1.4;
  const pt = (dx: number, dy: number): [number, number] => [x + dx * k, y + dy * k];
  g.rect(x - 1.5, y - PANEL_H, 3, PANEL_H).fill(0x6a7076);
  g.poly([...pt(-15, -8), ...pt(3, -17), ...pt(15, -11), ...pt(-3, -2)]).fill(0x1f3c66).stroke({ width: 1.4, color: 0xc8ccd0 });
  for (const f of [1 / 3, 2 / 3]) {
    g.moveTo(...pt(-15 + 12 * f, -8 + 6 * f)).lineTo(...pt(3 + 12 * f, -17 + 6 * f)).stroke({ width: 0.8, color: 0x5a7aa8 });
    g.moveTo(...pt(-15 + 18 * f, -8 - 9 * f)).lineTo(...pt(-3 + 18 * f, -2 - 9 * f)).stroke({ width: 0.8, color: 0x5a7aa8 });
  }
  if (on) g.poly([...pt(-9, -9), ...pt(-3, -12), ...pt(1, -10), ...pt(-5, -7)]).fill({ color: 0xffffff, alpha: 0.35 });
}

/** A wooden junction post with a copper coil and an insulator; sparks softly while live. */
export function drawWirePost(g: Graphics, x: number, y: number, on: boolean, pulse = 1): void {
  g.rect(x - 1.5, y - POST_H, 3, POST_H).fill(0x6a4a2a);
  g.ellipse(x, y - 6, 4.5, 2.2).fill(COPPER).stroke({ width: 0.8, color: 0x7a4a22 });
  g.ellipse(x, y - 8.5, 4.5, 2.2).fill(COPPER).stroke({ width: 0.8, color: 0x7a4a22 });
  g.circle(x, y - POST_H - 1, 2).fill(0xe8e8e0);
  if (on) g.circle(x, y - POST_H - 1, 4.5).fill({ color: LIVE, alpha: 0.35 * pulse });
}
