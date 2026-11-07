import { Graphics, Rectangle, type Renderer, type Texture } from 'pixi.js';
import { FLOOR_STYLES, WALL_STYLES, WallMat, isLowWall } from '../data/materials';
import { FURNITURE } from '../data/furniture_registry';
import { FLOOR_HEIGHT_PX } from '../core/iso_math';
import { floorVariantCount, roofKey, WALL_DECOR_VARIANTS, type RoofShape } from './art/variants';
import { edgeAt, paintFor, type Paint, type Tone } from './art/iso_draw';
import { shade } from './color';
import { drawAo, drawFloor, FLOOR_FRAME } from './art/floor_art';
import { drawLowWall, drawPlanks, drawRailing, drawStairBlock, drawStairwell, drawWall, wallFrame, T, WALL_STATES } from './art/wall_art';
import { drawWindowGlow } from './art/wall_detail';
import { drawBulletHole, drawWallDecor } from './art/wall_decor';
import { BARS_HEIGHT, drawBars } from './art/compound_art';
import { drawGraffiti } from './art/graffiti_art';
import { GRAFFITI_TEXT, GRAFFITI_VARIANTS } from './art/graffiti';
import { t as tr } from '../i18n';
import { BULLET_HOLE_VARIANTS } from './fx/fx_state';
import { drawRoof, roofFrame } from './art/roof_art';
import { drawFurniture, furnitureFrame } from './art/furniture_art';
import { drawDownpipe, DOWNPIPE_TOP } from './art/furniture_rural';
import type { Side } from './art/wall_detail';
import { STAIR_DIRS, type ViewAngle } from './view_rotation';
import { aoCode, bushCode, coverCode, decorCode, detailCode, floorCode, glowCode, graffitiCode, holeCode, furnCode, lowCode, plankCode, railCode, stairCode, treeCode, wallCode, wellCode } from './tex_codes';
import { bushFrame, drawBush, drawTree, treeFrame } from './art/tree_art';
import { drawCover } from './art/ground_cover';
import { drawDetail } from './art/ground_detail_art';
import { DETAIL_KINDS, DETAIL_VARIANTS } from './art/ground_detail';
import { COVER_LEAVES, COVER_PATCHY_SNOW, COVER_SNOW, COVER_VARIANTS, TREE_VARIANTS, isConifer } from './art/flora';

export type { WallState } from './art/wall_art';
export type { Tone } from './art/iso_draw';

/**
 * Procedurally generated texture bank. Every architecture texture comes in a
 * normal and a desaturated "fog" tone so FOG tiles can be drawn desaturated.
 * Each entry stores the pixel offset from the tile's top diamond vertex.
 * Most textures are baked up front; roof shapes are baked lazily on first use.
 */
export interface TexEntry { texture: Texture; ox: number; oy: number; }

/** A baked tree / bush texture (for wind sway): kind 0 tree, 1 bush; `drops` = sheds autumn leaves. */
export interface FloraTex { kind: number; ox: number; oy: number; fog: boolean; drops: boolean; }

const H = FLOOR_HEIGHT_PX;
/** Foliage is far darker than walls, so its fog tone is lifted to stay readable as a silhouette. */
const floraPaint = (tone: Tone): Paint => (tone === 'fog' ? (c) => paintFor('fog')(shade(c, 1.7)) : paintFor(tone));
const RES = 2;
const TONES: Tone[] = ['normal', 'fog'];
const SIDES: Side[] = ['out', 'in'];

export class TextureBank {
  private map = new Map<string, TexEntry>();
  private codes = new Map<number, TexEntry>();
  /** Every tree / bush texture baked so far. */
  readonly flora = new Map<Texture, FloraTex>();
  /** Approximate GPU bytes held by baked textures. */
  bytes = 0;

  constructor(private renderer: Renderer) {}

  get(key: string): TexEntry | undefined {
    return this.map.get(key);
  }

  /** Fast numeric lookup (see tex_codes.ts) used by the per-tile rebuild loop. */
  at(code: number): TexEntry | undefined {
    return this.codes.get(code);
  }

  get count(): number {
    return this.map.size;
  }

  private bake(key: string, frame: Rectangle, draw: (g: Graphics) => void, code = -1): TexEntry {
    const g = new Graphics();
    draw(g);
    // Fog-tone variants are dim and desaturated: half resolution saves ~40 % of texture memory.
    const res = key.endsWith(':fog') ? 1 : RES;
    const texture = this.renderer.generateTexture({ target: g, frame, resolution: res, antialias: true });
    g.destroy();
    const e = { texture, ox: frame.x, oy: frame.y };
    this.map.set(key, e);
    if (code >= 0) this.codes.set(code, e);
    this.bytes += Math.ceil(frame.width * res) * Math.ceil(frame.height * res) * 4;
    return e;
  }

