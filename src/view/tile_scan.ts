import { SeenState, TileFlags } from '../core/types';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { roofShape, type RoofShape } from './art/variants';
import type { TileVisibility } from './lighting_mask';

/** Viewport traversal, building discovery and roof-shape cache for the tile layer. */

export interface ViewRect { minSX: number; maxSX: number; minSY: number; maxSY: number; }

/** Visit every tile of level z whose projection may intersect the rectangle. */
export function forEachInView(world: WorldGrid, v: ViewRect, z: number, fn: (x: number, y: number) => void): void {
  const off = z * 96;
  const a0 = (v.minSY + off - 140) / 16;   // (x + y) range
  const a1 = (v.maxSY + off + 140) / 16;
  const b0 = (v.minSX - 64) / 32;          // (x - y) range
  const b1 = (v.maxSX + 64) / 32;
  const xMin = Math.max(0, Math.floor((a0 + b0) / 2));
  const xMax = Math.min(world.width - 1, Math.ceil((a1 + b1) / 2));
  for (let x = xMin; x <= xMax; x++) {
    const yMin = Math.max(0, Math.floor(Math.max(a0 - x, x - b1)));
    const yMax = Math.min(world.height - 1, Math.ceil(Math.min(a1 - x, x - b0)));
    for (let y = yMin; y <= yMax; y++) fn(x, y);
  }
}

/** Buildings whose footprint or exterior has been seen (FOG) / is in view now (VISIBLE). */
export class BuildingScan {
  private discovered = new Set<number>();
  private inView = new Set<number>();

  scan(world: WorldGrid, v: ViewRect, viewerLevel: number): void {
    this.discovered.clear();
    this.inView.clear();
    for (let z = 0; z <= viewerLevel; z++) {
      forEachInView(world, v, z, (x, y) => {
        const seen = world.seen(x, y, z);
        if (seen === SeenState.UNSEEN) return;
        for (const [nx, ny] of [[x, y], [x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
          const b = world.get('buildingId', nx, ny, z);
          if (b === 0) continue;
          this.discovered.add(b);
          if (seen === SeenState.VISIBLE) this.inView.add(b);
        }
      });
    }
  }

  /** Storeys above the viewer: lit if the building is in view, fogged if only discovered. */
  above(world: WorldGrid, x: number, y: number, z: number, nx = x, ny = y): TileVisibility {
    const b = world.get('buildingId', x, y, z) || world.get('buildingId', nx, ny, z);
    if (b === 0) return 'UNSEEN';
    return this.inView.has(b) ? 'ABOVE' : this.discovered.has(b) ? 'FOG' : 'UNSEEN';
  }
}

/** Hip-roof shape per roof tile from contiguous roof run lengths (cached; roofs never change). */
export class RoofCache {
  private shapes = new Map<number, RoofShape>();
  private world: WorldGrid | null = null;

  at(world: WorldGrid, x: number, y: number, z: number): RoofShape {
    if (this.world !== world) { this.shapes.clear(); this.world = world; }
    const i = world.index(x, y, z);
    let r = this.shapes.get(i);
    if (!r) {
      const run = (dx: number, dy: number): number => {
        let n = 0;
        while (n < 8 && world.has(x + dx * (n + 1), y + dy * (n + 1), z, TileFlags.ROOF)) n++;
        return n;
      };
      r = roofShape(run(-1, 0), run(1, 0), run(0, -1), run(0, 1));
      this.shapes.set(i, r);
    }
    return r;
  }
}
