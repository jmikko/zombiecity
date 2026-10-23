import { Rng } from '../../core/rng';
import { TileFlags, type Vec3 } from '../../core/types';
import { WorldGrid } from './chunk_manager';
import { FloorMat } from '../../data/materials';
import { BUILDINGS, NEIGHBORHOOD_LOTS, CAR_LOOT, type BuildingKind } from '../../data/buildings_registry';
import { furnitureByKey } from '../../data/furniture_registry';
import { ZOMBIES, ZOMBIE_TYPES } from '../../data/zombies_registry';
import { paintGround, placeFurniture, inRect, type Rect } from './world_builder';
import { generateBuilding, type BuildingPlan } from './building_gen';
import { furnishRoom, doorClearance, rollLoot, type FurnishContext } from './furnisher';
import { runEntry, runLanding, type Dir4 } from './stairs';
import { tileWalkable } from './tile_flags';
import type { MapResult, ContainerSpawn, ZombieSpawn, NpcSpawn, BuildingInfo } from './map_types';
import { addItem } from '../entities/inventory';

/**
 * Hybrid procedural neighbourhood (96 x 96 tiles = 3 x 3 chunks):
 * a fixed street grid (main cross roads + minor roads, all reaching the map
 * edges so hordes arrive on streets) with 16 lots; each lot gets a seeded
 * building archetype (houses, clinic, hardware store, grocery) or a park.
 */

export const NEIGHBORHOOD_CHUNKS = 3;
const ROAD_BANDS: [number, number, number][] = [[19, 24, 3], [43, 50, 5], [72, 77, 3]]; // [start, end, asphalt width]
const BLOCKS: [number, number][] = [[0, 19], [24, 43], [50, 72], [77, 96]];

function paintRoads(world: WorldGrid): void {
  const size = world.width;
  for (const [a, b] of ROAD_BANDS) {
    for (const vertical of [false, true]) {
      const band: Rect = vertical ? { x0: a, y0: 0, x1: b, y1: size } : { x0: 0, y0: a, x1: size, y1: b };
      paintGround(world, band, FloorMat.SIDEWALK);
      const inner: Rect = vertical ? { x0: a + 1, y0: 0, x1: b - 1, y1: size } : { x0: 0, y0: a + 1, x1: size, y1: b - 1 };
      paintGround(world, inner, FloorMat.ASPHALT);
      const mid = Math.floor((a + b - 1) / 2);
      for (let t = 0; t < size; t += 3) {
        const x = vertical ? mid : t;
        const y = vertical ? t : mid;
        const crossing = ROAD_BANDS.some(([c, d]) => (vertical ? y : x) >= c && (vertical ? y : x) < d);
        if (!crossing) world.set('floorId', x, y, 0, FloorMat.ROAD_LINE);
      }
    }
  }
}

/** Side of a lot facing the nearest road (never the map border). */
function frontSide(lot: Rect, size: number): Dir4 {
  const opts: [Dir4, number][] = [];
  if (lot.y1 < size) opts.push(['S', lot.y1 === 43 || lot.y1 === 72 ? 0 : 1]);
  if (lot.y0 > 0) opts.push(['N', lot.y0 === 50 || lot.y0 === 24 ? 0 : 1]);
  if (lot.x1 < size) opts.push(['E', lot.x1 === 43 ? 0 : 2]);
  if (lot.x0 > 0) opts.push(['W', lot.x0 === 50 ? 0 : 2]);
  opts.sort((p, q) => p[1] - q[1]);
  return (opts[0] as [Dir4, number])[0];
}

