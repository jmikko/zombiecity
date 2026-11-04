import { Container, Graphics, Rectangle, type Renderer, type Texture } from 'pixi.js';
import { SeenState, TileFlags } from '../../core/types';
import { worldToScreen } from '../../core/iso_math';
import { FloorMat } from '../../data/materials';
import type { Simulation } from '../../sim/sim_loop';
import { COVER_LEAVES, COVER_VARIANTS, groundCoverOf } from '../art/flora';
import { artRng } from '../art/variants';
import type { TexEntry } from '../textures';
import { SpritePool } from '../sprite_pool';
import { forEachInView, type ViewRect } from '../tile_scan';
import type { Cutaway } from '../cutaway';
import { tileToCamera, worldToRotatedScreen, type ViewAngle } from '../view_rotation';
import { puddleAt, stepWetness, wetDarkening, groundWeather, RippleField, PUDDLE_VARIANTS, type RippleSite } from './wet_ground';

/**
 * Rain-soaked ground in each storey's decal layer (under the light map, so it is
 * lit like the floor): darkened hard surfaces, hashed puddles that grow with rain
 * duration and dry afterwards, and expanding ripples on visible puddles.
 * Rebuilt with the tile layer or when wetness changes a step; ripples per frame.
 */
const NATURAL = new Set<number>([FloorMat.GRASS, FloorMat.FOREST, FloorMat.DIRT, FloorMat.FIELD, FloorMat.PLOWED]);
const FOG_TINT = 0x8a9098;
/** Game seconds of wetting per real second while previewing weather (F4). */
const PREVIEW_RATE = 1500;

export interface WetView { rect: ViewRect; cut: Cutaway; tileVersion: number; angle: ViewAngle; phase: number; }

export class WetLayer {
  private sheen: SpritePool[] = [];
  private puddles: SpritePool[] = [];
  private rings: SpritePool[] = [];
  private sheenTex: TexEntry;
  private puddleTex: TexEntry[] = [];
  private ringTex: TexEntry;
  private ripples = new RippleField();
  private sites: RippleSite[] = [];
  private sig = '';
  private lastClock = -1;
  private textures: Texture[] = [];
  wet = 0;

  constructor(renderer: Renderer, decals: Container[]) {
    for (const d of decals) {
      const root = new Container();
      const [a, b, c] = [new Container(), new Container(), new Container()];
      root.addChild(a, b, c);
      d.addChildAt(root, 0);
      this.sheen.push(new SpritePool(a));
      this.puddles.push(new SpritePool(b));
      this.rings.push(new SpritePool(c));
    }
    const bake = (frame: Rectangle, draw: (g: Graphics) => void): TexEntry => {
      const g = new Graphics();
      draw(g);
      const texture = renderer.generateTexture({ target: g, frame, resolution: 2, antialias: true });
      g.destroy();
      this.textures.push(texture);
      return { texture, ox: frame.x, oy: frame.y };
    };
    this.sheenTex = bake(new Rectangle(-32, 0, 64, 32), (g) => g.poly([0, 0, 32, 16, 0, 32, -32, 16]).fill(0x0a1018));
    for (let k = 0; k < PUDDLE_VARIANTS; k++) {
      this.puddleTex.push(bake(new Rectangle(-24, -12, 48, 24), (g) => {
        const r = artRng(k * 17 + 3);
        const blobs = Array.from({ length: 3 + (k % 2) }, () => [(r() - 0.5) * 16, (r() - 0.5) * 6, 8 + r() * 6, 4 + r() * 3] as const);
        // Wet rim, shallow water body, then the sky reflected in it (lighter toward the far edge).
        for (const [x, y, rx, ry] of blobs) g.ellipse(x, y, rx + 1.4, ry + 0.9).fill({ color: 0x1e262e, alpha: 0.22 });
        for (const [x, y, rx, ry] of blobs) g.ellipse(x, y, rx, ry).fill({ color: 0x4a5a6a, alpha: 0.5 });
        for (const [x, y, rx, ry] of blobs) g.ellipse(x, y - ry * 0.25, rx * 0.8, ry * 0.55).fill({ color: 0x7a8ea2, alpha: 0.32 });
        const [x, y, rx, ry] = blobs[0]!;
        g.ellipse(x - rx * 0.2, y - ry * 0.4, rx * 0.5, ry * 0.16).fill({ color: 0xd2deea, alpha: 0.4 });
      }));
    }
    this.ringTex = bake(new Rectangle(-8, -4, 16, 8), (g) => g.ellipse(0, 0, 7, 3.4).stroke({ width: 0.9, color: 0xc8d8e8, alpha: 0.9 }));
  }

