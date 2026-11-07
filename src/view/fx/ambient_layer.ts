import { Container, Sprite, Texture } from 'pixi.js';
import type { Simulation } from '../../sim/sim_loop';
import { corpseStage } from '../../sim/entities/sanitation';
import { outdoorTemperature } from '../../sim/world/environment';
import { worldToScreen } from '../../core/iso_math';
import type { TileSpot } from '../tile_layer';
import type { Cutaway } from '../cutaway';
import type { Sun } from '../light/shadows';
import type { ParticleSim } from './particles';
import { fliesFor, flyOffset, mistAlpha, moteOffset, shaftAlpha } from './ambient_rules';
import { rotateVector, worldToRotatedScreen, type ViewAngle } from '../view_rotation';

const MAX_MIST = 90;

/** A tiny per-level sprite pool (begin / take / end). */
class Pool {
  private list: Sprite[] = [];
  private used = 0;
  constructor(private parent: Container, private tex: Texture, private add: boolean) {}
  begin(): void { this.used = 0; }
  take(): Sprite {
    let s = this.list[this.used];
    if (!s) {
      s = new Sprite(this.tex);
      s.anchor.set(0.5);
      if (this.add) s.blendMode = 'add';
      this.list.push(s);
      this.parent.addChild(s);
    }
    this.used++;
    s.visible = true;
    s.rotation = 0;
    return s;
  }
  end(): void { for (let i = this.used; i < this.list.length; i++) this.list[i]!.visible = false; }
  destroy(): void { for (const s of this.list) s.destroy(); this.list = []; }
}

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  return Texture.from(c);
}

/**
 * View-only ambient life: sunbeams slanting in through sunny windows with
 * dust motes drifting in them, flies circling bloated and rotting corpses,
 * smoke curling from campfires and low mist over water around dawn.
 */
export class AmbientLayer {
  private dot: Texture;
  private shaft: Texture;
  private mist: Texture;
  private flies: Pool[]; private motes: Pool[]; private shafts: Pool[]; private mists: Pool[];
  private t = 0;
  private smokeClock = 0;