function placeInLot(rng: Rng, lot: Rect, kind: BuildingKind, front: Dir4): Rect {
  const def = BUILDINGS[kind];
  const maxW = lot.x1 - lot.x0 - 4;
  const maxH = lot.y1 - lot.y0 - 4;
  const w = Math.min(maxW, rng.int(def.width[0], def.width[1]));
  const h = Math.min(maxH, rng.int(def.height[0], def.height[1]));
  // Sit near the street-facing side with a 2-tile front yard.
  const x0 = front === 'W' ? lot.x0 + 2 : front === 'E' ? lot.x1 - 2 - w : lot.x0 + 2 + rng.int(0, maxW - w);
  const y0 = front === 'N' ? lot.y0 + 2 : front === 'S' ? lot.y1 - 2 - h : lot.y0 + 2 + rng.int(0, maxH - h);
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

function frontPath(world: WorldGrid, plan: BuildingPlan, lot: Rect): void {
  const d = plan.frontDoor;
  const outside = d.edge === 'N' ? (d.y === plan.rect.y0 ? { x: d.x, y: d.y - 1, dx: 0, dy: -1 } : { x: d.x, y: d.y, dx: 0, dy: 1 })
    : (d.x === plan.rect.x0 ? { x: d.x - 1, y: d.y, dx: -1, dy: 0 } : { x: d.x, y: d.y, dx: 1, dy: 0 });
  let x = outside.x;
  let y = outside.y;
  while (inRect(lot, x, y)) {
    world.set('floorId', x, y, 0, FloorMat.SIDEWALK);
    x += outside.dx;
    y += outside.dy;
  }
}

function furnishBuilding(world: WorldGrid, rng: Rng, plan: BuildingPlan, containers: ContainerSpawn[]): void {
  for (let z = 0; z < plan.floors; z++) {
    const blocked = doorClearance(plan.doors, z);
    const stairTiles: string[] = [];
    if (plan.keepOut) {
      const k = plan.keepOut;
      for (let y = k.y0; y < k.y1; y++) for (let x = k.x0; x < k.x1; x++) blocked.add(`${x},${y}`);
      const run = world.stairs.find((s) => s.x === k.x0 && s.y === k.y0 + 3);
      if (run) {
        const e = z === 0 ? runEntry(run) : runLanding(run);
        stairTiles.push(`${e.x},${e.y}`);
      }
    }
    for (const room of plan.rooms.filter((r) => r.z === z)) {
      const entrances = [...blocked].filter((k) => {
        const [x, y] = k.split(',').map(Number) as [number, number];
        return inRect(room.rect, x, y) && tileWalkable(world, x, y, z) && !world.has(x, y, z, TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN);
      });
      const fc: FurnishContext = { world, rng, blocked, entrances: [...entrances, ...stairTiles], containers };
      const made = furnishRoom(fc, room);
      for (const g of BUILDINGS[plan.kind].guaranteed) {
        if (g.room === room.type && made[0] && !made[0].loot.some((s) => s.itemId === g.items[0]?.itemId)) {
          for (const it of g.items) addItem(made[0].loot, it.itemId, it.count);
        }
      }
    }
  }
}

function decorateOutdoors(world: WorldGrid, rng: Rng, lots: Rect[], containers: ContainerSpawn[]): void {
  const tree = furnitureByKey('TREE').id;
  const bush = furnitureByKey('BUSH').id;
  const car = furnitureByKey('CAR').id;
  const freeGrass = (x: number, y: number): boolean => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (world.get('floorId', x + dx, y + dy, 0) !== FloorMat.GRASS) return false;
      if (world.has(x + dx, y + dy, 0, TileFlags.BLOCKS_MOVEMENT | TileFlags.INTERIOR_TILE)) return false;
    }
    return true;
  };
  for (const lot of lots) {
    const n = rng.int(2, 6);
    for (let i = 0; i < n; i++) {
      const x = rng.int(lot.x0 + 1, lot.x1 - 2);
      const y = rng.int(lot.y0 + 1, lot.y1 - 2);
      if (freeGrass(x, y)) placeFurniture(world, x, y, 0, rng.chance(0.6) ? tree : bush);
    }
  }
  for (let i = 0; i < 14; i++) {
    const x = rng.int(2, world.width - 3);
    const y = rng.int(2, world.height - 3);
    if (world.get('floorId', x, y, 0) !== FloorMat.ASPHALT || world.has(x, y, 0, TileFlags.BLOCKS_MOVEMENT)) continue;
    placeFurniture(world, x, y, 0, car);
    containers.push({ x, y, z: 0, loot: rollLoot(rng, CAR_LOOT) });
  }
}

