import type { GameState, UndergroundRegion } from '../game_state';
import { allocId } from '../game_state';
import type { Vec2 } from '../../core/types';
import { TileFlags } from '../../core/types';
import { FloorMat, WallMat } from '../../data/materials';
import type { Container } from '../entities/inventory';
import { spawnZombie } from '../spawn_entities';

/** Checks whether a coordinate lies within a subterranean basement or fortified bunker. */
export function isUnderground(state: GameState, x: number, y: number, z: number): boolean {
  if (!state.undergroundRegions || state.undergroundRegions.length === 0) return false;
  const fz = Math.floor(z);
  return state.undergroundRegions.some(
    (r) => x >= r.minX && x < r.maxX && y >= r.minY && y < r.maxY && fz === r.z,
  );
}

export interface BunkerOptions {
  doorAt?: Vec2;
  spawnLurkers?: boolean;
}

/** Carve a fortified underground storm shelter or military bunker with pitch-black darkness. */
export function carveBunker(
  state: GameState,
  origin: Vec2,
  width: number,
  height: number,
  opts: BunkerOptions = {},
): UndergroundRegion {
  const w = state.world;
  const z = 0;
  const minX = Math.floor(origin.x);
  const minY = Math.floor(origin.y);
  const maxX = minX + width;
  const maxY = minY + height;

  // Carve interior tiles and floor
  for (let x = minX; x < maxX; x++) {
    for (let y = minY; y < maxY; y++) {
      w.set('floorId', x, y, z, FloorMat.CONCRETE);
      w.set('flags', x, y, z, TileFlags.SOLID_FLOOR | TileFlags.INTERIOR_TILE);
    }
  }

  // Carve north and west perimeter walls
  for (let x = minX; x < maxX; x++) {
    w.set('northId', x, minY, z, WallMat.CONCRETE);
    w.set('flags', x, minY, z, w.flags(x, minY, z) | TileFlags.WALL_NORTH | TileFlags.BLOCKS_MOVEMENT | TileFlags.BLOCKS_VISION);
  }
  for (let y = minY; y < maxY; y++) {
    w.set('westId', minX, y, z, WallMat.CONCRETE);
    w.set('flags', minX, y, z, w.flags(minX, y, z) | TileFlags.WALL_WEST | TileFlags.BLOCKS_MOVEMENT | TileFlags.BLOCKS_VISION);
  }

  // Southern perimeter (north edge of maxY)
  for (let x = minX; x < maxX; x++) {
    w.set('northId', x, maxY, z, WallMat.CONCRETE);
    w.set('flags', x, maxY, z, w.flags(x, maxY, z) | TileFlags.WALL_NORTH | TileFlags.BLOCKS_MOVEMENT | TileFlags.BLOCKS_VISION);
  }

  // Eastern perimeter (west edge of maxX)
  for (let y = minY; y < maxY; y++) {
    w.set('westId', maxX, y, z, WallMat.CONCRETE);
    w.set('flags', maxX, y, z, w.flags(maxX, y, z) | TileFlags.WALL_WEST | TileFlags.BLOCKS_MOVEMENT | TileFlags.BLOCKS_VISION);
  }

  // Install heavy steel blast door at door location
  const dx = opts.doorAt ? Math.floor(opts.doorAt.x) : minX + Math.floor(width / 2);
  const dy = opts.doorAt ? Math.floor(opts.doorAt.y) : minY;
  w.set('northId', dx, dy, z, WallMat.METAL);
  w.set('flags', dx, dy, z, (w.flags(dx, dy, z) & ~TileFlags.WALL_NORTH) | TileFlags.DOOR_NORTH | TileFlags.BLOCKS_MOVEMENT | TileFlags.BLOCKS_VISION);
  w.set('edgeHpN', dx, dy, z, 100);

  // Add bunker survival crate
  const crate: Container = {
    id: allocId(state),
    name: 'Bunker Supply Crate',
    x: minX + 1,
    y: minY + 1,
    z,
    searched: false,
    items: [
      { itemId: 'CannedBeans', count: 4 },
      { itemId: 'WaterBottle', count: 3 },
      { itemId: 'Ammo9mm', count: 40 },
      { itemId: 'Flashlight', count: 1 },
      { itemId: 'Battery', count: 2 },
    ],
  };
  state.containers.push(crate);

  // Lurkers
  if (opts.spawnLurkers !== false) {
    const lx = minX + Math.floor(width / 2);
    const ly = minY + Math.floor(height / 2);
    const zomb = spawnZombie(state, 'CRAWLER', { x: lx, y: ly, z }, true);
    zomb.ai.mode = 'DORMANT';
  }

  const region: UndergroundRegion = { minX, minY, maxX, maxY, z };
  state.undergroundRegions ??= [];
  state.undergroundRegions.push(region);

  return region;
}
