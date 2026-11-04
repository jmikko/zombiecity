import type { Container } from 'pixi.js';
import { SeenState, TileFlags } from '../core/types';
import { worldToScreen } from '../core/iso_math';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { edgeStructure, barricadeHp, EDGE_MASKS } from '../sim/world/tile_flags';
import { plankCount } from '../sim/world/construction';
import { stairProgress, findRunAt, type StairRun } from '../sim/world/stairs';
import { WallMat, FloorMat, isLowWall as isLowMaterial } from '../data/materials';
import { furnitureByKey, furnitureDef } from '../data/furniture_registry';
import { BUSH_HEIGHT, COVER_VARIANTS, bushVariantOf, groundCoverOf, treeHalfWidthPx, treeHeightPx, treeVariantOf } from './art/flora';
import type { TextureBank, TexEntry, WallState } from './textures';
import { visibilityOf, bestSeen, type TileVisibility } from './lighting_mask';
import { isCut, isLowWall, occludesViewer, tallOccludes, FADE_ALPHA, CUTAWAY_DOOR_ALPHA, type Cutaway } from './cutaway';
import { depthFloor, depthStairs, depthWall, depthPlanks, depthFurniture } from './depth_sorter';
import { floorVariantCount, roofPalette, variantOf } from './art/variants';
import { roadLineVariant, stairAlpha, sunPool } from './tile_rules';
import { ROOF_PALETTES } from './art/roof_art';
import { SpritePool } from './sprite_pool';
import { putBulletHoles, type BulletHoles } from './wall_holes';
import { mulTint, wallMarkOf, type GraffitiWorld } from './wall_marks';
import { aoCode, coverCode, floorCode, furnCode, glowCode, lowCode, plankCode, railCode, stairCode, wallCode, wellCode } from './tex_codes';
import { BuildingScan, RoofCache, forEachInView, type ViewRect } from './tile_scan';
import { aboveLight, sunlitTint, toTint, visibleTint, FOG_BRIGHTNESS, type LightRig } from './light/light_math';
import { shadowScreen, type ShadowBank, type Sun } from './light/shadows';
import type { LightMap } from './light/light_map';
import { rotateEdge, tileToCamera, rotateVector, vehicleAngle, stairCameraDir, STAIR_DIR_INDEX, type ViewAngle } from './view_rotation';

export interface LevelNodes { ground: Container; objects: Container; light: LightMap; }

export interface TileView extends ViewRect {
  cut: Cutaway;
  rig: LightRig;
  sun: Sun;
  sunBucket: number;
  angle: ViewAngle;
  /** Half-season (see art/flora.seasonPhase) for tree and bush foliage. */
  phase: number;
  /** Does the building on this tile have power (lamps lit)? Only asked at night. */
  powered: (x: number, y: number, z: number) => boolean;
  holes?: BulletHoles;
  marks?: GraffitiWorld;   // facts behind wall graffiti (absent = no graffiti)
}

const TREE_FADE_ALPHA = 0.32;

const FOG_TINT = toTint([FOG_BRIGHTNESS * 0.92, FOG_BRIGHTNESS * 1.04, FOG_BRIGHTNESS * 1.18]);
const N_EDGE = TileFlags.WALL_NORTH | TileFlags.WINDOW_NORTH | TileFlags.DOOR_NORTH;
const W_EDGE = TileFlags.WALL_WEST | TileFlags.WINDOW_WEST | TileFlags.DOOR_WEST;
const STATE_INDEX: Record<WallState, number> = { solid: 0, window: 1, window_open: 2, window_broken: 3, door: 4, door_open: 5, door_broken: 6 };
const Z_FLOOR = 0, Z_COVER = 0.5;
const NATURAL_GROUND = new Set<number>([FloorMat.GRASS, FloorMat.FOREST, FloorMat.DIRT, FloorMat.FIELD, FloorMat.PLOWED]);
const Z_AO = 1, Z_SHADOW = 2;

