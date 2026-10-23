import { describe, it, expect } from 'vitest';
import { WorldGrid, CHUNK_SIZE, CHUNK_LEVELS } from '../src/sim/world/chunk_manager';
import { TileFlags, SeenState } from '../src/core/types';
import { buildTestMap, TEST_HOUSE, TEST_DOOR } from '../src/sim/world/test_map';
import { edgeStructure, edgeBlocksMovement, edgeBlocksVision } from '../src/sim/world/tile_flags';
import { runLanding } from '../src/sim/world/stairs';

describe('WorldGrid / chunk storage', () => {
  it('uses 32x32x4 chunks', () => {
    expect(CHUNK_SIZE).toBe(32);
    expect(CHUNK_LEVELS).toBe(4);
    const w = new WorldGrid(3, 2);
    expect(w.width).toBe(96);
    expect(w.height).toBe(64);
    expect(w.chunks.length).toBe(6);
  });

  it('reads and writes across chunk boundaries', () => {
    const w = new WorldGrid(2, 2);
    w.addFlags(31, 31, 0, TileFlags.SOLID_FLOOR);
    w.addFlags(32, 31, 3, TileFlags.WALL_WEST);
    w.set('floorId', 63, 63, 2, 7);
    expect(w.has(31, 31, 0, TileFlags.SOLID_FLOOR)).toBe(true);
    expect(w.has(32, 31, 3, TileFlags.WALL_WEST)).toBe(true);
    expect(w.has(32, 31, 2, TileFlags.WALL_WEST)).toBe(false);
    expect(w.get('floorId', 63, 63, 2)).toBe(7);
    expect(w.chunkAt(32, 31)).toBe(w.chunks[1]);
  });

  it('treats out-of-bounds as empty air and ignores writes', () => {
    const w = new WorldGrid(1, 1);
    w.set('flags', -1, 0, 0, 5);
    w.set('flags', 0, 0, 4, 5);
    expect(w.flags(-1, 0, 0)).toBe(0);
    expect(w.flags(32, 0, 0)).toBe(0);
    expect(w.inBounds(0, 0, 4)).toBe(false);
  });

  it('round-trips through serialisable data', () => {
    const { world } = buildTestMap();
    world.set('seen', 14, 17, 0, SeenState.FOG);
    const copy = WorldGrid.fromData(JSON.parse(JSON.stringify(world.toData())));
    expect(copy.getCell(14, 18, 0)).toEqual(world.getCell(14, 18, 0));
    expect(copy.getCell(14, 17, 0).seenState).toBe(SeenState.FOG);
    expect(copy.stairs).toEqual(world.stairs);
  });
});

describe('Phase 1 test map', () => {
  const { world } = buildTestMap();

  it('has a 2-storey house with roof and interior flags', () => {
    for (const z of [0, 1]) {
      expect(world.has(12, 12, z, TileFlags.INTERIOR_TILE)).toBe(true);
      expect(world.has(15, 15, z, TileFlags.SOLID_FLOOR)).toBe(true);
    }
    expect(world.has(15, 15, 2, TileFlags.ROOF)).toBe(true);
    expect(world.has(9, 12, 0, TileFlags.INTERIOR_TILE)).toBe(false);
    expect(world.get('buildingId', 15, 15, 1)).toBe(1);
    expect(TEST_HOUSE).toEqual({ x0: 10, y0: 10, x1: 18, y1: 18 });
  });

  it('places the front door on (14, 18, 0) and walls around it', () => {
    expect(edgeStructure(world, TEST_DOOR.x, TEST_DOOR.y, 0, 'N')).toBe('DOOR');
    expect(edgeStructure(world, 13, 18, 0, 'N')).toBe('WALL');
    expect(edgeStructure(world, 10, 13, 0, 'W')).toBe('WALL');
    expect(edgeBlocksMovement(world, 14, 18, 0, 'N')).toBe(true); // closed door
    expect(edgeBlocksVision(world, 14, 18, 0, 'N')).toBe(true);
  });

  it('has windows that block movement but not vision', () => {
    expect(edgeStructure(world, 16, 18, 0, 'N')).toBe('WINDOW');
    expect(edgeBlocksMovement(world, 16, 18, 0, 'N')).toBe(true);
    expect(edgeBlocksVision(world, 16, 18, 0, 'N')).toBe(false);
  });

  it('connects floors with a stair run starting at (11, 11, 0)', () => {
    expect(world.stairs.length).toBe(1);
    const run = world.stairs[0]!;
    expect(run).toMatchObject({ x: 11, y: 11, z: 0, dir: 'S', length: 3 });
    expect(world.has(11, 11, 0, TileFlags.STAIRS_UP)).toBe(true);
    expect(world.has(11, 12, 1, TileFlags.STAIRS_DOWN)).toBe(true);
    expect(world.has(11, 12, 1, TileFlags.SOLID_FLOOR)).toBe(false);
    expect(runLanding(run)).toEqual({ x: 11, y: 14, z: 1 });
    expect(world.has(11, 14, 1, TileFlags.SOLID_FLOOR)).toBe(true);
  });

  it('furnishes the second floor', () => {
    let n = 0;
    for (let y = 10; y < 18; y++) for (let x = 10; x < 18; x++) if (world.get('furnitureId', x, y, 1) > 0) n++;
    expect(n).toBeGreaterThanOrEqual(5);
  });
});
