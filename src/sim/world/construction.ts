import type { EdgeRef } from '../../core/types';
import type { WorldGrid } from './chunk_manager';
import {
  EDGE_MASKS, MAX_BARRICADE_HP, PLANK_HP, barricadeHp, edgeMidpoint, edgeStructure, isEdgeOpen, isLocked,
  type EdgeStructure,
} from './tile_flags';
import { countOf, removeItem, type ItemStack } from '../entities/inventory';
import { dist } from '../../core/vec';

/** Doors, windows, barricades and structural damage. */

export const BARRICADE_TIME = 1.6;           // sim seconds per plank at Carpentry 0
export const NAILS_PER_PLANK = 2;

export interface EdgeCandidate { ref: EdgeRef; kind: EdgeStructure; distance: number; }

/** Door/window edges within `reach` of a point on level z, nearest (and most in front) first. */
export function nearbyOpenings(
  world: WorldGrid, x: number, y: number, z: number, reach: number, facingX = 0, facingY = 0,
): EdgeCandidate[] {
  const out: EdgeCandidate[] = [];
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  for (let yy = ty - 2; yy <= ty + 2; yy++) {
    for (let xx = tx - 2; xx <= tx + 2; xx++) {
      for (const edge of ['N', 'W'] as const) {
        const kind = edgeStructure(world, xx, yy, z, edge);
        if (kind !== 'DOOR' && kind !== 'WINDOW') continue;
        const ref: EdgeRef = { x: xx, y: yy, z, edge };
        const m = edgeMidpoint(ref);
        const d = dist(x, y, m.x, m.y);
        if (d > reach) continue;
        // Prefer edges in front of the actor.
        const front = (m.x - x) * facingX + (m.y - y) * facingY;
        out.push({ ref, kind, distance: d - Math.max(0, front) * 0.5 });
      }
    }
  }
  return out.sort((a, b) => a.distance - b.distance);
}

function flagsFor(ref: EdgeRef): { open: number; broken: number } {
  const m = EDGE_MASKS[ref.edge];
  return { open: m.open, broken: m.broken };
}

/** Open or close an unbarricaded, intact door or window. Returns the new open state or null. */
export function toggleOpening(world: WorldGrid, ref: EdgeRef): boolean | null {
  const kind = edgeStructure(world, ref.x, ref.y, ref.z, ref.edge);
  if (kind !== 'DOOR' && kind !== 'WINDOW') return null;
  if (barricadeHp(world, ref.x, ref.y, ref.z, ref.edge) > 0) return null;
  const f = flagsFor(ref);
  if (world.has(ref.x, ref.y, ref.z, f.broken)) return null;
  if (isLocked(world, ref.x, ref.y, ref.z, ref.edge)) return null;
  if (world.has(ref.x, ref.y, ref.z, f.open)) {
    world.clearFlags(ref.x, ref.y, ref.z, f.open);
    return false;
  }
  world.addFlags(ref.x, ref.y, ref.z, f.open);
  return true;
}

export function isBroken(world: WorldGrid, ref: EdgeRef): boolean {
  return world.has(ref.x, ref.y, ref.z, flagsFor(ref).broken);
}

/** Smash a window outright (glass breaks, stays passable). */
export function smashWindow(world: WorldGrid, ref: EdgeRef): boolean {
  if (edgeStructure(world, ref.x, ref.y, ref.z, ref.edge) !== 'WINDOW') return false;
  if (isBroken(world, ref)) return false;
  const f = flagsFor(ref);
  world.clearFlags(ref.x, ref.y, ref.z, f.open);
  world.addFlags(ref.x, ref.y, ref.z, f.broken);
  world.set(ref.edge === 'N' ? 'edgeHpN' : 'edgeHpW', ref.x, ref.y, ref.z, 0);
  return true;
}

export type BarricadeCheck = 'OK' | 'NO_OPENING' | 'OPEN' | 'FULL' | 'NO_HAMMER' | 'NO_NAILS' | 'NO_PLANK';

