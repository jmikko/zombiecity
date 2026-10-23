import { Graphics, Rectangle, type Renderer, type Texture } from 'pixi.js';
import { FLOOR_STYLES, WALL_STYLES, FloorMat, WallMat } from '../data/materials';
import { FURNITURE, type FurnitureDef } from '../data/furniture_registry';
import { FLOOR_HEIGHT_PX } from '../core/iso_math';
import { desaturate, shade } from './color';

/**
 * Procedurally generated texture atlas. Every texture comes in a normal and a
 * desaturated "fog" variant so FOG tiles can be drawn desaturated at 35%.
 * Each entry stores the pixel offset from the tile's top diamond vertex.
 */
export interface TexEntry { texture: Texture; ox: number; oy: number; }
export type Variant = 'normal' | 'fog';
export type WallState = 'solid' | 'window' | 'window_open' | 'window_broken' | 'door' | 'door_open' | 'door_broken';

const H = FLOOR_HEIGHT_PX;
type Paint = (c: number) => number;
const NORMAL: Paint = (c) => c;
const FOG: Paint = (c) => desaturate(c, 0.85);

/** Unit-diamond corner points relative to the tile's top vertex. */
function diamond(inset = 0, lift = 0): number[] {
  const i = inset;
  return [0, 16 * 2 * i - lift, 32 - 64 * i, 16 - lift, 0, 32 - 32 * i - lift, -32 + 64 * i, 16 - lift];
}

export class TextureBank {
  private map = new Map<string, TexEntry>();

  constructor(private renderer: Renderer) {}

  get(key: string): TexEntry | undefined {
    return this.map.get(key);
  }

  private bake(key: string, frame: Rectangle, draw: (g: Graphics) => void): void {
    const g = new Graphics();
    draw(g);
    const texture = this.renderer.generateTexture({ target: g, frame, resolution: 2, antialias: true });
    g.destroy();
    this.map.set(key, { texture, ox: frame.x, oy: frame.y });
  }

  build(): void {
    for (const v of ['normal', 'fog'] as Variant[]) {
      const p = v === 'normal' ? NORMAL : FOG;
      for (const [id, style] of Object.entries(FLOOR_STYLES)) this.floor(`floor:${id}:${v}`, Number(id), style.color, style.accent, p);
      for (const [id, style] of Object.entries(WALL_STYLES)) {
        for (const edge of ['N', 'W'] as const) {
          if (Number(id) === WallMat.RAILING) {
            this.railing(`wall:${edge}:${id}:solid:${v}`, edge, style.color, style.trim, p);
            continue;
          }
          for (const st of ['solid', 'window', 'window_open', 'window_broken', 'door', 'door_open', 'door_broken'] as WallState[]) {
            this.wall(`wall:${edge}:${id}:${st}:${v}`, edge, st, style.color, style.trim, p);
          }
          for (const kind of ['solid', 'window', 'door'] as const) this.lowWall(`low:${edge}:${id}:${kind}:${v}`, edge, kind, style.color, p);
        }
      }
      for (const def of FURNITURE.values()) this.furniture(`furn:${def.id}:${v}`, def, p);
      for (let k = 0; k < 3; k++) this.stairBlock(`stair:${k}:${v}`, k, p);
    }
    for (const edge of ['N', 'W'] as const) for (let n = 1; n <= 4; n++) this.planks(`planks:${edge}:${n}`, edge, n);
  }