function randomTile(rng: Rng, world: WorldGrid, pred: (x: number, y: number, z: number) => boolean, z = 0): Vec3 | null {
  for (let i = 0; i < 400; i++) {
    const x = rng.int(0, world.width - 1);
    const y = rng.int(0, world.height - 1);
    if (pred(x, y, z)) return { x: x + 0.5, y: y + 0.5, z };
  }
  return null;
}

export function generateNeighborhood(seed: number): MapResult {
  const rng = new Rng(seed);
  const world = new WorldGrid(NEIGHBORHOOD_CHUNKS, NEIGHBORHOOD_CHUNKS);
  const size = world.width;
  paintGround(world, { x0: 0, y0: 0, x1: size, y1: size }, FloorMat.GRASS);
  paintRoads(world);
  const lots: Rect[] = [];
  for (const [y0, y1] of BLOCKS) for (const [x0, x1] of BLOCKS) lots.push({ x0, y0, x1, y1 });
  const kinds = rng.shuffle([...NEIGHBORHOOD_LOTS]);
  const plans: BuildingPlan[] = [];
  const containers: ContainerSpawn[] = [];
  const yards: Rect[] = [];
  lots.forEach((lot, i) => {
    const kind = kinds[i] ?? 'EMPTY';
    if (kind === 'EMPTY') { yards.push(lot); return; }
    const front = frontSide(lot, size);
    const rect = placeInLot(rng, lot, kind, front);
    const plan = generateBuilding(world, rng, plans.length + 1, kind, rect, front);
    frontPath(world, plan, lot);
    plans.push(plan);
    yards.push(lot);
  });
  for (const p of plans) furnishBuilding(world, rng, p, containers);
  decorateOutdoors(world, rng, yards, containers);

  const isFree = (x: number, y: number, z: number): boolean => tileWalkable(world, x, y, z) &&
    !world.has(x, y, z, TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN);
  const houses = plans.filter((p) => p.kind === 'HOUSE');
  const home = houses.sort((a, b) => Math.abs(a.rect.x0 - 44) + Math.abs(a.rect.y0 - 44) - (Math.abs(b.rect.x0 - 44) + Math.abs(b.rect.y0 - 44)))[0] ?? plans[0];
  let playerSpawn: Vec3 = { x: 46.5, y: 46.5, z: 0 };
  if (home) {
    const living = home.rooms.find((r) => r.z === 0) ?? home.rooms[0];
    const t = living && randomTile(rng, world, (x, y, z) => inRect(living.rect, x, y) && isFree(x, y, z), 0);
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
      const room = rng.pick(p.rooms);
      const t = randomTile(rng, world, (x, y, z) => inRect(room.rect, x, y) && isFree(x, y, z), room.z);
      if (t) zombieSpawns.push({ ...t, type: type(), dormant: true });
    }
  }
  const npcSpawns: NpcSpawn[] = [];
  const grocery = plans.find((p) => p.kind === 'GROCERY') ?? plans[plans.length - 1];
  const spawnIn = (p: BuildingPlan | undefined, archetype: string): void => {
    if (!p) return;
    const room = p.rooms.find((r) => r.z === 0) ?? p.rooms[0];
    const t = room && randomTile(rng, world, (x, y, z) => inRect(room.rect, x, y) && isFree(x, y, z), 0);
    if (t) npcSpawns.push({ ...t, archetype });
  };
  spawnIn(grocery, 'FRIENDLY_TRADER');
  if (rng.chance(0.75)) {
    const others = plans.filter((p) => p !== grocery && p !== home && farFromPlayer(p.rect.x0, p.rect.y0));
    if (others.length > 0) spawnIn(rng.pick(others), rng.chance(0.5) ? 'CAUTIOUS_NEUTRAL' : 'HOSTILE_RAIDER');
  }
  const buildings: BuildingInfo[] = plans.map((p) => ({ id: p.id, kind: p.kind, rect: p.rect, floors: p.floors }));
  return { world, playerSpawn, containers, zombieSpawns, npcSpawns, buildings };
}
