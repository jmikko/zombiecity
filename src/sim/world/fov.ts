import { SeenState, TileFlags, type Vec2 } from '../../core/types';
import { angleTo } from '../../core/vec';
import type { WorldGrid } from './chunk_manager';
import { lineOfSight } from './raycast';

/** Vision tuning (degrees / tiles). */
export const VISION_CONE_DEG = 95;
export const VISION_RANGE = 18;
export const AWARENESS_RADIUS = 1.8;
const CONE_HALF = (VISION_CONE_DEG / 2) * (Math.PI / 180);

/** Ambient light (0.15..1) scales the cone range down to ~40% at midnight. */
export function visionRange(ambient: number, bonus = 0): number {
  return (VISION_RANGE + bonus) * (0.3 + 0.7 * ambient);
}

const SAMPLE_OFFSETS: readonly [number, number][] = [
  [0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8],
];

function tileVisibleFrom(world: WorldGrid, ex: number, ey: number, tx: number, ty: number, z: number): boolean {
  for (const [ox, oy] of SAMPLE_OFFSETS) {
    if (lineOfSight(world, ex, ey, tx + ox, ty + oy, z)) return true;
  }
  return false;
}

/** Does the tile have nothing to stand on (air / stairwell), so the floor below shows through? */
function seeThroughDown(world: WorldGrid, x: number, y: number, z: number): boolean {
  if (z <= 0) return false;
  const f = world.flags(x, y, z);
  if (f & TileFlags.STAIRS_DOWN) return true;
  return (f & (TileFlags.SOLID_FLOOR | TileFlags.STAIRS_UP | TileFlags.ROOF)) === 0;
}

/**
 * Directional field of view on one floor: a 95-degree cone of `range` tiles
 * around `facing`, plus a 360-degree awareness radius of 1.8 tiles. Occlusion
 * uses exact thin-wall ray traversal sampled at the tile centre and 4 inset
 * corners (permissive, so wall faces and doorways reveal properly).
 * Vertical sightlines: a visible tile with no floor (open air beside an upper
 * storey, or a stairwell) also reveals the tile directly below it.
 * Returns dense global tile indices.
 */
export function computeFov(world: WorldGrid, ex: number, ey: number, z: number, facing: Vec2, range: number): number[] {
  const out: number[] = [];
  const r = Math.ceil(Math.max(range, AWARENESS_RADIUS)) + 1;
  const etx = Math.floor(ex);
  const ety = Math.floor(ey);
  for (let ty = ety - r; ty <= ety + r; ty++) {
    for (let tx = etx - r; tx <= etx + r; tx++) {
      if (!world.inBounds(tx, ty, z)) continue;
      const dx = tx + 0.5 - ex;
      const dy = ty + 0.5 - ey;
      const d = Math.sqrt(dx * dx + dy * dy);
      let candidate = (tx === etx && ty === ety) || d <= AWARENESS_RADIUS + 0.5;
      if (!candidate && d <= range + 0.5) {
        const slack = Math.atan2(0.71, d);
        candidate = angleTo(facing, dx, dy) <= CONE_HALF + slack;
      }
      if (!candidate) continue;
      if (!(tx === etx && ty === ety) && !tileVisibleFrom(world, ex, ey, tx, ty, z)) continue;
      out.push(world.index(tx, ty, z));
      let below = z;
      while (seeThroughDown(world, tx, ty, below)) {
        below--;
        out.push(world.index(tx, ty, below));
      }
    }
  }
  return out;
}

/**
 * Demote last frame's VISIBLE tiles to FOG and promote the new set.
 * Returns the new set for the caller to keep.
 */
export function applyVisibility(world: WorldGrid, previous: Iterable<number>, next: number[]): Set<number> {
  const plane = world.width * world.height;
  const decode = (i: number): [number, number, number] => {
    const z = Math.floor(i / plane);
    const rem = i - z * plane;
    return [rem % world.width, Math.floor(rem / world.width), z];
  };
  for (const i of previous) {
    const [x, y, z] = decode(i);
    world.set('seen', x, y, z, SeenState.FOG);
  }
  const set = new Set<number>();
  for (const i of next) {
    const [x, y, z] = decode(i);
    world.set('seen', x, y, z, SeenState.VISIBLE);
    set.add(i);
  }
  return set;
}

/** Decode a dense index into tile coordinates. */
export function decodeIndex(world: WorldGrid, i: number): { x: number; y: number; z: number } {
  const plane = world.width * world.height;
  const z = Math.floor(i / plane);
  const rem = i - z * plane;
  return { x: rem % world.width, y: Math.floor(rem / world.width), z };
}