  private floor(key: string, id: number, color: number, accent: number, p: Paint): void {
    this.bake(key, new Rectangle(-32, 0, 64, 32), (g) => {
      g.poly(diamond()).fill(p(color));
      if (id === FloorMat.WOOD || id === FloorMat.STAIRS) {
        for (let i = 1; i < 4; i++) g.moveTo(-32 + i * 16, 16 - i * 8).lineTo(i * 16, 32 - i * 8).stroke({ width: 1, color: p(accent), alpha: 0.6 });
      } else if (id === FloorMat.TILE || id === FloorMat.LINOLEUM) {
        g.moveTo(-16, 8).lineTo(16, 24).stroke({ width: 1, color: p(accent), alpha: 0.7 });
        g.moveTo(16, 8).lineTo(-16, 24).stroke({ width: 1, color: p(accent), alpha: 0.7 });
      } else if (id === FloorMat.GRASS || id === FloorMat.DIRT) {
        for (const [x, y] of [[-12, 14], [6, 9], [10, 20], [-2, 24], [-20, 17], [18, 15]]) g.rect(x as number, y as number, 2, 2).fill(p(accent));
      } else if (id === FloorMat.ROAD_LINE) {
        g.poly([-6, 13, 6, 13, 6, 19, -6, 19]).fill(p(accent));
      } else if (id === FloorMat.ROOF) {
        for (let i = 1; i < 4; i++) g.moveTo(-32 + i * 16, 16 + i * 8 - 16).lineTo(i * 16 - 0, i * 8 - 16 + 16).stroke({ width: 1, color: p(accent), alpha: 0.8 });
      } else if (id === FloorMat.SIDEWALK) {
        g.moveTo(0, 0).lineTo(0, 32).stroke({ width: 1, color: p(accent), alpha: 0.5 });
      }
      g.poly(diamond()).stroke({ width: 1, color: p(shade(color, 0.82)), alpha: 0.5 });
    });
  }

  /** Wall face polygon from (0,0) along the edge to (ex, ey), rising H pixels. */
  private wall(key: string, edge: 'N' | 'W', st: WallState, color: number, trim: number, p: Paint): void {
    const ex = edge === 'N' ? 32 : -32;
    const frame = edge === 'N' ? new Rectangle(-1, -H - 2, 35, H + 20) : new Rectangle(-34, -H - 2, 35, H + 20);
    const face = shade(color, edge === 'N' ? 0.92 : 0.78);
    // Point at fraction t along the edge, height h above the floor.
    const at = (t: number, h: number): [number, number] => [ex * t, 16 * t - h];
    const quad = (t0: number, t1: number, h0: number, h1: number): number[] => [...at(t0, h0), ...at(t1, h0), ...at(t1, h1), ...at(t0, h1)];
    this.bake(key, frame, (g) => {
      const open = st === 'door_open' || st === 'door_broken';
      if (open) {
        g.poly(quad(0, 0.18, 0, H)).fill(p(face));
        g.poly(quad(0.82, 1, 0, H)).fill(p(face));
        g.poly(quad(0.18, 0.82, 68, H)).fill(p(face));
        g.poly(quad(0.18, 0.82, 0, 68)).fill({ color: 0x0b0b0d, alpha: 0.55 });
        if (st === 'door_open') {
          // Swung-open door panel, perpendicular to the wall.
          const [bx, by] = at(0.18, 0);
          const px = edge === 'N' ? -18 : 18;
          g.poly([bx, by, bx + px, by + 9, bx + px, by + 9 - 66, bx, by - 66]).fill(p(0x6b4a2e)).stroke({ width: 1, color: p(0x3a2818) });
        } else {
          g.poly(quad(0.25, 0.5, 0, 6)).fill(p(0x5a3e26));
        }
      } else {
        g.poly(quad(0, 1, 0, H)).fill(p(face));
      }
      g.poly(quad(0, 1, 0, 6)).fill(p(shade(color, 0.6)));
      if (st === 'door') {
        g.poly(quad(0.2, 0.8, 0, 68)).fill(p(0x6b4a2e)).stroke({ width: 1, color: p(0x3a2818) });
        const [kx, ky] = at(0.7, 34);
        g.circle(kx, ky, 1.6).fill(p(0xd8c070));
      }
      if (st === 'window' || st === 'window_open' || st === 'window_broken') {
        const glass = st === 'window' ? 0x7fa6c4 : st === 'window_open' ? 0x1a2430 : 0x10151b;
        g.poly(quad(0.2, 0.8, 34, 76)).fill({ color: p(glass), alpha: st === 'window' ? 0.75 : 0.85 });
        g.poly(quad(0.2, 0.8, 34, 76)).stroke({ width: 2, color: p(trim) });
        if (st === 'window_broken') {
          const [a1, a2] = at(0.2, 76);
          const [b1, b2] = at(0.45, 58);
          const [c1, c2] = at(0.6, 76);
          g.poly([a1, a2, b1, b2, c1, c2]).fill({ color: p(0x9fc0d8), alpha: 0.6 });
        }
        if (st === 'window') {
          const [m1, m2] = at(0.5, 34);
          const [n1, n2] = at(0.5, 76);
          g.moveTo(m1, m2).lineTo(n1, n2).stroke({ width: 1.5, color: p(trim) });
        }
      }
      // Top cap.
      g.poly([...at(0, H), ...at(1, H), ...at(1, H + 3), ...at(0, H + 3)]).fill(p(shade(color, 1.15)));
      g.poly(quad(0, 1, 0, H)).stroke({ width: 1, color: p(shade(color, 0.55)), alpha: 0.6 });
    });
  }

