import { Container, Sprite, Texture } from 'pixi.js';
import type { Simulation } from '../../sim/sim_loop';
import { flashlightActive } from '../../sim/entities/rest_and_light';
import { headlightsActive } from '../../sim/entities/vehicle_extras';
import { viewLevel } from '../../sim/entities/actor';
import { toTint, type LightRig } from './light_math';
import { worldToRotatedScreen, rotateVector, type ViewAngle } from '../view_rotation';

/** A light-emitting spot in a storey's screen space (window glows, recorded by the tile layer per rebuild). */
export interface GlowSpot { x: number; y: number; z: number; a: number; }

const MAX_HALOS = 120;
const WINDOW_COLOR = 0xffc978;

/**
 * Cheap bloom: soft additive halos around every light source the player can
 * see — fires, campfires, generators, muzzle flashes, lamp-lit windows, the
 * flashlight lens and headlights. Halos grow stronger as the scene darkens.
 */
export class GlowLayer {
  private tex: Texture;
  private pools: Sprite[][];
  private used: number[];
  private t = 0;

  constructor(private levels: Container[]) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.45)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    this.tex = Texture.from(c);
    this.pools = levels.map(() => []);
    this.used = levels.map(() => 0);
  }

  private halo(z: number, x: number, y: number, radiusPx: number, tint: number, alpha: number, squash = 0.7): void {
    const lvl = Math.max(0, Math.min(this.levels.length - 1, z));
    if (alpha <= 0.01 || this.used[lvl]! >= MAX_HALOS) return;
    const pool = this.pools[lvl]!;
    let s = pool[this.used[lvl]!];
    if (!s) {
      s = new Sprite(this.tex);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      pool.push(s);
      this.levels[lvl]!.addChild(s);
    }
    this.used[lvl]!++;
    s.visible = true;
    s.position.set(x, y);
    s.scale.set(radiusPx / 64, (radiusPx / 64) * squash);
    s.tint = tint;
    s.alpha = Math.min(1, alpha);
  }

  update(sim: Simulation, dt: number, rig: LightRig, windows: readonly GlowSpot[], angle: ViewAngle): void {
    this.t += dt;
    this.used.fill(0);
    const dark = 0.3 + 0.7 * (1 - Math.min(1, (rig.ambient - 0.15) / 0.75));
    const s = sim.state;
    for (const pl of rig.pointLights ?? []) {
      const z = Math.round(pl.z);
      if (!sim.isVisible(pl.x, pl.y, z)) continue;
      const p = worldToRotatedScreen(pl.x, pl.y, pl.z, angle);
      const flick = 0.85 + 0.15 * Math.sin(this.t * 13 + pl.x * 7.1 + pl.y * 3.3);
      const muzzle = !!pl.flash;
      this.halo(z, p.x, p.y - (muzzle ? 22 : 10), pl.radius * (muzzle ? 22 : 14), toTint(pl.color), (muzzle ? 0.75 : 0.55 * flick) * dark * Math.min(1.2, pl.intensity));
    }
    for (const w of windows) this.halo(w.z, w.x, w.y, 54, WINDOW_COLOR, 0.55 * w.a * dark, 1.1);
    const p = s.player;
    const a = p.actor;
    if (flashlightActive(p) && p.inVehicleId === null && !a.dead) {
      const sp = worldToRotatedScreen(a.pos.x, a.pos.y, a.pos.z, angle);
      const f = rotateVector(a.facing.x, a.facing.y, angle);
      const hx = sp.x + (f.u - f.v) * 9, hy = sp.y + (f.u + f.v) * 4.5 - 30;
      this.halo(viewLevel(a), hx, hy, 18, 0xfff1d0, 0.75 * dark * (rig.beam?.intensity ?? 1), 1);
    }
    for (const v of s.vehicles ?? []) {
      if (!headlightsActive(v) || !sim.isVisible(v.x, v.y, Math.round(v.z))) continue;
      const fx = Math.cos(v.angle), fy = Math.sin(v.angle);
      for (const side of [-0.45, 0.45]) {
        const lx = v.x + fx * 1.15 - fy * side, ly = v.y + fy * 1.15 + fx * side;
        const sp = worldToRotatedScreen(lx, ly, v.z, angle);
        this.halo(Math.round(v.z), sp.x, sp.y - 12, 26, 0xfff6dc, 0.8 * dark, 0.8);
      }
    }
    for (let z = 0; z < this.pools.length; z++) {
      const pool = this.pools[z]!;
      for (let i = this.used[z]!; i < pool.length; i++) pool[i]!.visible = false;
    }
  }

  destroy(): void {
    for (const pool of this.pools) for (const s of pool) s.destroy();
    this.pools = [];
    this.tex.destroy(true);
  }
}
