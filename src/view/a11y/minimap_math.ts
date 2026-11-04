import { TileFlags } from '../../core/types';
import { FLOOR_STYLES, FloorMat } from '../../data/materials';
import type { WorldGrid } from '../../sim/world/chunk_manager';

/**
 * PURE minimap logic (no DOM): the tile colours (same rules as the M world
 * map), the explored-terrain pixel window around the player and marker maths.
 * The minimap is north-up like the world map.
 */

export const MINIMAP_RADIUS = 40;       // tiles from the player to the edge
export const MINIMAP_SIZE = 168;        // canvas px
export const PING_LIFETIME_TICKS = 60 * 20;

const UNSEEN = 0x101214;
const INTERIOR = 0x8a7a66;
const TREE = 0x24381e;

/** RGB of one ground tile, mirroring the world map's detail layer. */
export function minimapTileColor(floorId: number, flags: number, furnitureId: number): number {
  let col = FLOOR_STYLES[floorId]?.color ?? 0x202020;
  if (flags & TileFlags.INTERIOR_TILE) col = INTERIOR;
  else if (furnitureId > 0 && floorId !== FloorMat.ASPHALT) col = TREE;
  const wall = flags & (TileFlags.WALL_NORTH | TileFlags.WALL_WEST);
  const door = flags & (TileFlags.DOOR_NORTH | TileFlags.DOOR_WEST);
  if (wall && !door) col = shade(col, 0.45);
  return col;
}

function shade(c: number, k: number): number {
  return (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k);
}

/**
 * Fill `out` (RGBA, (2r+1)² pixels, row-major north to south) with the ground
 * floor around (cx, cy). Unexplored tiles stay dark when `requireSeen`.
 */
export function minimapPixels(world: WorldGrid, cx: number, cy: number, r: number, requireSeen: boolean, out: Uint8ClampedArray): void {
  const side = r * 2 + 1;
  const x0 = Math.floor(cx) - r;
  const y0 = Math.floor(cy) - r;
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const x = x0 + i;
      const y = y0 + j;
      let col = UNSEEN;
      if (world.inBounds(x, y, 0) && (!requireSeen || world.seen(x, y, 0) !== 0)) {
        col = minimapTileColor(world.get('floorId', x, y, 0), world.flags(x, y, 0), world.get('furnitureId', x, y, 0));
      }
      const o = (j * side + i) * 4;
      out[o] = (col >> 16) & 255;
      out[o + 1] = (col >> 8) & 255;
      out[o + 2] = col & 255;
      out[o + 3] = 255;
    }
  }
}

export interface MiniPoint { x: number; y: number; inside: boolean; }

/** World tile -> minimap px, centred on the player (north-up). */
export function toMinimap(wx: number, wy: number, px: number, py: number, r = MINIMAP_RADIUS, size = MINIMAP_SIZE): MiniPoint {
  const k = size / (r * 2 + 1);
  const x = size / 2 + (wx - px) * k;
  const y = size / 2 + (wy - py) * k;
  return { x, y, inside: x >= 0 && y >= 0 && x <= size && y <= size };
}

/** Pin an off-map point to the border (inset px) along its bearing from the centre. */
export function clampToEdge(p: MiniPoint, size = MINIMAP_SIZE, inset = 8): MiniPoint {
  if (p.inside) return p;
  const c = size / 2;
  const dx = p.x - c;
  const dy = p.y - c;
  const lim = c - inset;
  const k = lim / Math.max(Math.abs(dx), Math.abs(dy), 1e-6);
  return { x: c + dx * k, y: c + dy * k, inside: false };
}

/** Fading noise ping: alpha 1 -> 0 and a ring that grows, over PING_LIFETIME_TICKS. */
export function pingStyle(ageTicks: number): { alpha: number; radius: number } | null {
  if (ageTicks < 0 || ageTicks >= PING_LIFETIME_TICKS) return null;
  const f = ageTicks / PING_LIFETIME_TICKS;
  return { alpha: 1 - f, radius: 4 + 10 * ((ageTicks / 60) % 1.5) / 1.5 };
}
