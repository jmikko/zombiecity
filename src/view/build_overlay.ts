import { Graphics, type Container } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import { worldToRotatedScreen, type ViewAngle } from './view_rotation';
import { furnitureByKey, furnitureDef } from '../data/furniture_registry';
import { STRUCTURES } from '../data/structures_registry';
import { WIRE_REACH, wireLinked } from '../sim/entities/wiring';
import type { PlaceAt, PlaceWhat } from '../sim/entities/placement';
import { drawSolarPanel, drawWirePost } from './wire_layer';
import type { PlacingView } from './placement_mode';

const OK = 0x44ff44;
const BAD = 0xff4444;

/** Ghost of whatever is being placed: green where it can go, red (with the HUD saying why) where not. */
export class BuildOverlay {
  private g = new Graphics();
  private ghost = new Graphics();

  constructor(parent: Container) {
    this.ghost.alpha = 0.7;
    parent.addChild(this.g, this.ghost);
  }

  update(sim: Simulation, pl: PlacingView | null, angle: ViewAngle = 0): void {
    const g = this.g;
    g.clear();
    this.ghost.clear();
    if (!pl?.at || sim.state.player.actor.dead) return;
    const { at, what } = pl;
    const color = pl.problem ? BAD : OK;
    const sp = (x: number, y: number): { x: number; y: number } => worldToRotatedScreen(x, y, at.z, angle);
    if (at.edge) {
      const a = sp(at.x, at.y);
      const b = at.edge === 'N' ? sp(at.x + 1, at.y) : sp(at.x, at.y + 1);
      const h = what.kind === 'STRUCTURE' && what.id === 'LOW_FENCE' ? 24 : 64;
      g.poly([a.x, a.y, b.x, b.y, b.x, b.y - h, a.x, a.y - h]).fill({ color, alpha: 0.25 }).stroke({ width: 2, color, alpha: 0.85 });
      return;
    }
    const c = [sp(at.x, at.y), sp(at.x + 1, at.y), sp(at.x + 1, at.y + 1), sp(at.x, at.y + 1)];
    g.poly(c.flatMap((q) => [q.x, q.y])).fill({ color, alpha: 0.22 }).stroke({ width: 2, color, alpha: 0.8 });
    const m = sp(at.x + 0.5, at.y + 0.5);
    if (what.kind === 'WIRE' || what.kind === 'SOLAR') {
      if (!pl.problem) this.cablePreview(sim, at, angle);
      if (what.kind === 'SOLAR') drawSolarPanel(this.ghost, m.x, m.y, false);
      else drawWirePost(this.ghost, m.x, m.y, false);
      return;
    }
    const box = boxOf(sim, what);
    if (box) { this.box(c, box.height, box.color); return; }
    if (what.kind === 'TRAP') {
      for (const dx of [-8, 0, 8]) this.ghost.poly([m.x + dx - 3, m.y + 2, m.x + dx, m.y - 7, m.x + dx + 3, m.y + 2]).fill(0x8a8f96);
    } else if (what.kind === 'SOW') {
      this.ghost.rect(m.x - 0.8, m.y - 8, 1.6, 8).fill(0x4a8a3a);
      this.ghost.ellipse(m.x - 3, m.y - 8, 3, 1.5).fill(0x5fb04a).ellipse(m.x + 3, m.y - 9, 3, 1.5).fill(0x5fb04a);
    } else if (what.kind === 'WATER') {
      this.ghost.poly([m.x, m.y - 12, m.x + 4, m.y - 5, m.x, m.y - 2, m.x - 4, m.y - 5]).fill(0x4a8ec0);
    } else if (what.kind === 'TILL') {
      this.ghost.poly(c.flatMap((q) => [q.x + (m.x - q.x) * 0.25, q.y + (m.y - q.y) * 0.25])).fill(0x6a4a2a);
    }
  }

  /** Dashed copper lines to every node the new one would link to. */
  private cablePreview(sim: Simulation, at: PlaceAt, angle: ViewAngle): void {
    const from = worldToRotatedScreen(at.x + 0.5, at.y + 0.5, at.z, angle);
    const node = { x: at.x, y: at.y, z: at.z };
    for (const n of sim.state.wireNodes ?? []) {
      if (!wireLinked(n, node) || Math.hypot(n.x - at.x, n.y - at.y) > WIRE_REACH) continue;
      const to = worldToRotatedScreen(n.x + 0.5, n.y + 0.5, n.z, angle);
      const len = Math.hypot(to.x - from.x, to.y - from.y);
      for (let d = 0; d < len; d += 10) {
        const t0 = d / len;
        const t1 = Math.min(1, (d + 5) / len);
        this.g.moveTo(from.x + (to.x - from.x) * t0, from.y - 12 + (to.y - from.y) * t0)
          .lineTo(from.x + (to.x - from.x) * t1, from.y - 12 + (to.y - from.y) * t1).stroke({ width: 1.5, color: 0xffc04a, alpha: 0.9 });
      }
    }
  }

  /** Translucent block standing on the tile (inset corners c), `h` px tall. */
  private box(c: { x: number; y: number }[], h: number, color: number): void {
    const cx = c.reduce((s, q) => s + q.x, 0) / 4;
    const cy = c.reduce((s, q) => s + q.y, 0) / 4;
    const b = c.map((q) => ({ x: cx + (q.x - cx) * 0.8, y: cy + (q.y - cy) * 0.8 }));
    const by = (f: (a: number, z: number) => boolean, k: 'x' | 'y') => b.reduce((s, q) => (f(q[k], s[k]) ? q : s));
    const L = by((a, z) => a < z, 'x'), R = by((a, z) => a > z, 'x'), B = by((a, z) => a > z, 'y'), T = by((a, z) => a < z, 'y');
    this.ghost.poly([L.x, L.y, B.x, B.y, R.x, R.y, R.x, R.y - h, T.x, T.y - h, L.x, L.y - h]).fill(color);
    const top = b.flatMap((q) => [q.x, q.y - h]);
    this.ghost.poly(top).fill(color);
    this.ghost.poly(top).fill({ color: 0xffffff, alpha: 0.3 });
  }

  destroy(): void {
    this.g.destroy();
    this.ghost.destroy();
  }
}

/** Height / colour of the block a furniture-like placement leaves behind. */
function boxOf(sim: Simulation, w: PlaceWhat): { height: number; color: number } | null {
  const key = w.kind === 'GENERATOR' ? 'GENERATOR' : w.kind === 'CRATE' ? 'CRATE' : w.kind === 'CAMPFIRE' ? 'CAMPFIRE'
    : w.kind === 'STRUCTURE' ? STRUCTURES[w.id]?.furnitureKey : null;
  const def = w.kind === 'FURNITURE' ? furnitureDef(sim.state.player.carrying?.furnitureId ?? 0) : key ? furnitureByKey(key) : undefined;
  return def ? { height: Math.max(8, def.height), color: def.color } : null;
}
