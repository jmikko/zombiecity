import { Rng } from '../../core/rng';
import { TileFlags, type EdgeRef } from '../../core/types';
import { WorldGrid } from './chunk_manager';
import { FloorMat } from '../../data/materials';
import { BUILDINGS, NEIGHBORHOOD_LOTS, CAR_LOOT, type BuildingKind } from '../../data/buildings_registry';
import { furnitureByKey } from '../../data/furniture_registry';
import { paintGround, placeFurniture, inRect, type Rect } from './world_builder';
import { generateBuilding, type BuildingPlan } from './building_gen';
import { furnishRoom, doorClearance, rollLoot, type FurnishContext } from './furnisher';
import { runEntry, runLanding, type Dir4 } from './stairs';
import { tileWalkable } from './tile_flags';
import type { MapResult, ContainerSpawn, BuildingInfo } from './map_types';
import { addItem } from '../entities/inventory';
import { populate } from './proc_population';
import { addStoryLoot } from './story_notes';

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

export function placeInLot(rng: Rng, lot: Rect, kind: BuildingKind, front: Dir4): Rect {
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

export function frontPath(world: WorldGrid, plan: BuildingPlan, lot: Rect): void {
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

export function furnishBuilding(world: WorldGrid, rng: Rng, plan: BuildingPlan, containers: ContainerSpawn[]): void {
  const first = containers.length;
  const pending = [...BUILDINGS[plan.kind].guaranteed];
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
      const g = pending.find((it) => it.room === room.type);
      if (g && made[0]) {
        for (const it of g.items) addItem(made[0].loot, it.itemId, it.count);
        made[0].keep = g.items.map((it) => it.itemId);
        pending.splice(pending.indexOf(g), 1);
      }
    }
  }
  // A guaranteed room that got no container still delivers: any container of the building, else a crate.
  for (const g of pending) {
    let c = containers.slice(first)[0];
    if (!c) {
      const room = plan.rooms.find((r) => r.type === g.room && r.z === 0) ?? plan.rooms.find((r) => r.z === 0);
      const spot = room && freeInteriorTile(world, room.rect, plan.doors);
      if (!spot) continue;
      placeFurniture(world, spot.x, spot.y, 0, furnitureByKey('CRATE').id);
      c = { x: spot.x, y: spot.y, z: 0, loot: [] };
      containers.push(c);
    }
    for (const it of g.items) addItem(c.loot, it.itemId, it.count);
    c.keep = [...(c.keep ?? []), ...g.items.map((it) => it.itemId)];
  }
}

function freeInteriorTile(world: WorldGrid, r: Rect, doors: readonly EdgeRef[]): { x: number; y: number } | null {
  const clear = doorClearance(doors, 0);
  for (let y = r.y0; y < r.y1; y++) {
    for (let x = r.x0; x < r.x1; x++) {
      if (clear.has(`${x},${y}`) || !tileWalkable(world, x, y, 0) || world.has(x, y, 0, TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN)) continue;
      return { x, y };
    }
  }
  return null;
}

function decorateOutdoors(world: WorldGrid, rng: Rng, lots: Rect[], containers: ContainerSpawn[]): void {
  const tree = furnitureByKey('TREE').id;
  const bush = furnitureByKey('BUSH').id;
  const carKeys = ['CAR', 'CAR_RED', 'CAR_WHITE', 'CAR_TAXI', 'CAR_POLICE', 'VAN', 'TRUCK'] as const;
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
    placeFurniture(world, x, y, 0, furnitureByKey(rng.pick(carKeys)).id);
    containers.push({ x, y, z: 0, loot: rollLoot(rng, CAR_LOOT) });
  }
}

/** Two fuel pumps on the forecourt in front of each gas station. */
function placePumps(world: WorldGrid, rng: Rng, plans: BuildingPlan[], lots: Rect[]): void {
  const pump = furnitureByKey('PUMP').id;
  for (const p of plans.filter((it) => it.kind === 'GAS_STATION')) {
    const lot = lots.find((l) => inRect(l, p.rect.x0, p.rect.y0));
    if (!lot) continue;
    let placed = 0;
    for (let tries = 0; tries < 60 && placed < 2; tries++) {
      const x = rng.int(lot.x0 + 1, lot.x1 - 2);
      const y = rng.int(lot.y0 + 1, lot.y1 - 2);
      if (inRect({ x0: p.rect.x0 - 1, y0: p.rect.y0 - 1, x1: p.rect.x1 + 1, y1: p.rect.y1 + 1 }, x, y)) continue;
      if (world.get('floorId', x, y, 0) !== FloorMat.GRASS || world.has(x, y, 0, TileFlags.BLOCKS_MOVEMENT)) continue;
      world.set('floorId', x, y, 0, FloorMat.CONCRETE);
      placeFurniture(world, x, y, 0, pump);
      placed++;
    }
  }
}

/** Lock some front doors: 40% of houses, 60% of other buildings, never the player's home. */
export function lockFrontDoors(world: WorldGrid, rng: Rng, plans: BuildingPlan[], home: BuildingPlan | undefined): void {
  for (const p of plans) {
    if (p === home || !rng.chance(p.kind === 'HOUSE' ? 0.4 : 0.6)) continue;
    const d = p.frontDoor;
    world.addFlags(d.x, d.y, d.z, d.edge === 'N' ? TileFlags.LOCKED_NORTH : TileFlags.LOCKED_WEST);
  }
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

  placePumps(world, rng, plans, lots);
  const pop = populate(world, rng, plans);
  lockFrontDoors(world, rng, plans, pop.home);
  addStoryLoot((seed ^ 0x5701) >>> 0, plans, containers, pop.home);
  const buildings: BuildingInfo[] = plans.map((p) => ({ id: p.id, kind: p.kind, rect: p.rect, floors: p.floors }));
  return { world, playerSpawn: pop.playerSpawn, containers, zombieSpawns: pop.zombieSpawns, npcSpawns: pop.npcSpawns, buildings };
}
