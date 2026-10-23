import type { EdgeRef } from '../../core/types';
import type { Rng } from '../../core/rng';
import type { WorldGrid } from './chunk_manager';
import { ROOMS, type LootTable } from '../../data/buildings_registry';
import { furnitureByKey, furnitureDef } from '../../data/furniture_registry';
import { placeFurniture, removeFurniture, inRect, type Rect } from './world_builder';
import { edgeBlocksMovement, tileWalkable } from './tile_flags';
import { TileFlags } from '../../core/types';
import type { RoomPlan } from './building_gen';
import type { ContainerSpawn } from './map_types';
import type { ItemStack } from '../entities/inventory';
import { addItem } from '../entities/inventory';

/**
 * Constraint-based room furnisher: furniture goes flush against walls
 * (north/west walls preferred), never on door or stair clearance tiles, and
 * every free tile of the room must stay reachable from its entrances.
 */

const key = (x: number, y: number): string => `${x},${y}`;

/** Tiles on both sides of each door (clearance). */
export function doorClearance(doors: readonly EdgeRef[], z: number): Set<string> {
  const out = new Set<string>();
  for (const d of doors) {
    if (d.z !== z) continue;
    out.add(key(d.x, d.y));
    out.add(d.edge === 'N' ? key(d.x, d.y - 1) : key(d.x - 1, d.y));
  }
  return out;
}

function wallSide(world: WorldGrid, x: number, y: number, z: number): 'NW' | 'SE' | null {
  if (world.has(x, y, z, TileFlags.WALL_NORTH | TileFlags.WALL_WEST)) return 'NW';
  if (world.has(x, y + 1, z, TileFlags.WALL_NORTH) || world.has(x + 1, y, z, TileFlags.WALL_WEST)) return 'SE';
  return null;
}

/** Are all free tiles of the room (entrances included) one connected component? */
function roomConnected(world: WorldGrid, r: Rect, z: number, entrances: string[]): boolean {
  const free = (x: number, y: number): boolean => inRect(r, x, y) && tileWalkable(world, x, y, z);
  let total = 0;
  for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) if (free(x, y)) total++;
  const seen = new Set<string>();
  const queue: [number, number][] = [];
  // Seed from ONE entrance: every other entrance and free tile must join its component.
  for (const e of entrances) {
    const [x, y] = e.split(',').map(Number) as [number, number];
    if (free(x, y)) { seen.add(e); queue.push([x, y]); break; }
  }
  if (queue.length === 0) return total === 0;
  while (queue.length > 0) {
    const [x, y] = queue.pop() as [number, number];
    const steps: [number, number, number, number, 'N' | 'W'][] = [
      [x + 1, y, x + 1, y, 'W'], [x - 1, y, x, y, 'W'], [x, y + 1, x, y + 1, 'N'], [x, y - 1, x, y, 'N'],
    ];
    for (const [nx, ny, ex, ey, edge] of steps) {
      const k = key(nx, ny);
      if (seen.has(k) || !free(nx, ny) || edgeBlocksMovement(world, ex, ey, z, edge)) continue;
      seen.add(k);
      queue.push([nx, ny]);
    }
  }
  return seen.size === total;
}

export function rollLoot(rng: Rng, table: LootTable): ItemStack[] {
  const out: ItemStack[] = [];
  const rolls = rng.int(table.rolls[0], table.rolls[1]);
  for (let i = 0; i < rolls; i++) {
    const e = rng.weighted(table.entries, (it) => it.weight);
    addItem(out, e.itemId, rng.int(e.min, e.max));
  }
  return out;
}

export interface FurnishContext {
  world: WorldGrid;
  rng: Rng;
  blocked: Set<string>;      // clearance tiles (doors, stairs) for this floor
  entrances: string[];       // tiles from which the room must stay reachable
  containers: ContainerSpawn[];
}

/** Furnish one room; returns the containers created inside it. */
export function furnishRoom(fc: FurnishContext, room: RoomPlan): ContainerSpawn[] {
  const { world, rng } = fc;
  const def = ROOMS[room.type];
  const r = room.rect;
  const z = room.z;
  const nw: [number, number][] = [];
  const se: [number, number][] = [];
  for (let y = r.y0; y < r.y1; y++) {
    for (let x = r.x0; x < r.x1; x++) {
      if (fc.blocked.has(key(x, y)) || !world.has(x, y, z, TileFlags.SOLID_FLOOR)) continue;
      if (world.has(x, y, z, TileFlags.BLOCKS_MOVEMENT)) continue;
      const side = wallSide(world, x, y, z);
      if (side === 'NW') nw.push([x, y]);
      else if (side === 'SE') se.push([x, y]);
    }
  }
  const candidates = [...rng.shuffle(nw), ...rng.shuffle(se)];
  const made: ContainerSpawn[] = [];
  for (const rule of def.furniture) {
    const want = rng.int(rule.min, rule.max);
    const fid = furnitureByKey(rule.key).id;
    for (let n = 0; n < want; n++) {
      const idx = candidates.findIndex(([x, y]) => {
        placeFurniture(world, x, y, z, fid);
        if (roomConnected(world, r, z, fc.entrances)) return true;
        removeFurniture(world, x, y, z);
        return false;
      });
      if (idx < 0) break;
      const [x, y] = candidates.splice(idx, 1)[0] as [number, number];
      if (furnitureDef(fid)?.container) {
        const c: ContainerSpawn = { x, y, z, loot: rollLoot(rng, def.loot) };
        made.push(c);
        fc.containers.push(c);
      }
    }
  }
  return made;
}
