import { SeenState, TileFlags } from '../core/types';
import { worldToScreen } from '../core/iso_math';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { isLowWall as isLowMaterial } from '../data/materials';
import type { TextureBank, TexEntry } from './textures';
import type { SpritePool } from './sprite_pool';
import { aoCode, detailCode } from './tex_codes';
import { groundClassOf, groundDetailOf } from './art/ground_detail';
import { shadowScreen, type ShadowBank, type Sun } from './light/shadows';
import { rotateVector, type ViewAngle } from './view_rotation';

/**
 * Ground-plane shading put down by the tile layer: wall ambient occlusion,
 * sun-stretched blob shadows, baked wall shadows and furniture contact shadows.
 */
export const Z_AO = 1, Z_SHADOW = 2, Z_CONTACT = 1.5, Z_DETAIL = 0.4;

const N_EDGE = TileFlags.WALL_NORTH | TileFlags.WINDOW_NORTH | TileFlags.DOOR_NORTH;
const W_EDGE = TileFlags.WALL_WEST | TileFlags.WINDOW_WEST | TileFlags.DOOR_WEST;

export function putAt(pool: SpritePool, e: TexEntry | undefined, u: number, v: number, z: number, tint: number, alpha: number, zIndex: number): void {
  if (!e) return;
  const p = worldToScreen(u, v, z);
  pool.put(e, p.x, p.y, tint, alpha, zIndex);
}

/** Rotate a 4-bit world side mask (1 = N, 2 = W, 4 = S, 8 = E) into camera space. */
export function rotateMask(m: number, angle: ViewAngle): number {
  if (!m || angle === 0) return m;
  const bit = (b: number): number => ((m & (1 << b)) ? 1 : 0);
  const n = bit(0), w = bit(1), s = bit(2), e = bit(3);
  return angle === 1 ? (e | (n << 1) | (w << 2) | (s << 3)) : angle === 2 ? (s | (e << 1) | (n << 2) | (w << 3)) : (w | (s << 1) | (e << 2) | (n << 3));
}

/** Ambient occlusion along solid (non-low) edges around floor tile (x, y), rotated into camera space. */
export function putOcclusion(
  pool: SpritePool, bank: TextureBank, world: WorldGrid, f: number, x: number, y: number, u: number, v: number, z: number, alpha: number, angle: ViewAngle,
): void {
  const solid = (fl: number, mask: number, wall: number, ex: number, ey: number, field: 'northId' | 'westId'): boolean =>
    (fl & mask) !== 0 && !((fl & wall) !== 0 && isLowMaterial(world.get(field, ex, ey, z)));
  const m0 = (solid(f, N_EDGE, TileFlags.WALL_NORTH, x, y, 'northId') ? 1 : 0)
    | (solid(f, W_EDGE, TileFlags.WALL_WEST, x, y, 'westId') ? 2 : 0)
    | (solid(world.flags(x, y + 1, z), N_EDGE, TileFlags.WALL_NORTH, x, y + 1, 'northId') ? 4 : 0)
    | (solid(world.flags(x + 1, y, z), W_EDGE, TileFlags.WALL_WEST, x + 1, y, 'westId') ? 8 : 0);
  const m = rotateMask(m0, angle);
  if (m) putAt(pool, bank.at(aoCode(m)), u, v, z, 0xffffff, alpha, Z_AO);
}

/** Soft blob shadow stretched along the sun for something `heightTiles` tall standing on (u, vc). */
export function putBlobShadow(pool: SpritePool, shadows: ShadowBank, sun: Sun, angle: ViewAngle, u: number, vc: number, z: number, heightTiles: number): void {
  const L = sun.len * heightTiles;
  const sCam = rotateVector(sun.dx, sun.dy, angle);
  const c = worldToScreen(u + 0.5 + sCam.u * L * 0.5, vc + 0.5 + sCam.v * L * 0.5, z);
  const s = pool.put(shadows.blob, c.x, c.y, 0xffffff, sun.alpha * 2.2, Z_SHADOW);
  pool.shapeLast();
  const d = shadowScreen({ ...sun, dx: sCam.u, dy: sCam.v }, L);
  s.x = c.x; s.y = c.y; s.anchor.set(0.5);
  s.rotation = Math.atan2(d.y, d.x);
  s.scale.set((Math.hypot(d.x, d.y) + 44) / 64, 0.9);
}

/** Baked sun shadow of a wall on edge `edge` of (x, y), cast onto the outdoor tile on its shadow side. */
export function putWallShadow(
  pool: SpritePool, shadows: ShadowBank, world: WorldGrid, sun: Sun, bucket: number, x: number, y: number, z: number, edge: 'N' | 'W', u: number, vc: number,
): void {
  const d = edge === 'N' ? sun.dy : sun.dx;
  if (Math.abs(d) < 0.05) return;
  const rx = edge === 'W' && d < 0 ? x - 1 : x;
  const ry = edge === 'N' && d < 0 ? y - 1 : y;
  const rf = world.flags(rx, ry, z);
  if (!(rf & TileFlags.SOLID_FLOOR) || (rf & TileFlags.INTERIOR_TILE) || world.seen(rx, ry, z) === SeenState.UNSEEN) return;
  putAt(pool, shadows.wall(edge, sun, bucket), u, vc, z, 0xffffff, sun.alpha, Z_SHADOW);
}

/** Cracks, potholes, litter, weeds and tufts on floor tile (x, y): more weeds and litter as the days pass. */
export function putGroundDetail(
  pool: SpritePool, bank: TextureBank, x: number, y: number, u: number, v: number, z: number, floorId: number, flags: number, day: number, t: number,
): void {
  const d = groundDetailOf(x, y, groundClassOf(floorId, (flags & TileFlags.INTERIOR_TILE) !== 0), day, (flags & (N_EDGE | W_EDGE)) !== 0);
  if (d >= 0) putAt(pool, bank.at(detailCode(d, t)), u, v, z, 0xffffff, 1, Z_DETAIL);
}
