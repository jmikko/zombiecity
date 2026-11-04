import type { Graphics } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import { SeenState } from '../core/types';
import type { Climbable } from '../sim/entities/escape_types';
import { worldToRotatedScreen, type ViewAngle } from './view_rotation';

/**
 * Minimal art for the escape systems, drawn into the wire layer's Graphics each frame:
 * sheet ropes hanging out of windows, ladders leaning on walls, blinking alarm panels and
 * flashing car alarms.
 */

const ROPE = 0xe8e2d0;
const KNOT = 0xb8ae94;
const WOOD = 0x9a6a3a;

export function drawEscapeProps(g: Graphics, sim: Simulation, viewLvl: number, angle: ViewAngle, t: number): void {
  const s = sim.state;
  const esc = s.escape;
  if (!esc) return;
  const seen = (x: number, y: number, z: number): boolean => s.world.seen(x, y, z) !== SeenState.UNSEEN;
  for (const c of esc.climbables) {
    if (c.bottomZ > viewLvl || (!seen(c.bottom.x, c.bottom.y, c.bottomZ) && !seen(c.top.x, c.top.y, c.topZ))) continue;
    if (c.kind === 'ROPE') drawRope(g, c, angle);
    else drawLadder(g, c, angle);
  }
  const blink = Math.sin(t * 9) > 0;
  for (const a of esc.alarms) {
    if (a.z > viewLvl || !seen(Math.floor(a.x), Math.floor(a.y), a.z)) continue;
    const p = worldToRotatedScreen(a.x, a.y, a.z, angle);
    if (a.kind === 'BUILDING') {
      const on = a.delay > 0 ? Math.sin(t * 4) > 0 : blink;
      g.rect(p.x - 5, p.y - 46, 10, 8).fill(0xd8dcd8).stroke({ width: 1, color: 0x3a3e42 });
      g.circle(p.x, p.y - 42, 2.2).fill(on ? (a.delay > 0 ? 0xffb020 : 0xff2020) : 0x502020);
      if (on && a.delay <= 0) g.circle(p.x, p.y - 42, 9).fill({ color: 0xff3030, alpha: 0.3 });
    } else if (blink) {
      g.ellipse(p.x, p.y - 10, 30, 15).fill({ color: 0xffb020, alpha: 0.22 });
      g.circle(p.x - 14, p.y - 14, 3).fill(0xffd060);
      g.circle(p.x + 14, p.y - 14, 3).fill(0xffd060);
    }
  }
}

/** Edge midpoint and the unit step from the wall toward the bottom tile. */
function frame(c: Climbable): { mx: number; my: number; ox: number; oy: number; ax: number; ay: number } {
  const mx = c.edge === 'N' ? c.x + 0.5 : c.x;
  const my = c.edge === 'N' ? c.y : c.y + 0.5;
  const ox = c.bottom.x + 0.5 - mx;
  const oy = c.bottom.y + 0.5 - my;
  const n = Math.hypot(ox, oy) || 1;
  return { mx, my, ox: ox / n, oy: oy / n, ax: c.edge === 'N' ? 1 : 0, ay: c.edge === 'N' ? 0 : 1 };
}

function drawRope(g: Graphics, c: Climbable, angle: ViewAngle): void {
  const f = frame(c);
  const x = f.mx + f.ox * 0.12;
  const y = f.my + f.oy * 0.12;
  const top = worldToRotatedScreen(x, y, c.topZ + 0.4, angle);
  const bot = worldToRotatedScreen(x + f.ox * 0.1, y + f.oy * 0.1, c.bottomZ, angle);
  g.moveTo(top.x, top.y).quadraticCurveTo((top.x + bot.x) / 2 + 3, (top.y + bot.y) / 2, bot.x, bot.y)
    .stroke({ width: 3, color: ROPE });
  const knots = Math.max(2, Math.round((top.y - bot.y) / -24));
  for (let i = 1; i <= knots; i++) {
    const k = i / (knots + 1);
    g.circle(top.x + (bot.x - top.x) * k + 1.5, top.y + (bot.y - top.y) * k, 2.6).fill(KNOT);
  }
  g.ellipse(bot.x, bot.y, 6, 3).fill(ROPE);
}

function drawLadder(g: Graphics, c: Climbable, angle: ViewAngle): void {
  const f = frame(c);
  const rail = (side: number): [{ x: number; y: number }, { x: number; y: number }] => {
    const sx = f.ax * side;
    const sy = f.ay * side;
    return [
      worldToRotatedScreen(f.mx + f.ox * 0.5 + sx, f.my + f.oy * 0.5 + sy, c.bottomZ, angle),
      worldToRotatedScreen(f.mx + f.ox * 0.06 + sx, f.my + f.oy * 0.06 + sy, c.topZ + 0.3, angle),
    ];
  };
  const [a0, a1] = rail(-0.17);
  const [b0, b1] = rail(0.17);
  for (let i = 1; i <= 7; i++) {
    const k = i / 8;
    g.moveTo(a0.x + (a1.x - a0.x) * k, a0.y + (a1.y - a0.y) * k)
      .lineTo(b0.x + (b1.x - b0.x) * k, b0.y + (b1.y - b0.y) * k).stroke({ width: 2, color: 0x7a5228 });
  }
  g.moveTo(a0.x, a0.y).lineTo(a1.x, a1.y).stroke({ width: 3, color: WOOD });
  g.moveTo(b0.x, b0.y).lineTo(b1.x, b1.y).stroke({ width: 3, color: WOOD });
}