  constructor(fx: Container[], additive: Container[]) {
    this.dot = canvasTexture(8, 8, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(4, 4, 3, 0, Math.PI * 2); c.fill(); });
    this.shaft = canvasTexture(64, 128, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, 'rgba(255,255,255,0.55)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.28)');
      g.addColorStop(1, 'rgba(255,255,255,0.0)');
      c.filter = 'blur(5px)';
      c.fillStyle = g;
      c.beginPath(); c.moveTo(22, 4); c.lineTo(42, 4); c.lineTo(58, 124); c.lineTo(6, 124); c.closePath(); c.fill();
    });
    this.mist = canvasTexture(128, 64, (c) => {
      const g = c.createRadialGradient(64, 32, 0, 64, 32, 64);
      g.addColorStop(0, 'rgba(255,255,255,0.7)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.setTransform(1, 0, 0, 0.5, 0, 16);
      c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    });
    this.flies = fx.map((p) => new Pool(p, this.dot, false));
    this.mists = fx.map((p) => new Pool(p, this.mist, false));
    this.motes = additive.map((p) => new Pool(p, this.dot, true));
    this.shafts = additive.map((p) => new Pool(p, this.shaft, true));
  }

  update(sim: Simulation, dt: number, v: { sun: Sun; cut: Cutaway; angle: ViewAngle; sunSpots: readonly TileSpot[]; water: readonly TileSpot[]; particles: ParticleSim; hour: number }): void {
    this.t += dt;
    const t = this.t;
    for (const p of [...this.flies, ...this.motes, ...this.shafts, ...this.mists]) p.begin();
    const s = sim.state;
    // Sunbeams + dust motes in them.
    const sCam = rotateVector(v.sun.dx, v.sun.dy, v.angle);
    for (const sp of v.sunSpots) {
      const a = shaftAlpha(sp.k, v.sun.alpha);
      if (a <= 0.01 || sp.z > v.cut.level) continue;
      const bottom = worldToScreen(sp.u + 0.5, sp.v + 0.5, sp.z);
      const top = worldToScreen(sp.u + 0.5 - sCam.u * 0.9, sp.v + 0.5 - sCam.v * 0.9, sp.z);
      const dx = top.x - bottom.x, dy = top.y - 62 - bottom.y;
      const sh = this.shafts[sp.z]!.take();
      sh.anchor.set(0.5, 1);
      sh.position.set(bottom.x, bottom.y + 6);
      sh.rotation = Math.atan2(dx, -dy);
      sh.scale.set(0.9, Math.hypot(dx, dy) / 128);
      sh.tint = 0xfff0c8;
      sh.alpha = a;
      for (let i = 0; i < 3; i++) {
        const m = moteOffset(t, sp.x * 31 + sp.y * 17, i);
        const p = worldToScreen(sp.u + m.u, sp.v + m.v, sp.z);
        const d = this.motes[sp.z]!.take();
        d.position.set(p.x, p.y - m.h);
        d.scale.set(0.22);
        d.tint = 0xfff4d8;
        d.alpha = m.a * a * 2.2;
      }
    }
    // Flies over bloated / rotting corpses the player can see.
    for (const z of s.zombies) {
      const a = z.actor;
      if (!a.dead || a.level > v.cut.level) continue;
      const n = fliesFor(corpseStage(z.corpseAge));
      if (n === 0 || !sim.isVisible(a.pos.x, a.pos.y, a.level)) continue;
      for (let i = 0; i < n; i++) {
        const o = flyOffset(t, a.id, i);
        const p = worldToRotatedScreen(a.pos.x + o.dx, a.pos.y + o.dy, a.level, v.angle);
        const f = this.flies[a.level]!.take();
        f.position.set(p.x, p.y - o.h);
        f.scale.set(0.24);
        f.tint = 0x15140f;
        f.alpha = 0.85;
      }
    }
    // Dawn mist drifting low over open water.
    const mist = mistAlpha(v.hour, outdoorTemperature(s.env, s.clock));
    if (mist > 0.01) {
      let n = 0;
      for (const w of v.water) {
        if (n >= MAX_MIST || ((w.x + w.y) & 1) || w.z > v.cut.level) continue;
        n++;
        const drift = 0.35 * Math.sin(t * 0.08 + w.x * 0.7 + w.y * 0.3);
        const p = worldToScreen(w.u + 0.5 + drift, w.v + 0.5 - drift, w.z);
        const m = this.mists[w.z]!.take();
        m.position.set(p.x, p.y - 6);
        m.scale.set(1.25, 1.1);
        m.tint = 0xdfe6ea;
        m.alpha = mist * (w.k > 0 ? 1 : 0.6) * (0.75 + 0.25 * Math.sin(t * 0.3 + w.x));
      }
    }
    // Campfire smoke, a wisp every ~0.3 s.
    this.smokeClock -= dt;
    if (this.smokeClock <= 0) {
      this.smokeClock = 0.3;
      for (const c of s.env.campfires) {
        if (c.remaining <= 0 || !sim.isVisible(c.x + 0.5, c.y + 0.5, Math.round(c.z))) continue;
        v.particles.emit({ kind: 'SMOKE', x: c.x + 0.5, y: c.y + 0.5, z: c.z, h: 12, count: 1, dir: 0, spread: Math.PI * 2, speed: [0.05, 0.18], up: [12, 24], size: [0.35, 0.55] });
      }
    }
    for (const p of [...this.flies, ...this.motes, ...this.shafts, ...this.mists]) p.end();
  }

  destroy(): void {
    for (const p of [...this.flies, ...this.motes, ...this.shafts, ...this.mists]) p.destroy();
    for (const tx of [this.dot, this.shaft, this.mist]) tx.destroy(true);
  }
}
