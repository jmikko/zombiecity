import { SeenState, TileFlags, type Vec2 } from '../../core/types';
import { angleTo } from '../../core/vec';
import type { WorldGrid } from './chunk_manager';
import { lineOfSight } from './raycast';
import { edgeStructure, edgeBlocksVision } from './tile_flags';

/** Vision tuning (degrees / tiles). */
export const VISION_CONE_DEG = 200;
export const VISION_RANGE = 18;
export const AWARENESS_RADIUS = 5.0;
const CONE_HALF = (VISION_CONE_DEG / 2) * (Math.PI / 180);
const PEEK_RADIUS = 2.2;
const MAX_PEEKS = 4;

/** Ambient light (0.15..1) scales the cone range down to ~40% at midnight. */
export function visionRange(ambient: number, bonus = 0): number {
  return (VISION_RANGE + bonus) * (0.3 + 0.7 * ambient);
}

const SAMPLE_OFFSETS: readonly [number, number][] = [
  [0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8],
];

interface WindowPeek {
  insideX: number;
  insideY: number;
}

function findNearbyWindowPeeks(
  world: WorldGrid, ex: number, ey: number, z: number, facing: Vec2,
): WindowPeek[] {
  const peeks: WindowPeek[] = [];
  const r = 2;
  const etx = Math.floor(ex);
  const ety = Math.floor(ey);
  for (let ty = ety - r; ty <= ety + r && peeks.length < MAX_PEEKS; ty++) {
    for (let tx = etx - r; tx <= etx + r && peeks.length < MAX_PEEKS; tx++) {
      if (!world.inBounds(tx, ty, z)) continue;
      for (const edge of ['N', 'W'] as const) {
        if (edgeStructure(world, tx, ty, z, edge) !== 'WINDOW') continue;
        if (edgeBlocksVision(world, tx, ty, z, edge)) continue;
        const midX = edge === 'N' ? tx + 0.5 : tx;
        const midY = edge === 'N' ? ty : ty + 0.5;
        const dx = midX - ex;
        const dy = midY - ey;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > PEEK_RADIUS) continue;
        if (dist > 0.8 && angleTo(facing, dx, dy) > CONE_HALF + 0.35) continue;
        if (!lineOfSight(world, ex, ey, midX, midY, z)) continue;

        const side1X = edge === 'W' ? tx - 0.2 : tx + 0.5;
        const side1Y = edge === 'W' ? ty + 0.5 : ty - 0.2;
        const side2X = edge === 'W' ? tx + 0.2 : tx + 0.5;
        const side2Y = edge === 'W' ? ty + 0.5 : ty + 0.2;
        const d1 = (side1X - ex) ** 2 + (side1Y - ey) ** 2;
        const d2 = (side2X - ex) ** 2 + (side2Y - ey) ** 2;
        const insideX = d1 > d2 ? side1X : side2X;
        const insideY = d1 > d2 ? side1Y : side2Y;
        peeks.push({ insideX, insideY });
      }
    }
  }
  return peeks;
}

function tileVisibleFrom(world: WorldGrid, ex: number, ey: number, tx: number, ty: number, z: number): boolean {
  for (const [ox, oy] of SAMPLE_OFFSETS) {
    if (lineOfSight(world, ex, ey, tx + ox, ty + oy, z)) return true;
  }
  return false;
}

function tileVisibleFromPeeks(world: WorldGrid, peeks: WindowPeek[], tx: number, ty: number, z: number): boolean {
  for (const p of peeks) {
    if (lineOfSight(world, p.insideX, p.insideY, tx + 0.5, ty + 0.5, z)) return true;
    for (const [ox, oy] of SAMPLE_OFFSETS) {
      if (ox === 0.5 && oy === 0.5) continue;
      if (lineOfSight(world, p.insideX, p.insideY, tx + ox, ty + oy, z)) return true;
    }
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
 * Directional field of view on one floor: a 200-degree cone of `range` tiles
 * around `facing`, plus a 360-degree awareness radius of 5.0 tiles. Occlusion
 * uses exact thin-wall ray traversal sampled at the tile centre and 4 inset
 * corners (permissive, so wall faces and doorways reveal properly).
 * Peeking through nearby windows expands vision into the room.
 * Vertical sightlines: a visible tile with no floor (open air beside an upper
 * storey, or a stairwell) also reveals the tile directly below it.
 * Returns dense global tile indices.
 */
export function computeFov(world: WorldGrid, ex: number, ey: number, z: number, facing: Vec2, range: number): number[] {
  const out: number[] = [];
  const r = Math.ceil(Math.max(range, AWARENESS_RADIUS)) + 1;
  const etx = Math.floor(ex);
  const ety = Math.floor(ey);
  const peeks = findNearbyWindowPeeks(world, ex, ey, z, facing);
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
      const visible = (tx === etx && ty === ety)
        || tileVisibleFrom(world, ex, ey, tx, ty, z)
        || (peeks.length > 0 && tileVisibleFromPeeks(world, peeks, tx, ty, z));
      if (!visible) continue;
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
  for (const i of previous) {
    const t = decodeIndex(world, i);
    world.set('seen', t.x, t.y, t.z, SeenState.FOG);
  }
  const set = new Set<number>();
  for (const i of next) {
    const t = decodeIndex(world, i);
    world.set('seen', t.x, t.y, t.z, SeenState.VISIBLE);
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