  build(): void {
    for (const tone of TONES) {
      const p = paintFor(tone);
      const t = tone === 'fog' ? 1 : 0;
      for (const id of Object.keys(FLOOR_STYLES).map(Number)) {
        const ff = new Rectangle(FLOOR_FRAME.x, FLOOR_FRAME.y, FLOOR_FRAME.w, FLOOR_FRAME.h);
        for (let k = 0; k < floorVariantCount(id); k++) this.bake(`floor:${id}:${k}:${tone}`, ff, (g) => drawFloor(g, id, k, p), floorCode(id, k, t));
      }
      for (const mat of Object.keys(WALL_STYLES).map(Number)) {
        for (const edge of ['N', 'W'] as const) {
          if (isLowWall(mat)) {
            const s = WALL_STYLES[mat]!;
            const top = mat === WallMat.BARS ? BARS_HEIGHT + 8 : 40;
            this.bake(`rail:${edge}:${mat}:${tone}`, new Rectangle(edge === 'N' ? -4 : -37, -top, 41, top + 20),
              (g) => (mat === WallMat.BARS ? drawBars : drawRailing)(g, edge, s.color, s.trim, p), railCode(edge, mat, t));
            continue;
          }
          for (const side of SIDES) {
            const si = side === 'in' ? 1 : 0;
            WALL_STATES.forEach((st, i) => this.bake(`wall:${edge}:${mat}:${st}:${side}:${tone}`, wallFrame(edge), (g) => drawWall(g, edge, st, mat, side, p), wallCode(edge, mat, i, si, t)));
            (['solid', 'window', 'door'] as const).forEach((kind, i) => {
              const frame = edge === 'N' ? new Rectangle(-4, -26, 40, 46) : new Rectangle(-36, -26, 40, 46);
              this.bake(`low:${edge}:${mat}:${kind}:${side}:${tone}`, frame, (g) => drawLowWall(g, edge, kind, mat, side, p), lowCode(edge, mat, i, si, t));
            });
          }
        }
      }
      // Trees and bushes come from tree()/bush() (species + season), not the furniture bake.
      for (const def of FURNITURE.values()) if (def.key !== 'TREE' && def.key !== 'BUSH') for (let ang = 0; ang < 4; ang++) this.bake(`furn:${def.id}:${ang}:${tone}`, furnitureFrame(def), (g) => drawFurniture(g, def, p, ang as ViewAngle), furnCode(def.id, t, ang));
      for (let d = 0; d < DETAIL_KINDS * DETAIL_VARIANTS; d++) {
        this.bake(`detail:${d}:${tone}`, new Rectangle(-34, -12, 68, 46), (g) => drawDetail(g, Math.floor(d / DETAIL_VARIANTS), d % DETAIL_VARIANTS, p), detailCode(d, t));
      }
      for (let di = 0; di < STAIR_DIRS.length; di++) {
        const dir = STAIR_DIRS[di]!;
        for (let k = 0; k < 3; k++) {
          const maxH = (k + 1) * (H / 3) + 36;
          this.bake(`stair:${dir}:${k}:${tone}`, new Rectangle(-36, -maxH, 72, maxH + 40), (g) => drawStairBlock(g, dir, k, p), stairCode(di, k, t));
          this.bake(`well:${dir}:${k}:${tone}`, new Rectangle(-34, -2, 68, 36), (g) => drawStairwell(g, dir, k, p), wellCode(di, k, t));
        }
      }
    }
    for (const edge of ['N', 'W'] as const) {
      this.bake(`glow:${edge}`, wallFrame(edge), (g) => drawWindowGlow(g, edgeAt(edge), T + 0.005), glowCode(edge));
      for (let k = 0; k < WALL_DECOR_VARIANTS; k++) this.bake(`decor:${edge}:${k}`, wallFrame(edge), (g) => drawWallDecor(g, edgeAt(edge), T + 0.006, k), decorCode(edge, k));
      const gf = edge === 'N' ? new Rectangle(-4, -72, 42, 80) : new Rectangle(-38, -72, 42, 80);
      for (let k = 0; k < GRAFFITI_VARIANTS; k++) this.bake(`graffiti:${edge}:${k}`, gf, (g) => drawGraffiti(g, edgeAt(edge), T + 0.007, k, (id) => tr(GRAFFITI_TEXT[id] ?? '')), graffitiCode(edge, k));
      for (let k = 0; k < BULLET_HOLE_VARIANTS; k++) this.bake(`hole:${edge}:${k}`, new Rectangle(-8, -8, 16, 16), (g) => drawBulletHole(g, edgeAt(edge), k), holeCode(edge, k));
      for (let n = 1; n <= 4; n++) {
        this.bake(`planks:${edge}:${n}:win`, wallFrame(edge), (g) => drawPlanks(g, edge, n, 'WINDOW'), plankCode(edge, n, false));
        this.bake(`planks:${edge}:${n}:door`, wallFrame(edge), (g) => drawPlanks(g, edge, n, 'DOOR'), plankCode(edge, n, true));
      }
    }
    for (const kind of [COVER_SNOW, COVER_PATCHY_SNOW, COVER_LEAVES] as const) {
      for (let k = 0; k < COVER_VARIANTS; k++) {
        this.bake(`cover:${kind}:${k}`, new Rectangle(FLOOR_FRAME.x, FLOOR_FRAME.y, FLOOR_FRAME.w, FLOOR_FRAME.h), (g) => drawCover(g, kind, k), coverCode(kind, k));
      }
    }
    // Soft warm glow laid on sunlit floor by windows (the multiply light map can only darken).
    this.bake('sunpatch', new Rectangle(-40, -4, 80, 40), (g) => {
      for (let i = 0; i < 6; i++) g.ellipse(0, 16, 36 - i * 5, 18 - i * 2.5).fill({ color: 0xfff1cc, alpha: 0.12 });
    });
    // Gutter downpipe feeding a rain barrel that stands under a roof.
    this.bake('downpipe', new Rectangle(-36, -DOWNPIPE_TOP - 4, 72, DOWNPIPE_TOP + 44), (g) => drawDownpipe(g));
    // Slightly oversized black diamond that hides the storey below unexplored floor (no seams).
    this.bake('void', new Rectangle(-34, -1, 68, 34), (g) => g.poly([0, -1, 34, 16, 0, 33, -34, 16]).fill(0x000000));
    // Ambient occlusion per 4-bit mask of solid sides (1 = N, 2 = W, 4 = S, 8 = E).
    for (let m = 1; m < 16; m++) {
      this.bake(`ao:${m}`, new Rectangle(-32, 0, 64, 32), (g) => (['N', 'W', 'S', 'E'] as const).forEach((side, i) => { if (m & (1 << i)) drawAo(g, side); }), aoCode(m));
    }
  }

