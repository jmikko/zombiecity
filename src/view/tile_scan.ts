import { SeenState, TileFlags } from '../core/types';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { roofShape, type RoofShape } from './art/variants';
import type { TileVisibility } from './lighting_mask';
import { cameraToWorld, type ViewAngle } from './view_rotation';

export interface ViewRect { minSX: number; maxSX: number; minSY: number; maxSY: number; }

export function forEachInView(
  world: WorldGrid, v: ViewRect, z: number, fn: (x: number, y: number) => void, angle: ViewAngle = 0,
): void {
  const off = z * 96;
  const a0 = (v.minSY + off - 140) / 16;
  const a1 = (v.maxSY + off + 140) / 16;
  const b0 = (v.minSX - 64) / 32;
  const b1 = (v.maxSX + 64) / 32;
  const uMin = Math.floor((a0 + b0) / 2);
  const uMax = Math.ceil((a1 + b1) / 2);
  for (let u = uMin; u <= uMax; u++) {
    const vMin = Math.floor(Math.max(a0 - u, u - b1));
    const vMax = Math.ceil(Math.min(a1 - u, u - b0));
    for (let vc = vMin; vc <= vMax; vc++) {
      const w = cameraToWorld(u, vc, angle);
      if (w.x >= 0 && w.x < world.width && w.y >= 0 && w.y < world.height) {
        fn(w.x, w.y);
      }
    }
  }
}

export class BuildingScan {
  private discovered = new Set<number>();
  private inView = new Set<number>();

  scan(world: WorldGrid, v: ViewRect, viewerLevel: number, angle: ViewAngle = 0): void {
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
      }, angle);
    }
  }

  above(world: WorldGrid, x: number, y: number, z: number, nx = x, ny = y): TileVisibility {
    const b = world.get('buildingId', x, y, z) || world.get('buildingId', nx, ny, z);
    if (b === 0) return 'UNSEEN';
    return this.inView.has(b) ? 'ABOVE' : this.discovered.has(b) ? 'FOG' : 'UNSEEN';
  }
}

export class RoofCache {
  private shapes = new Map<number, RoofShape>();
  private world: WorldGrid | null = null;

  at(world: WorldGrid, x: number, y: number, z: number, angle: ViewAngle = 0): RoofShape {
    if (this.world !== world) { this.shapes.clear(); this.world = world; }
    const i = world.index(x, y, z) * 4 + angle;
    let r = this.shapes.get(i);
    if (!r) {
      const runCam = (du: number, dv: number): number => {
        const d = cameraToWorld(du, dv, angle);
        let n = 0;
        while (n < 8 && world.has(x + d.x * (n + 1), y + d.y * (n + 1), z, TileFlags.ROOF)) n++;
        return n;
      };
      r = roofShape(runCam(-1, 0), runCam(1, 0), runCam(0, -1), runCam(0, 1));
      this.shapes.set(i, r);
    }
    return r;
  }
}