export class TileLayer {
  private ground: SpritePool[];
  private objects: SpritePool[];
  readonly scan = new BuildingScan();
  readonly roofs = new RoofCache();
  private roofTex = new Map<number, TexEntry>();
  private roofWorld: WorldGrid | null = null;
  private aboveTint = 0;
  private readonly treeId = furnitureByKey('TREE').id;
  private readonly bushId = furnitureByKey('BUSH').id;
  private readonly barrelId = furnitureByKey('RAIN_BARREL').id;

  constructor(private levels: LevelNodes[], private bank: TextureBank, private shadows: ShadowBank) {
    this.ground = levels.map((l) => new SpritePool(l.ground));
    this.objects = levels.map((l) => new SpritePool(l.objects));
  }

  get spriteCount(): number {
    return [...this.ground, ...this.objects].reduce((n, p) => n + p.size, 0);
  }

  rebuild(world: WorldGrid, v: TileView): void {
    for (const p of [...this.ground, ...this.objects]) p.begin();
    for (const l of this.levels) l.light.begin();
    this.aboveTint = toTint(aboveLight(v.rig));
    this.scan.scan(world, v, v.cut.level, v.angle);
    for (let z = 0; z < Math.min(world.levels, this.levels.length); z++) {
      forEachInView(world, v, z, (x, y) => this.tile(world, v, x, y, z, z > v.cut.level), v.angle);
    }
    for (const p of [...this.ground, ...this.objects]) p.end();
    for (const l of this.levels) l.light.end(v.minSX, v.minSY, v.maxSX, v.maxSY);
  }

  private tintOf(v: TileView, vis: TileVisibility, x: number, y: number, z: number, interior: boolean, lamp = false): number {
    if (vis === 'VISIBLE') return visibleTint(v.rig, x, y, z, interior, lamp);
    return vis === 'FOG' ? FOG_TINT : this.aboveTint;
  }

  private put(pool: SpritePool, e: TexEntry | undefined, u: number, v: number, z: number, tint: number, alpha: number, zIndex: number): void {
    if (!e) return;
    const p = worldToScreen(u, v, z);
    pool.put(e, p.x, p.y, tint, alpha, zIndex);
  }

  private occlusion(world: WorldGrid, f: number, x: number, y: number, u: number, v: number, z: number, alpha: number, angle: ViewAngle): void {
    const solid = (fl: number, mask: number, wall: number, ex: number, ey: number, field: 'northId' | 'westId'): boolean =>
      (fl & mask) !== 0 && !((fl & wall) !== 0 && isLowMaterial(world.get(field, ex, ey, z)));
    let m = (solid(f, N_EDGE, TileFlags.WALL_NORTH, x, y, 'northId') ? 1 : 0)
      | (solid(f, W_EDGE, TileFlags.WALL_WEST, x, y, 'westId') ? 2 : 0)
      | (solid(world.flags(x, y + 1, z), N_EDGE, TileFlags.WALL_NORTH, x, y + 1, 'northId') ? 4 : 0)
      | (solid(world.flags(x + 1, y, z), W_EDGE, TileFlags.WALL_WEST, x + 1, y, 'westId') ? 8 : 0);
    if (m && angle !== 0) {
      const bit = (b: number): number => ((m & (1 << b)) ? 1 : 0);
      const n = bit(0), w = bit(1), s = bit(2), e = bit(3);
      m = angle === 1 ? (e | (n << 1) | (w << 2) | (s << 3)) : angle === 2 ? (s | (e << 1) | (n << 2) | (w << 3)) : (w | (s << 1) | (e << 2) | (n << 3));
    }
    if (m) this.put(this.ground[z]!, this.bank.at(aoCode(m)), u, v, z, 0xffffff, alpha, Z_AO);
  }

