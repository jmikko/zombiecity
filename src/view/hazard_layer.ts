import { Graphics, type Container } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import type { Fire } from '../sim/game_state';
import { TileFlags } from '../core/types';
import { exteriorWalls, fuelOf } from '../sim/world/fire_spread';
import { DepthLayer } from '../core/iso_math';
import { ROOF_RISE_PX } from './art/variants';
import { isCut, type Cutaway } from './cutaway';
import type { TileLayer } from './tile_layer';
import { rotatedDepthKey, worldToRotatedScreen, type ViewAngle } from './view_rotation';

/** How long a room must burn (sim s left of ~30) before the fire shows through its roof. */
const ROOF_CATCHES_BELOW = 26;

/**
 * Burning tiles and ticking / ringing distractions, drawn on visible tiles only.
 * Each flame is its own Graphics in its storey's depth-sorted objects, so walls and roofs in
 * front hide it. A burning room also shows flames climbing its wooden outer walls (seen from
 * outside) and, once it has burnt a while, on the roof above; big fires get a smoke plume.
 */
export class HazardLayer {
  private g = new Graphics();
  private pool: Graphics[] = [];
  private used = 0;
  private t = 0;

  constructor(parent: Container, private containerFor: (level: number) => Container) {
    parent.addChild(this.g);
  }

  update(sim: Simulation, dt: number, viewLvl: number, angle: ViewAngle, cut: Cutaway, tiles: TileLayer): void {
    this.t += dt;
    const s = sim.state;
    const w = s.world;
    this.used = 0;
    for (const f of s.fires) {
      // Flames on the floor show on the viewer's storey and below; on outer walls and roofs from outside too.
      if (isCut(w, cut, f.x, f.y, f.z)) continue;
      const fuel = fuelOf(w, f.x, f.y, f.z)?.kind;
      if (f.z <= viewLvl && sim.isVisible(f.x + 0.5, f.y + 0.5, f.z)) {
        const size = fuel === 'ROOM' || fuel === 'CAR' ? 1.9 : fuel === 'TREE' ? 2.4 : fuel === 'BRUSH' || fuel === 'PROP' ? 1.4 : 1;
        this.flames(this.place(f.x + 0.5, f.y + 0.5, f.z, angle), f, size, true);
      }
      if (fuel !== 'ROOM') continue;
      for (const e of exteriorWalls(w, f.x, f.y, f.z)) {
        // The outside of the wall: the tile across the edge from the burning room.
        const ox = e.edge === 'W' ? (e.x === f.x ? f.x - 1 : f.x + 1) : f.x;
        const oy = e.edge === 'N' ? (e.y === f.y ? f.y - 1 : f.y + 1) : f.y;
        // Seen from the ground outside too (beside an upper storey there is only air).
        let seen = false;
        for (let k = f.z; k >= 0 && !seen; k--) seen = sim.isVisible(ox + 0.5, oy + 0.5, k);
        if (!seen) continue;
        const mx = e.edge === 'N' ? f.x + 0.5 : e.x;
        const my = e.edge === 'W' ? f.y + 0.5 : e.y;
        const g = this.place(mx + (ox - f.x) * 0.08, my + (oy - f.y) * 0.08, f.z, angle, ox + 0.5, oy + 0.5);
        this.flames(g, f, 2.6, false);
      }
      const rz = f.z + 1;
      if (f.remaining > ROOF_CATCHES_BELOW || !w.has(f.x, f.y, rz, TileFlags.ROOF)) continue;
      if (tiles.scan.above(w, f.x, f.y, rz) === 'UNSEEN' || isCut(w, cut, f.x, f.y, rz)) continue;
      const g = this.place(f.x + 0.5, f.y + 0.5, rz, angle);
      g.y -= tiles.roofs.at(w, f.x, f.y, rz, angle).c * ROOF_RISE_PX;
      this.flames(g, f, 2.2, false);
    }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i]!.visible = false;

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

  /** A pooled Graphics at world (x, y, z), sorted as an object on tile (dx, dy) of that storey. */
  private place(x: number, y: number, z: number, angle: ViewAngle, dx = x, dy = y): Graphics {
    let g = this.pool[this.used];
    if (!g) { g = new Graphics(); this.pool.push(g); }
    this.used++;
    g.clear();
    const c = worldToRotatedScreen(x, y, z, angle);
    g.position.set(c.x, c.y);
    g.zIndex = rotatedDepthKey(dx, dy, z, DepthLayer.ACTOR, angle, 0.99);
    const layer = this.containerFor(Math.max(0, Math.min(3, z)));
    if (g.parent !== layer) layer.addChild(g);
    g.visible = true;
    return g;
  }

  /** Flames around the local origin; `size` scales their height, `ground` adds the scorch and glow pool. */
  private flames(g: Graphics, f: Fire, size: number, ground: boolean): void {
    const fade = Math.min(1, f.remaining / 2);
    if (ground) {
      g.ellipse(0, 0, 28, 14).fill({ color: 0x140a04, alpha: 0.65 * fade });
      g.ellipse(0, 0, 36, 18).fill({ color: 0xff6611, alpha: 0.22 * fade });
    }
    const n = size > 1.2 ? 8 : 6;
    for (let i = 0; i < n; i++) {
      const ph = this.t * 11 + i * 1.4 + f.x * 4.7 + f.y * 2.3 + size;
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
