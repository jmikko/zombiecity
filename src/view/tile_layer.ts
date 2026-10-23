import type { Container } from 'pixi.js';
import { SeenState, TileFlags } from '../core/types';
import { worldToScreen } from '../core/iso_math';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { edgeStructure, barricadeHp, EDGE_MASKS } from '../sim/world/tile_flags';
import { plankCount } from '../sim/world/construction';
import { stairProgress, findRunAt, type StairRun } from '../sim/world/stairs';
import { WallMat, isLowWall as isLowMaterial } from '../data/materials';
import { furnitureDef } from '../data/furniture_registry';
import type { TextureBank, TexEntry, WallState } from './textures';
import { visibilityOf, bestSeen, type TileVisibility } from './lighting_mask';
import { isCut, isLowWall, occludesViewer, FADE_ALPHA, type Cutaway } from './cutaway';
import { depthFloor, depthStairs, depthWall, depthPlanks, depthFurniture } from './depth_sorter';
import { floorVariantCount, roofPalette, variantOf } from './art/variants';
import { ROOF_PALETTES } from './art/roof_art';
import { SpritePool } from './sprite_pool';
import { aoCode, floorCode, furnCode, lowCode, plankCode, railCode, stairCode, wallCode } from './tex_codes';
import { BuildingScan, RoofCache, forEachInView, type ViewRect } from './tile_scan';
import { aboveLight, toTint, visibleTint, FOG_BRIGHTNESS, type LightRig } from './light/light_math';
import { shadowScreen, type ShadowBank, type Sun } from './light/shadows';
import type { LightMap } from './light/light_map';

/**
 * Pooled sprites for static architecture inside the camera window, split per
 * storey into a ground layer (floors, AO, shadows; lit by the storey's light
 * map) and a depth-sorted object layer (walls, stairs, furniture, roofs; lit
 * by per-sprite tint from the same light rig).
 */
export interface LevelNodes { ground: Container; objects: Container; light: LightMap; }

export interface TileView extends ViewRect {
  cut: Cutaway;
  rig: LightRig;
  sun: Sun;
  sunBucket: number;
}

const FOG_TINT = toTint([FOG_BRIGHTNESS, FOG_BRIGHTNESS, FOG_BRIGHTNESS]);
const N_EDGE = TileFlags.WALL_NORTH | TileFlags.WINDOW_NORTH | TileFlags.DOOR_NORTH;
const W_EDGE = TileFlags.WALL_WEST | TileFlags.WINDOW_WEST | TileFlags.DOOR_WEST;
const STATE_INDEX: Record<WallState, number> = { solid: 0, window: 1, window_open: 2, window_broken: 3, door: 4, door_open: 5, door_broken: 6 };
const Z_FLOOR = 0;
const Z_AO = 1;
const Z_SHADOW = 2;

export class TileLayer {
  private ground: SpritePool[];
  private objects: SpritePool[];
  private scan = new BuildingScan();
  private roofs = new RoofCache();
  private roofTex = new Map<number, TexEntry>();
  private roofWorld: WorldGrid | null = null;

  constructor(private levels: LevelNodes[], private bank: TextureBank, private shadows: ShadowBank) {
    this.ground = levels.map((l) => new SpritePool(l.ground));
    this.objects = levels.map((l) => new SpritePool(l.objects));
  }

  /** Sprites placed by the last rebuild (for the F2 readout). */
  get spriteCount(): number {
    return [...this.ground, ...this.objects].reduce((n, p) => n + p.size, 0);
  }

  rebuild(world: WorldGrid, v: TileView): void {
    for (const p of [...this.ground, ...this.objects]) p.begin();
    for (const l of this.levels) l.light.begin();
    this.aboveTint = toTint(aboveLight(v.rig));
    this.scan.scan(world, v, v.cut.level);
    for (let z = 0; z < Math.min(world.levels, this.levels.length); z++) {
      forEachInView(world, v, z, (x, y) => this.tile(world, v, x, y, z, z > v.cut.level));
    }
    for (const p of [...this.ground, ...this.objects]) p.end();
    for (const l of this.levels) l.light.end(v.minSX, v.minSY, v.maxSX, v.maxSY);
  }

  private aboveTint = 0;

  private tintOf(v: TileView, vis: TileVisibility, x: number, y: number, z: number, interior: boolean): number {
    if (vis === 'VISIBLE') return visibleTint(v.rig, x, y, z, interior);
    return vis === 'FOG' ? FOG_TINT : this.aboveTint;
  }

  private put(pool: SpritePool, e: TexEntry | undefined, x: number, y: number, z: number, tint: number, alpha: number, zIndex: number): void {
    if (!e) return;
    const p = worldToScreen(x, y, z);
    pool.put(e, p.x, p.y, tint, alpha, zIndex);
  }

