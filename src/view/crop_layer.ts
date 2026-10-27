import { Graphics, type Container } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import { SeenState } from '../core/types';
import type { CropPlot, CropSeed } from '../sim/entities/farming';
import { rotatedDepthKey, worldToRotatedScreen, type ViewAngle } from './view_rotation';
import { DepthLayer } from '../core/iso_math';
import { shade } from './color';

const LEAF = 0x4f9a3a;
const DRY = 0xa8a040;
const DEAD = 0x6a5030;
const PRODUCE: Record<CropSeed, number> = { Carrot: 0xe8822a, Potato: 0xb08850, Cabbage: 0x8ccf5a, Tomato: 0xd8302a };

/**
 * Planted crops on tilled soil, drawn by growth stage: sprouts → leafy → flowering → ripe produce.
 * Each crop is its own Graphics in its storey's depth-sorted objects, so walls in front hide it.
 */
export class CropLayer {
  private views = new Map<number, { g: Graphics; key: string }>();

  constructor(private containerFor: (level: number) => Container) {}

  update(sim: Simulation, viewLvl: number, lightAt: (x: number, y: number, z: number) => number, angle: ViewAngle = 0): void {
    const s = sim.state;
    const seen = new Set<number>();
    for (const c of s.crops ?? []) {
      if (c.z > viewLvl || s.world.seen(c.x, c.y, c.z) === SeenState.UNSEEN) continue;
      seen.add(c.id);
      let v = this.views.get(c.id);
      if (!v) { v = { g: new Graphics(), key: '' }; this.views.set(c.id, v); }
      const key = `${c.seed}|${c.stage}|${c.dead}|${c.water < 25}`;
      if (v.key !== key) { v.g.clear(); this.plant(v.g, 0, 0, c); v.key = key; }
      const p = worldToRotatedScreen(c.x + 0.5, c.y + 0.5, c.z, angle);
      v.g.position.set(p.x, p.y);
      v.g.tint = lightAt(c.x + 0.5, c.y + 0.5, c.z);
      v.g.zIndex = rotatedDepthKey(c.x + 0.5, c.y + 0.5, c.z, DepthLayer.FURNITURE, angle);
      const layer = this.containerFor(Math.max(0, Math.min(3, c.z)));
      if (v.g.parent !== layer) layer.addChild(v.g);
      v.g.visible = true;
    }
    for (const [id, v] of this.views) {
      if (seen.has(id)) continue;
      if ((s.crops ?? []).some((c) => c.id === id)) { v.g.visible = false; continue; }
      v.g.destroy();
      this.views.delete(id);
    }
  }

  private plant(g: Graphics, x: number, y: number, c: CropPlot): void {
    g.ellipse(x, y, 9, 4.5).fill({ color: 0x3a2814, alpha: 0.55 });            // the planting mound
    if (c.dead) {
      for (const dx of [-4, 0, 4]) g.moveTo(x + dx, y).lineTo(x + dx * 1.6, y - 5).stroke({ width: 1.5, color: DEAD });
      return;
    }
    const leaf = c.water < 25 ? DRY : LEAF;
    const h = [2, 6, 11, 15, 15][c.stage]!;
    if (c.stage === 0) { g.circle(x, y - 1, 1.6).fill(0x8a6a3a); return; }
    // Stem and leaf pairs up the stem.
    g.moveTo(x, y).lineTo(x, y - h).stroke({ width: 1.4, color: shade(leaf, 0.75) });
    for (let k = 1; k <= Math.min(3, c.stage); k++) {
      const ly = y - (h * k) / (Math.min(3, c.stage) + 0.5);
      const w = 3 + c.stage;
      g.ellipse(x - w / 2 - 1, ly, w / 2, 1.6).fill(leaf);
      g.ellipse(x + w / 2 + 1, ly - 1, w / 2, 1.6).fill(shade(leaf, 1.1));
    }
    if (c.stage === 3) for (const [dx, dy] of [[-3, -h], [2, -h - 1], [0, -h + 3]]) g.circle(x + dx!, y + dy!, 1.3).fill(0xf6f0c8);
    if (c.stage >= 4) {
      const col = PRODUCE[c.seed];
      if (c.seed === 'Cabbage') g.circle(x, y - 4, 5).fill(col).stroke({ width: 0.8, color: shade(col, 0.7) });
      else if (c.seed === 'Tomato') for (const [dx, dy] of [[-4, -8], [3, -11], [1, -5]]) g.circle(x + dx!, y + dy!, 2).fill(col);
      else for (const dx of [-5, 5]) g.ellipse(x + dx, y - 1, 2.4, 1.6).fill(col);   // carrots / potatoes peeking out
    }
  }

  destroy(): void {
    for (const v of this.views.values()) v.g.destroy();
    this.views.clear();
  }
}
