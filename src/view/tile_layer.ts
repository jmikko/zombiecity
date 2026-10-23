import { Sprite, type Container } from 'pixi.js';
import { SeenState, TileFlags } from '../core/types';
import { worldToScreen } from '../core/iso_math';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { edgeStructure, barricadeHp, EDGE_MASKS } from '../sim/world/tile_flags';
import { plankCount } from '../sim/world/construction';
import { stairProgress, findRunAt, type StairRun } from '../sim/world/stairs';
import { WallMat } from '../data/materials';
import { BEAM_CONE_DEG, BEAM_RANGE } from '../sim/entities/rest_and_light';
import type { TextureBank, TexEntry, WallState } from './textures';
import { floorVariantCount, roofPalette, roofShape, variantOf, type RoofShape } from './art/variants';
import { ROOF_PALETTES } from './art/roof_art';
import { visibilityOf, tintFor, variantFor, bestSeen, type TileVisibility } from './lighting_mask';
import { isCut, isLowWall, occludesViewer, FADE_ALPHA, type Cutaway } from './cutaway';
import { depthFloor, depthStairs, depthWall, depthPlanks, depthFurniture } from './depth_sorter';

/** Pooled sprites for static architecture inside the camera window. */

export interface TileView {
  cut: Cutaway;
  ambient: number;
  /** World-pixel rectangle that must be covered (camera viewport + margin). */
  minSX: number; maxSX: number; minSY: number; maxSY: number;
  /** Flashlight beam (eye position, unit facing), or null when off. */
  beam: { x: number; y: number; z: number; fx: number; fy: number } | null;
}

const BEAM_COS = Math.cos(((BEAM_CONE_DEG / 2) * Math.PI) / 180);
const BEAM_TINT = 0xffeed2;

/** Is the tile centre inside the flashlight cone? */
function inBeam(v: TileView, x: number, y: number, z: number): boolean {
  const b = v.beam;
  if (!b || b.z !== z) return false;
  const dx = x + 0.5 - b.x;
  const dy = y + 0.5 - b.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d > BEAM_RANGE) return false;
  return d < 1 || (dx * b.fx + dy * b.fy) / d >= BEAM_COS;
}

export class TileLayer {
  private pool: Sprite[] = [];
  private used = 0;

  constructor(private scene: Container, private bank: TextureBank) {}

  private sprite(key: string | TexEntry, x: number, y: number, z: number, tint: number, alpha: number, zIndex: number): void {
    const e = typeof key === 'string' ? this.bank.get(key) : key;
    if (!e) return;
    let s = this.pool[this.used];
    if (!s) {
      s = new Sprite(e.texture);
      s.roundPixels = true;
      this.pool.push(s);
      this.scene.addChild(s);
    }
    this.used++;
    const p = worldToScreen(x, y, z);
    s.texture = e.texture;
    s.x = p.x + e.ox;
    s.y = p.y + e.oy;
    s.tint = tint;
    s.alpha = alpha;
    s.zIndex = zIndex;
    s.visible = true;
  }

  private discovered = new Set<number>();
  private inView = new Set<number>();