  private roofAt(world: WorldGrid, x: number, y: number, z: number, t: number, angle: ViewAngle): TexEntry {
    if (this.roofWorld !== world) { this.roofTex.clear(); this.roofWorld = world; }
    const key = (world.index(x, y, z) * 4 + angle) * 2 + t;
    let e = this.roofTex.get(key);
    if (!e) {
      const pal = roofPalette(world.get('buildingId', x, y, z), ROOF_PALETTES.length);
      e = this.bank.roof(this.roofs.at(world, x, y, z, angle), pal, t === 1 ? 'fog' : 'normal');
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
    const cam = tileToCamera(x, y, v.angle);
    const occluder = above && c.occluders.length > 0 && c.occluders.includes(world.get('buildingId', x, y, z));
    const fade = (isWall: boolean): number => (occluder || occludesViewer(c, cam.u, cam.v, z, isWall) ? FADE_ALPHA : 1);
    if (vis === 'UNSEEN' && z > 0 && z === c.level && (f & TileFlags.SOLID_FLOOR)) {
      this.put(G, this.bank.get('void'), cam.u, cam.v, z, 0xffffff, 1, Z_FLOOR);
    }
    if (!ownCut && vis !== 'UNSEEN') {
      const lamp = interior && !!v.rig.lamp && v.powered(x, y, z);
      const tint = this.tintOf(v, vis, x + 0.5, y + 0.5, z, interior, lamp);
      const t = vis === 'FOG' ? 1 : 0;
      if (f & (TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN)) {
        const well = (f & TileFlags.STAIRS_UP) === 0; // opening above a run: show its steps going down
        const run = world.stairs[findRunAt(world, x, y, well ? z - 1 : z)] as StairRun | undefined;
        const k = run ? Math.min(2, Math.max(0, Math.floor(stairProgress(run, x + 0.5, y + 0.5) * 3))) : 0;
        const di = STAIR_DIR_INDEX[run ? stairCameraDir(run.dir, v.angle) : 'N'];
        if (well) this.put(G, this.bank.at(wellCode(di, k, t)), cam.u, cam.v, z, tint, above ? fade(false) : 1, Z_FLOOR);
        else this.put(O, this.bank.at(stairCode(di, k, t)), cam.u, cam.v, z, tint, stairAlpha(world, c, cam.u, cam.v, z, k), depthStairs(cam.u, cam.v, z));
      } else if (f & TileFlags.ROOF) {
        this.put(O, this.roofAt(world, x, y, z, t, v.angle), cam.u, cam.v, z, tint, above ? fade(false) : 1, depthFloor(cam.u, cam.v, z));
      } else if (f & TileFlags.SOLID_FLOOR) {
        const id = world.get('floorId', x, y, z);
        const e = this.bank.at(floorCode(id, id === FloorMat.ROAD_LINE ? roadLineVariant(world, x, y, z, v.angle) : variantOf(x, y, floorVariantCount(id)), t));
        const alpha = above ? fade(false) : 1;
        if (alpha < 1) {
          this.put(G, e, cam.u, cam.v, z, tint, alpha, Z_FLOOR);
        } else {
          this.put(G, e, cam.u, cam.v, z, 0xffffff, 1, Z_FLOOR);
          const p = worldToScreen(cam.u, cam.v, z);
          const pool = interior && vis === 'VISIBLE' && v.sun.alpha > 0 ? sunPool(world, x, y, z, v.sun.dx, v.sun.dy) * (v.sun.alpha / 0.32) : 0;
          this.levels[z]!.light.add(p.x, p.y, pool > 0 ? sunlitTint(tint, pool * 0.6) : tint);
          if (pool > 0) this.put(G, this.bank.get('sunpatch'), cam.u, cam.v, z, 0xffffff, Math.min(1, pool * 1.1), Z_COVER);
          const cv = interior || id === FloorMat.WATER ? -1 : groundCoverOf(v.phase, NATURAL_GROUND.has(id), x, y, id === FloorMat.ASPHALT || id === FloorMat.ROAD_LINE);
          if (cv >= 0) this.put(G, this.bank.at(coverCode(Math.floor(cv / COVER_VARIANTS), cv % COVER_VARIANTS)), cam.u, cam.v, z, 0xffffff, 1, Z_COVER);
        }
        this.occlusion(world, f, x, y, cam.u, cam.v, z, alpha, v.angle);
      }
      const fid = world.get('furnitureId', x, y, z);
      if (fid === this.treeId || fid === this.bushId) {
        this.flora(world, v, x, y, z, cam.u, cam.v, fid === this.treeId, tint, t);
      } else if (fid > 0) {
        let fAngle = v.angle;
        const def = furnitureDef(fid);
        if (def?.vehicle) {
          fAngle = vehicleAngle(
            (m) => m === FloorMat.ASPHALT || m === FloorMat.ROAD_LINE,
            (gx, gy) => world.get('floorId', gx, gy, z),
            x, y, v.angle,
          );
        }
        // On the viewer's storey only pieces tall enough to hide the player fade (never a crate or a counter).
        const furnAlpha = above ? fade(true)
          : tallOccludes(c, cam.u, cam.v, z, def?.height ?? 0, def?.vehicle ? 64 : 30) ? FADE_ALPHA : 1;
        this.put(O, this.bank.at(furnCode(fid, t, fAngle)), cam.u, cam.v, z, tint, furnAlpha, depthFurniture(cam.u, cam.v, z));
        if (fid === this.barrelId && world.has(x, y, z + 1, TileFlags.ROOF)) this.put(O, this.bank.get('downpipe'), cam.u, cam.v, z, tint, furnAlpha, depthFurniture(cam.u, cam.v, z) + 1);
        if (def?.outdoor && v.sun.alpha > 0) this.blobShadow(v, cam.u, cam.v, z, def.height / 40);
      }
    }
    if (f & N_EDGE) this.edge(world, v, x, y, z, 'N', above, seen, fade(true));
    if (f & W_EDGE) this.edge(world, v, x, y, z, 'W', above, seen, fade(true));
  }

  /** Trees and bushes: species by tile, foliage by season; trees fade while their crown hides the player. */
  private flora(world: WorldGrid, v: TileView, x: number, y: number, z: number, u: number, vc: number, isTree: boolean, tint: number, t: number): void {
    const tone = t === 1 ? 'fog' : 'normal';
    const O = this.objects[z]!;
    if (!isTree) {
      this.put(O, this.bank.bush(bushVariantOf(x, y), v.phase, tone), u, vc, z, tint, 1, depthFurniture(u, vc, z));
      if (v.sun.alpha > 0) this.blobShadow(v, u, vc, z, BUSH_HEIGHT / 40);
      return;
    }
    const variant = treeVariantOf(x, y, world.get('floorId', x, y, z) === FloorMat.FOREST);
    const h = treeHeightPx(variant);
    const alpha = tallOccludes(v.cut, u, vc, z, h, treeHalfWidthPx(variant)) ? TREE_FADE_ALPHA : 1;
    this.put(O, this.bank.tree(variant, v.phase, tone), u, vc, z, tint, alpha, depthFurniture(u, vc, z));
    if (v.sun.alpha > 0) this.blobShadow(v, u, vc, z, h / 48);
  }

  private blobShadow(v: TileView, u: number, vc: number, z: number, heightTiles: number): void {
    const L = v.sun.len * heightTiles;
    const sCam = rotateVector(v.sun.dx, v.sun.dy, v.angle);
    const c = worldToScreen(u + 0.5 + sCam.u * L * 0.5, vc + 0.5 + sCam.v * L * 0.5, z);
    const pool = this.ground[z]!;
    const s = pool.put(this.shadows.blob, c.x, c.y, 0xffffff, v.sun.alpha * 2.2, Z_SHADOW);
    pool.shapeLast();
    const d = shadowScreen({ ...v.sun, dx: sCam.u, dy: sCam.v }, L);
    s.x = c.x; s.y = c.y; s.anchor.set(0.5);
    s.rotation = Math.atan2(d.y, d.x);
    s.scale.set((Math.hypot(d.x, d.y) + 44) / 64, 0.9);
  }

  private wallShadow(world: WorldGrid, v: TileView, x: number, y: number, z: number, edge: 'N' | 'W', u: number, vc: number): void {
    const s = v.sun;
    const d = edge === 'N' ? s.dy : s.dx;
    if (Math.abs(d) < 0.05) return;
    const rx = edge === 'W' && d < 0 ? x - 1 : x;
    const ry = edge === 'N' && d < 0 ? y - 1 : y;
    const rf = world.flags(rx, ry, z);
    if (!(rf & TileFlags.SOLID_FLOOR) || (rf & TileFlags.INTERIOR_TILE) || world.seen(rx, ry, z) === SeenState.UNSEEN) return;
    this.put(this.ground[z]!, this.shadows.wall(edge, s, v.sunBucket), u, vc, z, 0xffffff, s.alpha, Z_SHADOW);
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
    const inSelf = (f & TileFlags.INTERIOR_TILE) !== 0;
    const interior = inSelf || world.has(nx, ny, z, TileFlags.INTERIOR_TILE);
    const re = rotateEdge(x, y, edge, v.angle);
    const side = (world.flags(re.faceX, re.faceY, z) & TileFlags.INTERIOR_TILE) !== 0 ? 1 : 0;
    const lit = interior && !!v.rig.lamp && v.powered(inSelf ? x : nx, inSelf ? y : ny, z);
    // Only a face looking into the lit room takes lamp light; exterior faces glow through windows only.
    const tint = this.tintOf(v, vis, edge === 'N' ? x + 0.5 : x, edge === 'N' ? y : y + 0.5, z, interior, lit && side === 1);
    const t = vis === 'FOG' ? 1 : 0;
    if (isLowMaterial(mat)) {
      if (world.has(x, y, z, TileFlags.STAIRS_UP) || world.has(nx, ny, z, TileFlags.STAIRS_UP)) return;
      this.put(O, this.bank.at(railCode(re.edge, mat, t)), re.u, re.v, z, tint, alpha, depthWall(re.u, re.v, z, re.edge));
      return;
    }
    const backX = re.faceX === x && re.faceY === y ? nx : x;
    const backY = re.faceX === x && re.faceY === y ? ny : y;
    if (isLowWall(world, v.cut, re.u, re.v, z, re.edge, re.faceX, re.faceY, backX, backY)) {
      const low = s === 'WINDOW' ? 1 : s === 'DOOR' ? 2 : 0;
      this.put(O, this.bank.at(lowCode(re.edge, mat, low, side, t)), re.u, re.v, z, tint, 1, depthWall(re.u, re.v, z, re.edge));
      if (s === 'DOOR') {
        this.put(O, this.bank.at(wallCode(re.edge, mat, STATE_INDEX[st], side, t)), re.u, re.v, z, tint, CUTAWAY_DOOR_ALPHA, depthWall(re.u, re.v, z, re.edge));
        if (barricadeHp(world, x, y, z, edge) > 0) {
          const n = Math.min(4, plankCount(world, { x, y, z, edge }));
          this.put(O, this.bank.at(plankCode(re.edge, n, true)), re.u, re.v, z, tint, CUTAWAY_DOOR_ALPHA, depthPlanks(re.u, re.v, z));
        }
      }
      return;
    }
    this.put(O, this.bank.at(wallCode(re.edge, mat, STATE_INDEX[st], side, t)), re.u, re.v, z, tint, alpha, depthWall(re.u, re.v, z, re.edge));
    const mark = wallMarkOf(v.marks, world, x, y, z, edge, s, mat, re, side, t === 1);
    if (mark) this.put(O, this.bank.at(mark.code), re.u, re.v, z, mulTint(tint, mark.color), alpha, depthWall(re.u, re.v, z, re.edge) + 0.4);
    // Lamp-lit rooms glow through their windows at night, seen from outside.
    if (lit && s === 'WINDOW' && side === 0) this.put(O, this.bank.at(glowCode(re.edge)), re.u, re.v, z, 0xffffff, alpha * v.rig.lamp!, depthWall(re.u, re.v, z, re.edge) + 0.5);
    if (v.sun.alpha > 0 && !above && v.angle === 0) this.wallShadow(world, v, x, y, z, edge, re.u, re.v);
    if (barricadeHp(world, x, y, z, edge) > 0) {
      const n = Math.min(4, plankCount(world, { x, y, z, edge }));
      const isDoor = s === 'DOOR';
      this.put(O, this.bank.at(plankCode(re.edge, n, isDoor)), re.u, re.v, z, tint, alpha, depthPlanks(re.u, re.v, z));
    }
    if (v.holes?.count && (st === 'solid' || st === 'door' || barricadeHp(world, x, y, z, edge) > 0)) putBulletHoles(O, this.bank, v.holes, x, y, z, edge, re, v.angle, tint, alpha, depthPlanks(re.u, re.v, z) + 0.1);
  }

  destroy(): void {
    for (const p of [...this.ground, ...this.objects]) p.destroy();
  }
}