  /** One ambient-occlusion sprite per floor tile: a baked mask of its solid (non-railing) sides. */
  private occlusion(world: WorldGrid, f: number, x: number, y: number, z: number, alpha: number): void {
    const solid = (fl: number, mask: number, wall: number, ex: number, ey: number, field: 'northId' | 'westId'): boolean =>
      (fl & mask) !== 0 && !((fl & wall) !== 0 && isLowMaterial(world.get(field, ex, ey, z)));
    const m = (solid(f, N_EDGE, TileFlags.WALL_NORTH, x, y, 'northId') ? 1 : 0)
      | (solid(f, W_EDGE, TileFlags.WALL_WEST, x, y, 'westId') ? 2 : 0)
      | (solid(world.flags(x, y + 1, z), N_EDGE, TileFlags.WALL_NORTH, x, y + 1, 'northId') ? 4 : 0)
      | (solid(world.flags(x + 1, y, z), W_EDGE, TileFlags.WALL_WEST, x + 1, y, 'westId') ? 8 : 0);
    if (m) this.put(this.ground[z]!, this.bank.at(aoCode(m)), x, y, z, 0xffffff, alpha, Z_AO);
  }

  /** Roof texture for a tile (shape + palette resolved once per tile and tone). */
  private roofAt(world: WorldGrid, x: number, y: number, z: number, t: number): TexEntry {
    if (this.roofWorld !== world) { this.roofTex.clear(); this.roofWorld = world; }
    const key = world.index(x, y, z) * 2 + t;
    let e = this.roofTex.get(key);
    if (!e) {
      const pal = roofPalette(world.get('buildingId', x, y, z), ROOF_PALETTES.length);
      e = this.bank.roof(this.roofs.at(world, x, y, z), pal, t === 1 ? 'fog' : 'normal');
      this.roofTex.set(key, e);
    }
    return e;
  }

  private tile(world: WorldGrid, v: TileView, x: number, y: number, z: number, above: boolean): void {
    const c = v.cut;
    const f = world.flags(x, y, z);
    if (f === 0) return;
    const G = this.ground[z]!;
    const O = this.objects[z]!;
    const interior = (f & TileFlags.INTERIOR_TILE) !== 0;
    const seen = world.seen(x, y, z);
    const ownCut = above && isCut(world, c, x, y, z);
    const vis = above ? this.scan.above(world, x, y, z) : visibilityOf(seen, false);
    const fade = (isWall: boolean): number => (occludesViewer(c, x, y, z, isWall) ? FADE_ALPHA : 1);
    if (vis === 'UNSEEN' && z > 0 && z === c.level && (f & TileFlags.SOLID_FLOOR)) {
      // Unexplored floor on the viewer's storey hides the storey below.
      this.put(G, this.bank.get('void'), x, y, z, 0xffffff, 1, Z_FLOOR);
    }
    if (!ownCut && vis !== 'UNSEEN') {
      const tint = this.tintOf(v, vis, x + 0.5, y + 0.5, z, interior);
      const t = vis === 'FOG' ? 1 : 0;
      if (f & TileFlags.STAIRS_UP) {
        const run = world.stairs[findRunAt(world, x, y, z)] as StairRun | undefined;
        const k = run ? Math.min(2, Math.max(0, Math.floor(stairProgress(run, x + 0.5, y + 0.5) * 3))) : 0;
        this.put(O, this.bank.at(stairCode(k, t)), x, y, z, tint, fade(false), depthStairs(x, y, z));
      } else if (f & TileFlags.ROOF) {
        this.put(O, this.roofAt(world, x, y, z, t), x, y, z, tint, above ? fade(false) : 1, depthFloor(x, y, z));
      } else if (f & TileFlags.SOLID_FLOOR) {
        const id = world.get('floorId', x, y, z);
        const e = this.bank.at(floorCode(id, variantOf(x, y, floorVariantCount(id)), t));
        const alpha = above ? fade(false) : 1;
        if (alpha < 1) {
          this.put(G, e, x, y, z, tint, alpha, Z_FLOOR);
        } else {
          // Lit by the storey's soft light map instead of a per-tile tint.
          this.put(G, e, x, y, z, 0xffffff, 1, Z_FLOOR);
          const p = worldToScreen(x, y, z);
          this.levels[z]!.light.add(p.x, p.y, tint);
        }
        this.occlusion(world, f, x, y, z, alpha);
      }
      const fid = world.get('furnitureId', x, y, z);
      if (fid > 0) {
        this.put(O, this.bank.at(furnCode(fid, t)), x, y, z, tint, fade(true), depthFurniture(x, y, z));
        const def = v.sun.alpha > 0 ? furnitureDef(fid) : undefined;
        if (def?.outdoor) this.blobShadow(v, x, y, z, def.height / 40);
      }
    }
    if (f & N_EDGE) this.edge(world, v, x, y, z, 'N', above, seen, fade(true));
    if (f & W_EDGE) this.edge(world, v, x, y, z, 'W', above, seen, fade(true));
  }