  /** Visit every tile of level z whose projection may intersect the viewport. */
  private forEachInView(world: WorldGrid, v: TileView, z: number, fn: (x: number, y: number) => void): void {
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
  private scanBuildings(world: WorldGrid, v: TileView): void {
    this.discovered.clear();
    this.inView.clear();
    for (let z = 0; z <= v.cut.level; z++) {
      this.forEachInView(world, v, z, (x, y) => {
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
  private aboveVisibility(world: WorldGrid, x: number, y: number, z: number, nx = x, ny = y): TileVisibility {
    const b = world.get('buildingId', x, y, z) || world.get('buildingId', nx, ny, z);
    if (b === 0) return 'UNSEEN';
    return this.inView.has(b) ? 'ABOVE' : this.discovered.has(b) ? 'FOG' : 'UNSEEN';
  }

  private roofs = new Map<number, RoofShape>();
  private roofWorld: WorldGrid | null = null;

  /** Hip-roof shape of a roof tile, from the contiguous roof run lengths (cached; roofs never change). */
  private roofAt(world: WorldGrid, x: number, y: number, z: number): RoofShape {
    if (this.roofWorld !== world) { this.roofs.clear(); this.roofWorld = world; }
    const i = world.index(x, y, z);
    let r = this.roofs.get(i);
    if (!r) {
      const run = (dx: number, dy: number): number => {
        let n = 0;
        while (n < 8 && world.has(x + dx * (n + 1), y + dy * (n + 1), z, TileFlags.ROOF)) n++;
        return n;
      };
      r = roofShape(run(-1, 0), run(1, 0), run(0, -1), run(0, 1));
      this.roofs.set(i, r);
    }
    return r;
  }

  /** Ambient-occlusion strips where a solid edge borders this floor tile. */
  private occlusion(world: WorldGrid, x: number, y: number, z: number, zIndex: number): void {
    const solid = (ex: number, ey: number, edge: 'N' | 'W'): boolean => {
      const s = edgeStructure(world, ex, ey, z, edge);
      return s !== 'NONE' && world.get(edge === 'N' ? 'northId' : 'westId', ex, ey, z) !== WallMat.RAILING;
    };
    if (solid(x, y, 'N')) this.sprite('ao:N', x, y, z, 0xffffff, 1, zIndex);
    if (solid(x, y, 'W')) this.sprite('ao:W', x, y, z, 0xffffff, 1, zIndex);
    if (solid(x, y + 1, 'N')) this.sprite('ao:S', x, y, z, 0xffffff, 1, zIndex);
    if (solid(x + 1, y, 'W')) this.sprite('ao:E', x, y, z, 0xffffff, 1, zIndex);
  }

  rebuild(world: WorldGrid, v: TileView): void {
    this.used = 0;
    this.scanBuildings(world, v);
    for (let z = 0; z < world.levels; z++) {
      this.forEachInView(world, v, z, (x, y) => this.tile(world, v, x, y, z, z > v.cut.level));
    }
    for (let i = this.used; i < this.pool.length; i++) (this.pool[i] as Sprite).visible = false;
  }

  private tile(world: WorldGrid, v: TileView, x: number, y: number, z: number, above: boolean): void {
    const c = v.cut;
    const f = world.flags(x, y, z);
    if (f === 0) return;
    const interior = (f & TileFlags.INTERIOR_TILE) !== 0;
    const seen = world.seen(x, y, z);
    const ownCut = above && isCut(world, c, x, y, z);
    const vis = above ? this.aboveVisibility(world, x, y, z) : visibilityOf(seen, false);
    const fade = (isWall: boolean): number => (occludesViewer(c, x, y, z, isWall) ? FADE_ALPHA : 1);
    if (vis === 'UNSEEN' && z > 0 && z === c.level && (f & TileFlags.SOLID_FLOOR)) {
      // Unexplored floor on the viewer's storey hides the storey below.
      this.sprite('void', x, y, z, 0xffffff, 1, depthFloor(x, y, z));
    }
    if (!ownCut && vis !== 'UNSEEN') {
      const tint = vis === 'VISIBLE' && inBeam(v, x, y, z) ? BEAM_TINT : tintFor(vis, v.ambient, interior);
      const variant = variantFor(vis);
      if (f & TileFlags.STAIRS_UP) {
        const ri = findRunAt(world, x, y, z);
        const run = world.stairs[ri] as StairRun | undefined;
        const k = run ? Math.min(2, Math.max(0, Math.floor(stairProgress(run, x + 0.5, y + 0.5) * 3))) : 0;
        this.sprite(`stair:${k}:${variant}`, x, y, z, tint, fade(false), depthStairs(x, y, z));
      } else if (f & TileFlags.ROOF) {
        const pal = roofPalette(world.get('buildingId', x, y, z), ROOF_PALETTES.length);
        this.sprite(this.bank.roof(this.roofAt(world, x, y, z), pal, variant), x, y, z, tint, above ? fade(false) : 1, depthFloor(x, y, z));
      } else if (f & TileFlags.SOLID_FLOOR) {
        const id = world.get('floorId', x, y, z);
        const k = variantOf(x, y, floorVariantCount(id));
        this.sprite(`floor:${id}:${k}:${variant}`, x, y, z, tint, above ? fade(false) : 1, depthFloor(x, y, z));
        this.occlusion(world, x, y, z, depthFloor(x, y, z) + 1);
      }
      const fid = world.get('furnitureId', x, y, z);
      if (fid > 0) this.sprite(`furn:${fid}:${variant}`, x, y, z, tint, fade(true), depthFurniture(x, y, z));
    }
    this.edge(world, v, x, y, z, 'N', above, seen, fade(true));
    this.edge(world, v, x, y, z, 'W', above, seen, fade(true));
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
      ? this.aboveVisibility(world, x, y, z, nx, ny)
      : visibilityOf(bestSeen(seen, world.seen(nx, ny, z)), false);
    if (vis === 'UNSEEN') return;
    const m = EDGE_MASKS[edge];
    const f = world.flags(x, y, z);
    let st: WallState = 'solid';
    if (s === 'WINDOW') st = f & m.broken ? 'window_broken' : f & m.open ? 'window_open' : 'window';
    if (s === 'DOOR') st = f & m.broken ? 'door_broken' : f & m.open ? 'door_open' : 'door';
    const mat = world.get(edge === 'N' ? 'northId' : 'westId', x, y, z) || WallMat.SIDING;
    const interior = world.has(x, y, z, TileFlags.INTERIOR_TILE) || world.has(nx, ny, z, TileFlags.INTERIOR_TILE);
    const lit = vis === 'VISIBLE' && (inBeam(v, x, y, z) || inBeam(v, nx, ny, z));
    const tint = lit ? BEAM_TINT : tintFor(vis, v.ambient, interior);
    if (mat === WallMat.RAILING) {
      this.sprite(`rail:${edge}:${variantFor(vis)}`, x, y, z, tint, alpha, depthWall(x, y, z, edge));
      return;
    }
    // The camera sees the face toward tile (x, y): its interior finish if that tile is indoors.
    const side = world.has(x, y, z, TileFlags.INTERIOR_TILE) ? 'in' : 'out';
    if (isLowWall(world, v.cut, x, y, z, edge)) {
      const low = s === 'WINDOW' ? 'window' : s === 'DOOR' ? 'door' : 'solid';
      this.sprite(`low:${edge}:${mat}:${low}:${side}:${variantFor(vis)}`, x, y, z, tint, 1, depthWall(x, y, z, edge));
      return;
    }
    this.sprite(`wall:${edge}:${mat}:${st}:${side}:${variantFor(vis)}`, x, y, z, tint, alpha, depthWall(x, y, z, edge));
    if (barricadeHp(world, x, y, z, edge) > 0) {
      const n = Math.min(4, plankCount(world, { x, y, z, edge }));
      this.sprite(`planks:${edge}:${n}`, x, y, z, tint, alpha, depthPlanks(x, y, z));
    }
  }

  destroy(): void {
    for (const s of this.pool) s.destroy();
    this.pool = [];
  }
}
