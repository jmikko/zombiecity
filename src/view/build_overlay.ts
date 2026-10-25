import { Graphics, type Container } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import { viewLevel } from '../sim/entities/actor';
import { worldToRotatedScreen, type ViewAngle } from './view_rotation';
import { tileWalkable } from '../sim/world/tile_flags';
import type { Vec2 } from '../core/types';

export class BuildOverlay {
  private g = new Graphics();

  constructor(parent: Container) {
    parent.addChild(this.g);
  }

  update(sim: Simulation, cursorWorld: Vec2 | null, angle: ViewAngle = 0): void {
    const g = this.g;
    g.clear();
    const p = sim.state.player;
    if (!cursorWorld || p.actor.dead) return;

    // Show hologram if player is carrying furniture
    const isCarrying = p.carrying !== null;
    if (!isCarrying) return;

    const tx = Math.floor(cursorWorld.x);
    const ty = Math.floor(cursorWorld.y);
    const z = viewLevel(p.actor);
    const w = sim.state.world;

    if (!w.inBounds(tx, ty, z)) return;

    const valid = tileWalkable(w, tx, ty, z);
    const color = valid ? 0x44ff44 : 0xff4444;

    // Isometric 4 corners of the tile
    const p0 = worldToRotatedScreen(tx, ty, z, angle);
    const p1 = worldToRotatedScreen(tx + 1, ty, z, angle);
    const p2 = worldToRotatedScreen(tx + 1, ty + 1, z, angle);
    const p3 = worldToRotatedScreen(tx, ty + 1, z, angle);

    g.poly([p0.x, p0.y, p1.x, p1.y, p2.x, p2.y, p3.x, p3.y])
      .fill({ color, alpha: 0.22 })
      .stroke({ width: 2, color, alpha: 0.75 });
  }

  destroy(): void {
    this.g.destroy();
  }
}