/** Can a plank be nailed over this edge with these supplies? */
export function canBarricade(world: WorldGrid, ref: EdgeRef, items: readonly ItemStack[]): BarricadeCheck {
  const kind = edgeStructure(world, ref.x, ref.y, ref.z, ref.edge);
  if (kind !== 'DOOR' && kind !== 'WINDOW') return 'NO_OPENING';
  if (kind === 'DOOR' && isEdgeOpen(world, ref.x, ref.y, ref.z, ref.edge) && !isBroken(world, ref)) return 'OPEN';
  if (barricadeHp(world, ref.x, ref.y, ref.z, ref.edge) + PLANK_HP > MAX_BARRICADE_HP) return 'FULL';
  if (countOf(items, 'Hammer') < 1) return 'NO_HAMMER';
  if (countOf(items, 'Nails') < NAILS_PER_PLANK) return 'NO_NAILS';
  if (countOf(items, 'WoodenPlank') < 1) return 'NO_PLANK';
  return 'OK';
}

/** Consume 1 plank + 2 nails and add 25 HP of barricade (max 4 planks). */
export function addPlank(world: WorldGrid, ref: EdgeRef, items: ItemStack[]): number | null {
  if (canBarricade(world, ref, items) !== 'OK') return null;
  removeItem(items, 'WoodenPlank', 1);
  removeItem(items, 'Nails', NAILS_PER_PLANK);
  const field = ref.edge === 'N' ? 'barricadeN' : 'barricadeW';
  const hp = Math.min(MAX_BARRICADE_HP, world.get(field, ref.x, ref.y, ref.z) + PLANK_HP);
  world.set(field, ref.x, ref.y, ref.z, hp);
  // A window being boarded closes it.
  world.clearFlags(ref.x, ref.y, ref.z, flagsFor(ref).open);
  return hp;
}

export function plankCount(world: WorldGrid, ref: EdgeRef): number {
  return Math.ceil(barricadeHp(world, ref.x, ref.y, ref.z, ref.edge) / PLANK_HP);
}

export type DamageResult = 'NONE' | 'BARRICADE_HIT' | 'BARRICADE_DESTROYED' | 'STRUCTURE_HIT' | 'WINDOW_BROKEN' | 'DOOR_BROKEN';

/** Bash damage: barricade planks absorb first, then the door/window itself. */
export function damageEdge(world: WorldGrid, ref: EdgeRef, amount: number): DamageResult {
  const kind = edgeStructure(world, ref.x, ref.y, ref.z, ref.edge);
  if (kind !== 'DOOR' && kind !== 'WINDOW') return 'NONE';
  const bField = ref.edge === 'N' ? 'barricadeN' : 'barricadeW';
  const b = world.get(bField, ref.x, ref.y, ref.z);
  if (b > 0) {
    const left = Math.max(0, b - amount);
    world.set(bField, ref.x, ref.y, ref.z, Math.round(left));
    return left <= 0 ? 'BARRICADE_DESTROYED' : 'BARRICADE_HIT';
  }
  if (isBroken(world, ref) || isEdgeOpen(world, ref.x, ref.y, ref.z, ref.edge)) return 'NONE';
  const hField = ref.edge === 'N' ? 'edgeHpN' : 'edgeHpW';
  const hp = Math.max(0, world.get(hField, ref.x, ref.y, ref.z) - amount);
  world.set(hField, ref.x, ref.y, ref.z, Math.round(hp));
  if (hp > 0) return 'STRUCTURE_HIT';
  world.addFlags(ref.x, ref.y, ref.z, flagsFor(ref).broken);
  world.clearFlags(ref.x, ref.y, ref.z, EDGE_MASKS[ref.edge].locked);
  return kind === 'WINDOW' ? 'WINDOW_BROKEN' : 'DOOR_BROKEN';
}
