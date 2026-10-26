import { describe, it, expect } from 'vitest';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { carveStairRun, runLanding, runTop, type StairRun } from '../src/sim/world/stairs';
import { edgeBetween, edgeStructure } from '../src/sim/world/tile_flags';
import { wallVertical } from '../src/sim/world/world_builder';
import { WallMat } from '../src/data/materials';

const RUN: StairRun = { x: 8, y: 6, z: 0, dir: 'S', length: 3 };

function landingWallMat(world: WorldGrid): number {
  const top = runTop(RUN);
  const landing = runLanding(RUN);
  const e = edgeBetween(top.x, top.y, landing.x, landing.y, 0)!;
  expect(edgeStructure(world, e.x, e.y, e.z, e.edge)).toBe('WALL');
  return world.get(e.edge === 'N' ? 'northId' : 'westId', e.x, e.y, e.z);
}

describe('stair landing wall', () => {
  it('matches the wall the run is built against', () => {
    const world = new WorldGrid(1, 1);
    wallVertical(world, 9, 4, 12, 0, WallMat.LOG);
    carveStairRun(world, RUN);
    expect(landingWallMat(world)).toBe(WallMat.LOG);
  });

  it('falls back to plaster for a free-standing run', () => {
    const world = new WorldGrid(1, 1);
    carveStairRun(world, RUN);
    expect(landingWallMat(world)).toBe(WallMat.PLASTER);
  });
});
