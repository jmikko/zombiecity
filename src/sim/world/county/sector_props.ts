import { TileFlags, type Vec3 } from '../../../core/types';
import { FloorMat } from '../../../data/materials';
import { furnitureByKey } from '../../../data/furniture_registry';
import type { LootTable } from '../../../data/buildings_registry';
import { ZOMBIES, ZOMBIE_TYPES, type ZombieType } from '../../../data/zombies_registry';
import { placeFurniture, inRect, type Rect } from '../world_builder';
import type { BuildingPlan } from '../building_gen';
import { rollLoot } from '../furnisher';
import { tileWalkable, setEdgeStructure } from '../tile_flags';
import type { Dir4 } from '../stairs';
import { SECTOR_SIZE } from './county_plan';
import { sectorRect, setFloor, type SectorCtx } from './sector_common';

/** Sector dressing: driveways, props, trees, fences and the undead population. */

/** Side of a rect facing the nearest road / path tile (scans one tile outside each side). */
export function facingRoad(ctx: SectorCtx, r: Rect): Dir4 {
  const w = ctx.world;
  const roadish = (x: number, y: number): boolean => {
    const f = w.get('floorId', x, y, 0);
    return f === FloorMat.ASPHALT || f === FloorMat.SIDEWALK || f === FloorMat.ROAD_LINE || f === FloorMat.GRAVEL;
  };
  const score = (side: Dir4): number => {
    let n = 0;
    for (let d = 1; d <= 6; d++) {
      for (let t = 0; t < 12; t++) {
        const along = side === 'N' || side === 'S' ? r.x0 + Math.floor(((r.x1 - r.x0) * t) / 12) : r.y0 + Math.floor(((r.y1 - r.y0) * t) / 12);
        const x = side === 'W' ? r.x0 - d : side === 'E' ? r.x1 - 1 + d : along;
        const y = side === 'N' ? r.y0 - d : side === 'S' ? r.y1 - 1 + d : along;
        if (roadish(x, y)) n += 7 - d;
      }
    }
    return n;
  };
  const sides: Dir4[] = ['S', 'N', 'E', 'W'];
  return sides.reduce((best, s) => (score(s) > score(best) ? s : best), 'S' as Dir4);
}

/** Gravel driveway from a building's front door straight out until it meets a road (max 40 tiles). */
export function driveway(ctx: SectorCtx, plan: BuildingPlan, mat: number = FloorMat.GRAVEL): void {
  const d = plan.frontDoor;
  const out = d.edge === 'N' ? (d.y === plan.rect.y0 ? { x: d.x, y: d.y - 1, dx: 0, dy: -1 } : { x: d.x, y: d.y, dx: 0, dy: 1 })
    : (d.x === plan.rect.x0 ? { x: d.x - 1, y: d.y, dx: -1, dy: 0 } : { x: d.x, y: d.y, dx: 1, dy: 0 });
  const w = ctx.world;
  for (let i = 0; i < 40; i++) {
    const x = out.x + out.dx * i;
    const y = out.y + out.dy * i;
    if (!inRect(sectorRect(ctx), x, y)) return;
    const f = w.get('floorId', x, y, 0);
    if (f === FloorMat.ASPHALT || f === FloorMat.ROAD_LINE || f === FloorMat.SIDEWALK || f === FloorMat.BRIDGE || f === FloorMat.WATER) return;
    if (w.has(x, y, 0, TileFlags.INTERIOR_TILE | TileFlags.BLOCKS_MOVEMENT)) return;
    if (i > 0 && f === mat) return;
    setFloor(w, x, y, mat);
  }
}

/** Outdoor prop (with optional loot container). */
export function prop(ctx: SectorCtx, key: string, x: number, y: number, loot?: LootTable): boolean {
  const w = ctx.world;
  if (!tileWalkable(w, x, y, 0) || w.has(x, y, 0, TileFlags.INTERIOR_TILE)) return false;
  if (w.get('floorId', x, y, 0) === FloorMat.BRIDGE) return false;
  const def = furnitureByKey(key);
  placeFurniture(w, x, y, 0, def.id);
  if (key === 'GENERATOR' || key === 'RAIN_BARREL') ctx.features.push({ key, x, y, z: 0 });
  if (def.container) ctx.containers.push({ x, y, z: 0, loot: loot ? rollLoot(ctx.rng, loot) : [] });
  return true;
}

/** Trees and bushes over natural ground, never on roads, near doors or in water. */
export function scatterTrees(ctx: SectorCtx, density: (x: number, y: number) => number): void {
  const w = ctx.world;
  const tree = furnitureByKey('TREE').id;
  const bush = furnitureByKey('BUSH').id;
  const natural = new Set<number>([FloorMat.GRASS, FloorMat.FOREST, FloorMat.DIRT]);
  for (let y = ctx.oy + 1; y < ctx.oy + SECTOR_SIZE - 1; y++) {
    for (let x = ctx.ox + 1; x < ctx.ox + SECTOR_SIZE - 1; x++) {
      if (!natural.has(w.get('floorId', x, y, 0)) || w.has(x, y, 0, TileFlags.BLOCKS_MOVEMENT | TileFlags.INTERIOR_TILE)) continue;
      if (ctx.rng.next() >= density(x, y)) continue;
      // Keep a tile of air around buildings so doors and windows stay usable.
      let nearBuilding = false;
      for (let dy = -2; dy <= 2 && !nearBuilding; dy++) for (let dx = -2; dx <= 2; dx++) if (w.has(x + dx, y + dy, 0, TileFlags.INTERIOR_TILE)) { nearBuilding = true; break; }
      if (nearBuilding) continue;
      placeFurniture(w, x, y, 0, ctx.rng.chance(0.75) ? tree : bush);
    }
  }
}

