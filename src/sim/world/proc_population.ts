import type { Rng } from '../../core/rng';
import { TileFlags, type Vec3 } from '../../core/types';
import type { WorldGrid } from './chunk_manager';
import { ZOMBIES, ZOMBIE_TYPES } from '../../data/zombies_registry';
import type { Rect } from './world_builder';
import { tileWalkable } from './tile_flags';
import type { BuildingPlan } from './building_gen';
import type { NpcSpawn, ZombieSpawn } from './map_types';

/** Who lives in the generated neighbourhood: player home, zombies, survivors, a raider gang. */

export interface Population {
  home: BuildingPlan | undefined;
  playerSpawn: Vec3;
  zombieSpawns: ZombieSpawn[];
  npcSpawns: NpcSpawn[];
}

export function randomTile(rng: Rng, world: WorldGrid, pred: (x: number, y: number, z: number) => boolean, z = 0): Vec3 | null {
  for (let i = 0; i < 400; i++) {
    const x = rng.int(0, world.width - 1);
    const y = rng.int(0, world.height - 1);
    if (pred(x, y, z)) return { x: x + 0.5, y: y + 0.5, z };
  }
  return null;
}

/** Random free tile inside a rectangle (rooms): sample the rect itself, not the whole map. */
export function randomTileIn(rng: Rng, r: Rect, pred: (x: number, y: number, z: number) => boolean, z: number): Vec3 | null {
  for (let i = 0; i < 200; i++) {
    const x = rng.int(r.x0, r.x1 - 1);
    const y = rng.int(r.y0, r.y1 - 1);
    if (pred(x, y, z)) return { x: x + 0.5, y: y + 0.5, z };
  }
  return null;
}

export function populate(world: WorldGrid, rng: Rng, plans: BuildingPlan[]): Population {
  const isFree = (x: number, y: number, z: number): boolean => tileWalkable(world, x, y, z) &&
    !world.has(x, y, z, TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN);
  const inBuilding = (p: BuildingPlan, z = 0): Vec3 | null => {
    const room = rng.pick(p.rooms.filter((r) => r.z === z).length > 0 ? p.rooms.filter((r) => r.z === z) : p.rooms);
    return randomTileIn(rng, room.rect, isFree, room.z);
  };
  const houses = plans.filter((p) => p.kind === 'HOUSE');
  const home = houses.sort((a, b) => Math.abs(a.rect.x0 - 44) + Math.abs(a.rect.y0 - 44) - (Math.abs(b.rect.x0 - 44) + Math.abs(b.rect.y0 - 44)))[0] ?? plans[0];
  let playerSpawn: Vec3 = { x: 46.5, y: 46.5, z: 0 };
  if (home) {
    const living = home.rooms.find((r) => r.z === 0) ?? home.rooms[0];
    const t = living && randomTileIn(rng, living.rect, isFree, 0);
    if (t) playerSpawn = t;
  }
  const farFromPlayer = (x: number, y: number): boolean => Math.hypot(x - playerSpawn.x, y - playerSpawn.y) > 14;
  const zombieSpawns: ZombieSpawn[] = [];
  const type = (): string => rng.weighted(ZOMBIE_TYPES, (t) => ZOMBIES[t].spawnWeight);
  for (let i = 0; i < 30; i++) {
    const t = randomTile(rng, world, (x, y, z) => isFree(x, y, z) && !world.has(x, y, z, TileFlags.INTERIOR_TILE) && farFromPlayer(x, y));
    if (t) zombieSpawns.push({ ...t, type: type(), dormant: rng.chance(0.55) });
  }
  for (const p of plans) {
    if (p === home) continue;
    for (let i = 0; i < rng.int(0, 2); i++) {
      const t = inBuilding(p, rng.int(0, p.floors - 1));
      if (t) zombieSpawns.push({ ...t, type: type(), dormant: true });
    }
    if (p.kind === 'POLICE_STATION') {
      for (let i = 0; i < 2; i++) {
        const t = inBuilding(p, 0);
        if (t) zombieSpawns.push({ ...t, type: 'RIOT', dormant: true });
      }
    }
  }
  const npcSpawns: NpcSpawn[] = [];
  const spawnIn = (p: BuildingPlan | undefined, archetype: string, groupId = 0): void => {
    const t = p && inBuilding(p, 0);
    if (t) npcSpawns.push({ ...t, archetype, groupId });
  };
  const grocery = plans.find((p) => p.kind === 'GROCERY') ?? plans[plans.length - 1];
  spawnIn(grocery, 'FRIENDLY_TRADER');
  const far = plans.filter((p) => p !== grocery && p !== home && farFromPlayer(p.rect.x0, p.rect.y0));
  if (far.length > 0) spawnIn(rng.pick(far), 'CAUTIOUS_NEUTRAL');
  // A raider gang holes up in the school or church (or any far building).
  const camp = far.find((p) => p.kind === 'SCHOOL') ?? far.find((p) => p.kind === 'CHURCH') ?? far[far.length - 1];
  const gang = rng.int(2, 3);
  for (let i = 0; i < gang; i++) spawnIn(camp, 'HOSTILE_RAIDER', 1);
  return { home, playerSpawn, zombieSpawns, npcSpawns };
}
