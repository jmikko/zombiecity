import { Container, Graphics, Rectangle, Sprite, type Renderer, type Texture } from 'pixi.js';
import type { Simulation } from '../../sim/sim_loop';
import { FloorMat } from '../../data/materials';
import { isWaterFrozen } from '../../sim/world/seasons';
import { outdoorTemperature } from '../../sim/world/environment';
import { worldToScreen } from '../../core/iso_math';
import { uv, uvPoly } from '../art/iso_draw';
import { artRng } from '../art/variants';
import type { TileSpot } from '../tile_layer';
import type { Cutaway } from '../cutaway';
import { rotateMask } from '../tile_shading';
import { foamPulse, glintAlpha, shimmer } from './ambient_rules';
import type { ViewAngle } from '../view_rotation';

interface Tex { texture: Texture; ox: number; oy: number; }

const FRAME = new Rectangle(-34, -2, 68, 36);
const SIDES = ['N', 'W', 'S', 'E'] as const;
const DIRS: [number, number][] = [[0, -1], [-1, 0], [0, 1], [1, 0]];

/**
 * Living water: shimmering ripples, sun / moon glints, foam lapping along the
 * shore, and ice sheets when the waterways freeze. Ripples, foam and ice sit
 * under the storey's light map (so they are lit and fogged like the floor);
 * glints are additive on visible water only.
 */
export class WaterLayer {
  private ripple: Tex[] = [];
  private foam: Tex[] = [];
  private ice: Tex[] = [];
  private glint: Tex;
  private under: Sprite[][];
  private over: Sprite[][];
  private used: number[];
  private usedOver: number[];
  private t = 0;

  constructor(private renderer: Renderer, private decals: Container[], private additive: Container[]) {
    for (let k = 0; k < 3; k++) this.ripple.push(this.bake(FRAME, (g) => {
      const r = artRng(700 + k);
      for (let i = 0; i < 3; i++) {
        const [x, y] = uv(0.15 + r() * 0.7, 0.15 + r() * 0.7);
        g.moveTo(x - 9, y).quadraticCurveTo(x - 4.5, y - 2.2, x, y).quadraticCurveTo(x + 4.5, y + 2.2, x + 9, y).stroke({ width: 1.1, color: 0xffffff, alpha: 0.7 });
      }
    }));
    SIDES.forEach((side) => this.foam.push(this.bake(FRAME, (g) => {
      const r = artRng(720 + side.charCodeAt(0));
      for (let i = 0; i < 3; i++) {
        const a = 0.03 + i * 0.045, b = a + 0.05;
        const pts = side === 'N' ? [0, a, 1, a, 1, b, 0, b] : side === 'S' ? [0, 1 - a, 1, 1 - a, 1, 1 - b, 0, 1 - b]
          : side === 'W' ? [a, 0, b, 0, b, 1, a, 1] : [1 - a, 0, 1 - b, 0, 1 - b, 1, 1 - a, 1];
        g.poly(uvPoly(pts)).fill({ color: 0xffffff, alpha: 0.42 - i * 0.12 });
      }
      for (let i = 0; i < 6; i++) {
        const s = r(), d = 0.02 + r() * 0.1;
        const [x, y] = side === 'N' ? uv(s, d) : side === 'S' ? uv(s, 1 - d) : side === 'W' ? uv(d, s) : uv(1 - d, s);
        g.ellipse(x, y, 2 + r() * 2, 1 + r()).fill({ color: 0xffffff, alpha: 0.55 });
      }
    })));
    for (let k = 0; k < 2; k++) this.ice.push(this.bake(FRAME, (g) => {
      const r = artRng(740 + k);
      g.poly(uvPoly([0, 0, 1, 0, 1, 1, 0, 1])).fill({ color: 0xd6e7f0, alpha: 0.86 });
      for (let i = 0; i < 3; i++) g.poly(uvPoly([0.1 + r() * 0.5, 0.1 + r() * 0.5, 0.5 + r() * 0.4, 0.2 + r() * 0.3, 0.6 + r() * 0.3, 0.6 + r() * 0.3])).fill({ color: 0xffffff, alpha: 0.18 });
      let u = 0.1 + r() * 0.3, v = 0.2 + r() * 0.5;
      g.moveTo(...uv(u, v));
      for (let i = 0; i < 5; i++) { u = Math.min(0.95, u + 0.12 + r() * 0.08); v = Math.max(0.05, Math.min(0.95, v + (r() - 0.5) * 0.3)); g.lineTo(...uv(u, v)); }
      g.stroke({ width: 0.9, color: 0x8fa9b8, alpha: 0.8 });
    }));
    this.glint = this.bake(new Rectangle(-9, -4, 18, 8), (g) => {
      for (let i = 0; i < 4; i++) g.ellipse(0, 0, 8 - i * 2, 3 - i * 0.6).fill({ color: 0xffffff, alpha: 0.25 });
    });
    this.under = decals.map(() => []);
    this.over = additive.map(() => []);
    this.used = decals.map(() => 0);
    this.usedOver = additive.map(() => 0);
  }