  /** Cut-down wall stub used for the camera-facing walls of the building the viewer is in. */
  private lowWall(key: string, edge: 'N' | 'W', kind: 'solid' | 'window' | 'door', color: number, p: Paint): void {
    const ex = edge === 'N' ? 32 : -32;
    const frame = edge === 'N' ? new Rectangle(-1, -24, 35, 42) : new Rectangle(-34, -24, 35, 42);
    const at = (t: number, h: number): [number, number] => [ex * t, 16 * t - h];
    const h = kind === 'door' ? 3 : 14;
    this.bake(key, frame, (g) => {
      g.poly([...at(0, 0), ...at(1, 0), ...at(1, h), ...at(0, h)]).fill(p(shade(color, edge === 'N' ? 0.92 : 0.78)));
      const cap = kind === 'window' ? 0x9fc0d8 : kind === 'door' ? 0x6b4a2e : shade(color, 1.2);
      g.poly([...at(0, h), ...at(1, h), ...at(1, h + 3), ...at(0, h + 3)]).fill(p(cap));
      g.poly([...at(0, 0), ...at(1, 0), ...at(1, h + 3), ...at(0, h + 3)]).stroke({ width: 1, color: p(shade(color, 0.5)), alpha: 0.6 });
    });
  }

  /** Waist-high banister used around stair runs and stairwells. */
  private railing(key: string, edge: 'N' | 'W', color: number, trim: number, p: Paint): void {
    const ex = edge === 'N' ? 32 : -32;
    const frame = edge === 'N' ? new Rectangle(-2, -40, 37, 60) : new Rectangle(-35, -40, 37, 60);
    const at = (t: number, h: number): [number, number] => [ex * t, 16 * t - h];
    this.bake(key, frame, (g) => {
      for (const t of [0.05, 0.5, 0.95]) {
        const [x0, y0] = at(t, 0);
        const [, y1] = at(t, 30);
        g.rect(x0 - 1.5, y1, 3, y0 - y1).fill(p(color));
      }
      g.poly([...at(0, 30), ...at(1, 30), ...at(1, 34), ...at(0, 34)]).fill(p(trim)).stroke({ width: 1, color: p(shade(color, 0.6)) });
    });
  }

  private planks(key: string, edge: 'N' | 'W', n: number): void {
    const ex = edge === 'N' ? 32 : -32;
    const frame = edge === 'N' ? new Rectangle(-2, -H, 37, H + 18) : new Rectangle(-35, -H, 37, H + 18);
    const at = (t: number, h: number): [number, number] => [ex * t, 16 * t - h];
    this.bake(key, frame, (g) => {
      for (let i = 0; i < n; i++) {
        const h = 24 + i * 15;
        const tilt = i % 2 === 0 ? 6 : -6;
        g.poly([...at(0.05, h + tilt), ...at(0.95, h - tilt), ...at(0.95, h - tilt + 8), ...at(0.05, h + tilt + 8)])
          .fill(0x9a7444).stroke({ width: 1, color: 0x4d3820 });
        const [nx, ny] = at(0.12, h + tilt + 4);
        const [mx, my] = at(0.88, h - tilt + 4);
        g.circle(nx, ny, 1).fill(0x2a2a2a);
        g.circle(mx, my, 1).fill(0x2a2a2a);
      }
    });
  }