  /** Soft shadow stretched along the sun for outdoor furniture. */
  private blobShadow(v: TileView, x: number, y: number, z: number, heightTiles: number): void {
    const L = v.sun.len * heightTiles;
    const c = worldToScreen(x + 0.5 + v.sun.dx * L * 0.5, y + 0.5 + v.sun.dy * L * 0.5, z);
    const pool = this.ground[z]!;
    const s = pool.put(this.shadows.blob, c.x, c.y, 0xffffff, v.sun.alpha * 2.2, Z_SHADOW);
    pool.shapeLast();
    const d = shadowScreen(v.sun, L);
    s.x = c.x;
    s.y = c.y;
    s.anchor.set(0.5);
    s.rotation = Math.atan2(d.y, d.x);
    s.scale.set((Math.hypot(d.x, d.y) + 44) / 64, 0.9);
  }

  /** Projected wall shadow onto the outdoor tile on the far side from the sun. */
  private wallShadow(world: WorldGrid, v: TileView, x: number, y: number, z: number, edge: 'N' | 'W'): void {
    const s = v.sun;
    const d = edge === 'N' ? s.dy : s.dx;
    if (Math.abs(d) < 0.05) return;
    const rx = edge === 'W' && d < 0 ? x - 1 : x;
    const ry = edge === 'N' && d < 0 ? y - 1 : y;
    const rf = world.flags(rx, ry, z);
    if (!(rf & TileFlags.SOLID_FLOOR) || (rf & TileFlags.INTERIOR_TILE) || world.seen(rx, ry, z) === SeenState.UNSEEN) return;
    this.put(this.ground[z]!, this.shadows.wall(edge, s, v.sunBucket), x, y, z, 0xffffff, s.alpha, Z_SHADOW);
  }

  private edge(
    world: WorldGrid, v: TileView, x: number, y: number, z: number, edge: 'N' | 'W', above: boolean, seen: SeenState, alpha: number,
  ): void {
    const s = edgeStructure(world, x, y, z, edge);
    if (s === 'NONE') return;
    const nx = edge === 'W' ? x - 1 : x;
    const ny = edge === 'N' ? y - 1 : y;
    if (above && isCut(world, v.cut, x, y, z, nx, ny)) return;
    const vis: TileVisibility = above
      ? this.scan.above(world, x, y, z, nx, ny)
      : visibilityOf(bestSeen(seen, world.seen(nx, ny, z)), false);
    if (vis === 'UNSEEN') return;
    const O = this.objects[z]!;
    const m = EDGE_MASKS[edge];
    const f = world.flags(x, y, z);
    let st: WallState = 'solid';
    if (s === 'WINDOW') st = f & m.broken ? 'window_broken' : f & m.open ? 'window_open' : 'window';
    if (s === 'DOOR') st = f & m.broken ? 'door_broken' : f & m.open ? 'door_open' : 'door';
    const mat = world.get(edge === 'N' ? 'northId' : 'westId', x, y, z) || WallMat.SIDING;
    const interior = (f & TileFlags.INTERIOR_TILE) !== 0 || world.has(nx, ny, z, TileFlags.INTERIOR_TILE);
    const tint = this.tintOf(v, vis, edge === 'N' ? x + 0.5 : x, edge === 'N' ? y : y + 0.5, z, interior);
    const t = vis === 'FOG' ? 1 : 0;
    if (isLowMaterial(mat)) {
      this.put(O, this.bank.at(railCode(edge, mat, t)), x, y, z, tint, alpha, depthWall(x, y, z, edge));
      return;
    }
    // The camera sees the face toward tile (x, y): its interior finish if that tile is indoors.
    const side = (f & TileFlags.INTERIOR_TILE) !== 0 ? 1 : 0;
    if (isLowWall(world, v.cut, x, y, z, edge)) {
      const low = s === 'WINDOW' ? 1 : s === 'DOOR' ? 2 : 0;
      this.put(O, this.bank.at(lowCode(edge, mat, low, side, t)), x, y, z, tint, 1, depthWall(x, y, z, edge));
      return;
    }
    this.put(O, this.bank.at(wallCode(edge, mat, STATE_INDEX[st], side, t)), x, y, z, tint, alpha, depthWall(x, y, z, edge));
    if (v.sun.alpha > 0 && !above) this.wallShadow(world, v, x, y, z, edge);
    if (barricadeHp(world, x, y, z, edge) > 0) {
      const n = Math.min(4, plankCount(world, { x, y, z, edge }));
      this.put(O, this.bank.at(plankCode(edge, n)), x, y, z, tint, alpha, depthPlanks(x, y, z));
    }
  }

  destroy(): void {
    for (const p of [...this.ground, ...this.objects]) p.destroy();
  }
}