  private bake(frame: Rectangle, draw: (g: Graphics) => void): Tex {
    const g = new Graphics();
    draw(g);
    const texture = this.renderer.generateTexture({ target: g, frame, resolution: 2, antialias: true });
    g.destroy();
    return { texture, ox: frame.x, oy: frame.y };
  }

  private put(over: boolean, z: number, e: Tex, x: number, y: number, alpha: number): Sprite {
    const pools = over ? this.over : this.under;
    const used = over ? this.usedOver : this.used;
    let s = pools[z]![used[z]!];
    if (!s) {
      s = new Sprite(e.texture);
      if (over) s.blendMode = 'add';
      pools[z]!.push(s);
      (over ? this.additive : this.decals)[z]!.addChild(s);
    }
    used[z]!++;
    s.texture = e.texture;
    s.visible = true;
    s.position.set(x + e.ox, y + e.oy);
    s.alpha = alpha;
    return s;
  }

  update(sim: Simulation, dt: number, v: { water: readonly TileSpot[]; cut: Cutaway; angle: ViewAngle; ambient: number }): void {
    this.t += dt;
    this.used.fill(0);
    this.usedOver.fill(0);
    const s = sim.state;
    const frozen = isWaterFrozen(outdoorTemperature(s.env, s.clock));
    const glintK = 0.25 + 0.75 * Math.min(1, Math.max(0, (v.ambient - 0.2) / 0.6));
    for (const w of v.water) {
      if (w.z > v.cut.level) continue;
      const p = worldToScreen(w.u, w.v, w.z);
      const seed = w.x * 13 + w.y * 7;
      let shore = 0;
      DIRS.forEach(([dx, dy], i) => {
        const f = s.world.get('floorId', w.x + dx, w.y + dy, w.z);
        if (f !== FloorMat.WATER && f !== FloorMat.BRIDGE) shore |= 1 << i;
      });
      shore = rotateMask(shore, v.angle);
      if (frozen) {
        this.put(false, w.z, this.ice[(w.x + w.y) & 1]!, p.x, p.y, 1);
        continue;
      }
      const ripple = this.ripple[Math.abs(seed) % 3]!;
      this.put(false, w.z, ripple, p.x + Math.sin(this.t * 0.4 + seed) * 2, p.y, (w.k > 0 ? 0.55 : 0.3) * shimmer(this.t, seed));
      for (let i = 0; i < 4; i++) if (shore & (1 << i)) this.put(false, w.z, this.foam[i]!, p.x, p.y, foamPulse(this.t, w.x, w.y) * (w.k > 0 ? 1 : 0.5));
      if (w.k > 0) {
        const ga = glintAlpha(this.t, seed) * glintK;
        if (ga > 0.02) {
          const r = Math.abs(Math.sin(seed * 12.9898)) ;
          this.put(true, w.z, this.glint, p.x + (r - 0.5) * 30, p.y + 8 + r * 14, ga);
        }
      }
    }
    for (let z = 0; z < this.under.length; z++) for (let i = this.used[z]!; i < this.under[z]!.length; i++) this.under[z]![i]!.visible = false;
    for (let z = 0; z < this.over.length; z++) for (let i = this.usedOver[z]!; i < this.over[z]!.length; i++) this.over[z]![i]!.visible = false;
  }

  destroy(): void {
    for (const s of [...this.under.flat(), ...this.over.flat()]) s.destroy();
    for (const e of [...this.ripple, ...this.foam, ...this.ice, this.glint]) e.texture.destroy(true);
  }
}