  /** `rain` = outdoor rain reaching the ground (0 while snowing); `preview` = F4 weather preview active. */
  update(sim: Simulation, dt: number, v: WetView, rain: number, preview: boolean): void {
    const now = sim.state.clock.totalSeconds;
    const dGame = preview ? dt * PREVIEW_RATE : this.lastClock < 0 || now < this.lastClock || now - this.lastClock > 6 * 3600 ? 0 : now - this.lastClock;
    if (this.lastClock < 0 || now < this.lastClock) this.wet = 0;
    this.lastClock = now;
    this.wet = stepWetness(this.wet, rain, dGame);
    groundWeather.wet = this.wet;
    groundWeather.rain = rain;
    const sig = this.wet < 0.01 ? 'dry' : `${v.tileVersion}|${v.angle}|${v.cut.level}|${v.phase}|${Math.round(this.wet * 24)}`;
    if (sig !== this.sig) {
      this.sig = sig;
      this.rebuild(sim, v);
    }
    this.ripples.step(Math.min(dt, 0.05), rain, this.sites, Math.random);
    for (const p of this.rings) p.begin();
    for (const r of this.ripples.list) {
      const pool = this.rings[r.z];
      if (!pool) continue;
      const p = worldToRotatedScreen(r.x, r.y, r.z, v.angle);
      const k = r.age / r.life;
      const s = pool.put(this.ringTex, p.x, p.y, 0xffffff, (1 - k) * 0.55, 0);
      pool.shapeLast();
      s.position.set(p.x, p.y);
      s.anchor.set(0.5);
      s.scale.set((0.25 + k) * r.size);
    }
    for (const p of this.rings) p.end();
  }

  private rebuild(sim: Simulation, v: WetView): void {
    for (const p of [...this.sheen, ...this.puddles]) p.begin();
    this.sites = [];
    const w = sim.state.world;
    if (this.wet >= 0.01) {
      for (let z = 0; z <= Math.min(v.cut.level, this.sheen.length - 1); z++) {
        forEachInView(w, v.rect, z, (x, y) => this.tile(sim, v, x, y, z), v.angle);
      }
    }
    for (const p of [...this.sheen, ...this.puddles]) p.end();
  }

  private tile(sim: Simulation, v: WetView, x: number, y: number, z: number): void {
    const w = sim.state.world;
    const f = w.flags(x, y, z);
    if (!(f & TileFlags.SOLID_FLOOR) || (f & (TileFlags.INTERIOR_TILE | TileFlags.ROOF | TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN))) return;
    if (w.flags(x, y, z + 1) & (TileFlags.SOLID_FLOOR | TileFlags.ROOF)) return; // sheltered
    const seen = w.seen(x, y, z);
    if (seen === SeenState.UNSEEN) return;
    const id = w.get('floorId', x, y, z);
    const cover = groundCoverOf(v.phase, NATURAL.has(id), x, y, id === FloorMat.ASPHALT || id === FloorMat.ROAD_LINE);
    if (cover >= 0 && Math.floor(cover / COVER_VARIANTS) !== COVER_LEAVES) return; // snow lies here
    const fog = seen === SeenState.FOG;
    const dark = wetDarkening(id) * this.wet;
    if (dark > 0.01) {
      const cam = tileToCamera(x, y, v.angle);
      const p = worldToScreen(cam.u, cam.v, z);
      this.sheen[z]!.put(this.sheenTex, p.x, p.y, 0xffffff, dark, 0);
    }
    const pd = puddleAt(x, y, id, this.wet);
    if (!pd || w.get('furnitureId', x, y, z) > 0) return;
    const wx = x + 0.5 + pd.ox;
    const wy = y + 0.5 + pd.oy;
    const p = worldToRotatedScreen(wx, wy, z, v.angle);
    const pool = this.puddles[z]!;
    const scale = 0.45 + 0.55 * pd.size;
    const s = pool.put(this.puddleTex[pd.variant]!, p.x, p.y, fog ? FOG_TINT : 0xffffff, 0.35 + 0.65 * pd.size, 0);
    pool.shapeLast();
    s.position.set(p.x, p.y);
    s.anchor.set(0.5);
    s.scale.set(scale);
    if (!fog) this.sites.push({ x: wx, y: wy, z, r: 0.22 * scale });
  }

  /** New world (load / new game): forget wetness and ripples. */
  reset(): void {
    this.wet = 0;
    this.lastClock = -1;
    this.sig = '';
    this.ripples.clear();
  }

  destroy(): void {
    for (const p of [...this.sheen, ...this.puddles, ...this.rings]) p.destroy();
    for (const t of this.textures) t.destroy(true);
  }
}