  /** Lazily baked tree for a half-season phase (only the current season's set is ever resident). */
  tree(variant: number, phase: number, tone: Tone): TexEntry {
    const t = tone === 'fog' ? 1 : 0;
    const hit = this.codes.get(treeCode(variant, phase, t));
    if (hit) return hit;
    const e = this.bake(`tree:${variant}:${phase}:${tone}`, treeFrame(variant), (g) => drawTree(g, variant, phase, floraPaint(tone)), treeCode(variant, phase, t));
    const sp = TREE_VARIANTS[variant]?.species ?? 'OAK';
    this.flora.set(e.texture, { kind: 0, ox: e.ox, oy: e.oy, fog: t === 1, drops: !isConifer(sp) && sp !== 'SNAG' });
    return e;
  }

  bush(variant: number, phase: number, tone: Tone): TexEntry {
    const t = tone === 'fog' ? 1 : 0;
    const hit = this.codes.get(bushCode(variant, phase, t));
    if (hit) return hit;
    const e = this.bake(`bush:${variant}:${phase}:${tone}`, bushFrame(), (g) => drawBush(g, variant, phase, floraPaint(tone)), bushCode(variant, phase, t));
    this.flora.set(e.texture, { kind: 1, ox: e.ox, oy: e.oy, fog: t === 1, drops: false });
    return e;
  }

  /** Lazily baked hip-roof tile. */
  roof(shape: RoofShape, palette: number, tone: Tone): TexEntry {
    const key = `roof:${palette}:${roofKey(shape)}:${tone}`;
    return this.map.get(key) ?? this.bake(key, roofFrame(), (g) => drawRoof(g, shape, palette, paintFor(tone)));
  }

  destroy(): void {
    for (const e of this.map.values()) e.texture.destroy(true);
    this.map.clear();
    this.codes.clear();
    this.flora.clear();
    this.bytes = 0;
  }
}