  /** Extruded iso box inset inside the tile. */
  private box(g: Graphics, inset: number, height: number, color: number, p: Paint, lift = 0): void {
    const top = diamond(inset, height + lift);
    const base = diamond(inset, lift);
    // Right face (east-facing) and left face (south-facing).
    g.poly([base[2]!, base[3]!, base[4]!, base[5]!, top[4]!, top[5]!, top[2]!, top[3]!]).fill(p(shade(color, 0.75)));
    g.poly([base[4]!, base[5]!, base[6]!, base[7]!, top[6]!, top[7]!, top[4]!, top[5]!]).fill(p(shade(color, 0.9)));
    g.poly(top).fill(p(shade(color, 1.1)));
    g.poly(top).stroke({ width: 1, color: p(shade(color, 0.5)), alpha: 0.5 });
  }

  private furniture(key: string, def: FurnitureDef, p: Paint): void {
    const h = def.height;
    this.bake(key, new Rectangle(-34, -h - 30, 68, h + 64), (g) => {
      g.poly(diamond(0.12)).fill({ color: 0x000000, alpha: 0.18 });
      if (def.key === 'TREE') {
        g.poly(diamond(0.42, 0)).fill(p(0x4a3420));
        g.rect(-3, -h + 30, 6, h - 14).fill(p(0x5a3e24));
        g.circle(0, -h + 26, 22).fill(p(def.color));
        g.circle(-8, -h + 18, 12).fill(p(shade(def.color, 1.2)));
        g.circle(9, -h + 30, 13).fill(p(shade(def.color, 0.85)));
        return;
      }
      if (def.key === 'BUSH') {
        g.ellipse(0, 12, 20, 11).fill(p(def.color));
        g.ellipse(-5, 8, 10, 6).fill(p(shade(def.color, 1.2)));
        return;
      }
      this.box(g, def.key === 'TOILET' ? 0.28 : 0.12, h, def.color, p);
      if (def.key === 'BED' || def.key === 'HOSPITAL_BED') {
        const t = diamond(0.12, h);
        g.poly([t[0]!, t[1]!, (t[0]! + t[2]!) / 2, (t[1]! + t[3]!) / 2, 0, (t[1]! + t[5]!) / 2, (t[0]! + t[6]!) / 2, (t[1]! + t[7]!) / 2]).fill(p(0xeeeeee));
      } else if (def.key === 'CAR') {
        this.box(g, 0.26, 14, shade(def.color, 0.9), p, h);
        g.poly(diamond(0.3, h + 14)).fill(p(0x6f8fa8));
      } else if (def.key === 'STOVE') {
        for (const [x, y] of [[-6, -h + 13], [6, -h + 13], [0, -h + 18], [0, -h + 8]]) g.circle(x as number, y as number, 3).stroke({ width: 1.2, color: p(0x222222) });
      } else if (def.key === 'TV_STAND') {
        g.rect(-10, -h - 16, 20, 14).fill(p(0x15171a)).stroke({ width: 1, color: p(0x444444) });
      } else if (def.container) {
        g.moveTo(-12, -h + 22).lineTo(12, -h + 34).stroke({ width: 1, color: p(shade(def.color, 0.5)) });
      }
    });
  }

  private stairBlock(key: string, k: number, p: Paint): void {
    const h = (k + 1) * (H / 3);
    this.bake(key, new Rectangle(-34, -h - 4, 68, h + 40), (g) => {
      this.box(g, 0, h, 0x8b6a45, p);
      const t = diamond(0, h);
      g.moveTo((t[0]! + t[6]!) / 2, (t[1]! + t[7]!) / 2).lineTo((t[2]! + t[4]!) / 2, (t[3]! + t[5]!) / 2).stroke({ width: 1, color: p(0x5c442b) });
    });
  }

  destroy(): void {
    for (const e of this.map.values()) e.texture.destroy(true);
    this.map.clear();
  }
}
