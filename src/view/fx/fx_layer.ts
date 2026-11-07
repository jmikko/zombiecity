import type { Container, Renderer } from 'pixi.js';
import { SeenState, TileFlags } from '../../core/types';
import type { Simulation } from '../../sim/sim_loop';
import { isCut, type Cutaway } from '../cutaway';
import { SpritePool } from '../sprite_pool';
import { ParticleSim } from './particles';
import { BulletHoles, DecalStore, Shake, poolGrowth } from './fx_state';
import { FxTextures, PARTICLE_COLORS } from './fx_textures';
import { attachFx, drainLandings } from './fx_events';
import { worldToRotatedScreen, type ViewAngle } from '../view_rotation';

export interface FxLevel { fx: Container; additive: Container; decals: Container; }

export class FxLayer {
  readonly particles = new ParticleSim();
  readonly decals = new DecalStore();
  readonly shake = new Shake();
  readonly holes = new BulletHoles();
  /** Accessibility: muzzle-flash brightness multiplier (reduce flashes). */
  flashScale = 1;
  private tex: FxTextures;
  private parts: SpritePool[];
  private glow: SpritePool[];
  private stains: SpritePool[];
  private decalSig = '';

  constructor(renderer: Renderer, levels: FxLevel[]) {
    this.tex = new FxTextures(renderer);
    this.parts = levels.map((l) => new SpritePool(l.fx));
    this.glow = levels.map((l) => new SpritePool(l.additive));
    this.stains = levels.map((l) => new SpritePool(l.decals));
  }

  bind(sim: Simulation): void {
    this.particles.list.length = 0;
    this.decals.clear();
    this.holes.clear();
    this.decalSig = '';
    attachFx(sim, { particles: this.particles, decals: this.decals, shake: this.shake, rand: Math.random, holes: this.holes });
  }

  get decalCount(): number {
    return this.decals.list.length;
  }

  update(
    sim: Simulation, dt: number, cut: Cutaway, tileVersion: number, lightAt: (x: number, y: number, z: number) => number, angle: ViewAngle = 0,
  ): void {
    this.particles.step(Math.min(dt, 0.05));
    this.decals.tick(dt);
    drainLandings(this.particles, this.decals, Math.random);
    for (const p of [...this.parts, ...this.glow]) p.begin();
    for (const p of this.particles.list) {
      const z = Math.max(0, Math.min(this.parts.length - 1, Math.round(p.z)));
      if (z > cut.level) continue;
      const sp = worldToRotatedScreen(p.x, p.y, p.z, angle);
      const fade = ParticleSim.fade(p);
      const flash = p.kind === 'FLASH';
      const pool = flash ? this.glow[z]! : this.parts[z]!;
      const light = flash ? 0xffffff : lightAt(p.x, p.y, z);
      const tint = flash ? PARTICLE_COLORS.FLASH : multiply(PARTICLE_COLORS[p.kind], light);
      const alpha = flash ? Math.min(1, fade * 2) * this.flashScale : p.kind === 'SMOKE' || p.kind === 'DUST' ? fade * 0.55 : p.landed ? fade : Math.min(1, fade * 2);
      const s = pool.put(this.tex.particle(p.kind), sp.x, sp.y - p.h, tint, alpha, 0);
      pool.shapeLast();
      s.position.set(sp.x, sp.y - p.h);
      s.anchor.set(0.5);
      s.scale.set(p.size);
      s.rotation = p.kind === 'GLASS' || p.kind === 'SPLINTER' ? p.rot : 0;
      if (flash) s.blendMode = 'add';
    }
    for (const p of [...this.parts, ...this.glow]) p.end();
    const sig = `${this.decals.version}|${tileVersion}|${angle}|${this.decals.growing ? Math.floor(this.decals.time * 8) : ''}`;
    if (sig !== this.decalSig) {
      this.decalSig = sig;
      this.drawDecals(sim, cut, angle);
    }
  }

  private drawDecals(sim: Simulation, cut: Cutaway, angle: ViewAngle): void {
    const w = sim.state.world;
    for (const p of this.stains) p.begin();
    for (const d of this.decals.list) {
      const tx = Math.floor(d.x);
      const ty = Math.floor(d.y);
      if (d.z > cut.level || d.z >= this.stains.length) continue;
      if (!w.has(tx, ty, d.z, TileFlags.SOLID_FLOOR) || isCut(w, cut, tx, ty, d.z)) continue;
      const seen = w.seen(tx, ty, d.z);
      if (seen === SeenState.UNSEEN) continue;
      const sp = worldToRotatedScreen(d.x, d.y, d.z, angle);
      const pool = this.stains[d.z]!;
      const s = pool.put(this.tex.decal(d.kind, d.variant, seen === SeenState.FOG), sp.x, sp.y, 0xffffff, 1, 0);
      pool.shapeLast();
      s.position.set(sp.x, sp.y);
      s.anchor.set(0.5);
      const grow = d.born !== undefined ? poolGrowth(this.decals.time - d.born) : 1;
      s.scale.set(d.scale * d.rot * grow, d.scale * grow);
    }
    for (const p of this.stains) p.end();
  }

  destroy(): void {
    for (const p of [...this.parts, ...this.glow, ...this.stains]) p.destroy();
    this.tex.destroy();
  }
}

function multiply(c: number, light: number): number {
  const ch = (sh: number): number => Math.round((((c >> sh) & 255) * ((light >> sh) & 255)) / 255);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