export function pickZombieType(ctx: SectorCtx, extra?: Partial<Record<ZombieType, number>>): ZombieType {
  return ctx.rng.weighted(ZOMBIE_TYPES, (t) => (extra?.[t] ?? 0) + ZOMBIES[t].spawnWeight);
}

/** Zombies on free outdoor tiles (dormant share 55 %) and a few inside each building. */
export function populateZombies(ctx: SectorCtx, outdoor: number, perBuilding: [number, number], extra?: Partial<Record<ZombieType, number>>): void {
  const w = ctx.world;
  const n = Math.round(outdoor * ctx.density);
  for (let i = 0; i < n; i++) {
    for (let t = 0; t < 12; t++) {
      const x = ctx.rng.int(ctx.ox, ctx.ox + SECTOR_SIZE - 1);
      const y = ctx.rng.int(ctx.oy, ctx.oy + SECTOR_SIZE - 1);
      if (!tileWalkable(w, x, y, 0) || w.has(x, y, 0, TileFlags.INTERIOR_TILE)) continue;
      ctx.zombieSpawns.push({ x: x + 0.5, y: y + 0.5, z: 0, type: pickZombieType(ctx, extra), dormant: ctx.rng.chance(0.55) });
      break;
    }
  }
  for (const b of ctx.buildings) {
    if (b === ctx.home) continue;
    const k = Math.round(ctx.rng.int(perBuilding[0], perBuilding[1]) * ctx.density);
    for (let i = 0; i < k; i++) {
      const t = tileInBuilding(ctx, b, ctx.rng.int(0, b.floors - 1));
      if (t) ctx.zombieSpawns.push({ ...t, type: pickZombieType(ctx, extra), dormant: true });
    }
  }
}

export function tileInBuilding(ctx: SectorCtx, b: BuildingPlan, z: number): Vec3 | null {
  const rooms = b.rooms.filter((r) => r.z === z);
  const room = ctx.rng.pick(rooms.length > 0 ? rooms : b.rooms);
  for (let i = 0; i < 60; i++) {
    const x = ctx.rng.int(room.rect.x0, room.rect.x1 - 1);
    const y = ctx.rng.int(room.rect.y0, room.rect.y1 - 1);
    if (tileWalkable(ctx.world, x, y, room.z) && !ctx.world.has(x, y, room.z, TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN)) return { x: x + 0.5, y: y + 0.5, z: room.z };
  }
  return null;
}

/** Wooden / chain-link fence around a rect, leaving gaps at the given local positions. */
export function fenceRect(ctx: SectorCtx, r: Rect, mat: number, gaps: (x: number, y: number) => boolean): void {
  const w = ctx.world;
  for (let x = r.x0; x < r.x1; x++) {
    if (!gaps(x, r.y0)) setEdgeStructure(w, { x, y: r.y0, z: 0, edge: 'N' }, 'WALL', mat);
    if (!gaps(x, r.y1 - 1)) setEdgeStructure(w, { x, y: r.y1, z: 0, edge: 'N' }, 'WALL', mat);
  }
  for (let y = r.y0; y < r.y1; y++) {
    if (!gaps(r.x0, y)) setEdgeStructure(w, { x: r.x0, y, z: 0, edge: 'W' }, 'WALL', mat);
    if (!gaps(r.x1 - 1, y)) setEdgeStructure(w, { x: r.x1, y, z: 0, edge: 'W' }, 'WALL', mat);
  }
}


const TRADER_PLACES = ['GROCERY', 'DINER', 'GAS_STATION', 'MOTEL'];
const RAIDER_PLACES = ['WAREHOUSE', 'FACTORY', 'BARN', 'MOTEL', 'TRAILER', 'DINER', 'SCHOOL', 'CHURCH', 'FARMHOUSE'];

/** Put the sector's planned survivors into fitting buildings (gangs share one hideout). */
export function placeNpcs(ctx: SectorCtx): void {
  const hideouts = new Map<number, BuildingPlan | null>();
  const pool = ctx.buildings.filter((b) => b !== ctx.home);
  const area = (b: BuildingPlan): number => (b.rect.x1 - b.rect.x0) * (b.rect.y1 - b.rect.y0);
  for (const n of ctx.sp.npcs) {
    let b: BuildingPlan | null = null;
    if (n.archetype === 'HOSTILE_RAIDER') {
      if (!hideouts.has(n.groupId)) {
        const fav = pool.filter((p) => RAIDER_PLACES.includes(p.kind)).sort((p, q) => area(q) - area(p));
        hideouts.set(n.groupId, fav[0] ?? pool.sort((p, q) => area(q) - area(p))[0] ?? null);
      }
      b = hideouts.get(n.groupId) ?? null;
    } else if (n.archetype === 'FRIENDLY_TRADER') {
      b = pool.find((p) => TRADER_PLACES.includes(p.kind)) ?? (pool.length > 0 ? ctx.rng.pick(pool) : null);
    } else if (pool.length > 0) {
      b = ctx.rng.pick(pool);
    }
    let t: Vec3 | null = b ? tileInBuilding(ctx, b, 0) : null;
    for (let i = 0; !t && i < 40; i++) {
      const x = ctx.rng.int(ctx.ox + 4, ctx.ox + SECTOR_SIZE - 5);
      const y = ctx.rng.int(ctx.oy + 4, ctx.oy + SECTOR_SIZE - 5);
      if (tileWalkable(ctx.world, x, y, 0)) t = { x: x + 0.5, y: y + 0.5, z: 0 };
    }
    if (t) ctx.npcSpawns.push({ ...t, archetype: n.archetype, groupId: n.groupId });
  }
}
