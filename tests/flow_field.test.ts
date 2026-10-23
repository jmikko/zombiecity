import { describe, it, expect, beforeEach } from 'vitest';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { TileFlags } from '../src/core/types';
import {
  buildFlowField,
  sampleFlowField,
  getCachedHordeFlowField,
  resetHordeFlowCache,
  sampleCachedHordeFlow,
} from '../src/sim/ai/flow_field';

describe('flow_field', () => {
  beforeEach(() => {
    resetHordeFlowCache();
  });

  function createTestGrid(w = 16, h = 16): WorldGrid {
    const grid = new WorldGrid(Math.ceil(w / 32), Math.ceil(h / 32), false);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        grid.set('flags', x, y, 0, TileFlags.SOLID_FLOOR);
      }
    }
    return grid;
  }

  it('builds BFS flow field with correct distances on open ground', () => {
    const grid = createTestGrid(16, 16);
    const target = { x: 8, y: 8, z: 0 };
    const flow = buildFlowField(grid, target, 8);

    const targetIdx = (8 - flow.originY) * flow.width + (8 - flow.originX);
    expect(flow.distances[targetIdx]).toBe(0);

    const northIdx = (7 - flow.originY) * flow.width + (8 - flow.originX);
    expect(flow.distances[northIdx]).toBe(1);

    const twoStepsIdx = (6 - flow.originY) * flow.width + (8 - flow.originX);
    expect(flow.distances[twoStepsIdx]).toBe(2);
  });

  it('routes flow around impassable walls', () => {
    const grid = createTestGrid(16, 16);
    // Put a north wall along y=8, x=6..10
    for (let x = 6; x <= 10; x++) {
      grid.set('flags', x, 8, 0, TileFlags.SOLID_FLOOR | TileFlags.WALL_NORTH | TileFlags.BLOCKS_MOVEMENT);
    }
    const target = { x: 8, y: 7, z: 0 };
    const flow = buildFlowField(grid, target, 8);

    // Direct step from (8,8) to (8,7) crosses the WALL_NORTH on (8,8)
    const southOfWallIdx = (8 - flow.originY) * flow.width + (8 - flow.originX);
    // Because the wall blocks, distance must be > 1 (routes around edge at x=5 or x=11)
    expect(flow.distances[southOfWallIdx]).toBeGreaterThan(1);
  });

  it('samples vector pointing toward lowest neighbor', () => {
    const grid = createTestGrid(16, 16);
    const target = { x: 8, y: 8, z: 0 };
    const flow = buildFlowField(grid, target, 8);

    // Sample from (8, 6) -> should point South (dy > 0, dx ~ 0)
    const vec = sampleFlowField(flow, 8, 6, 0);
    expect(vec).not.toBeNull();
    expect(vec!.y).toBeGreaterThan(0.9);
    expect(Math.abs(vec!.x)).toBeLessThan(0.1);

    // Sample from (6, 8) -> should point East (dx > 0, dy ~ 0)
    const vecEast = sampleFlowField(flow, 6, 8, 0);
    expect(vecEast).not.toBeNull();
    expect(vecEast!.x).toBeGreaterThan(0.9);
    expect(Math.abs(vecEast!.y)).toBeLessThan(0.1);
  });

  it('returns null when sampling on a different floor or out of bounds', () => {
    const grid = createTestGrid(16, 16);
    const target = { x: 8, y: 8, z: 0 };
    const flow = buildFlowField(grid, target, 8);

    expect(sampleFlowField(flow, 8, 8, 1)).toBeNull();
    expect(sampleFlowField(flow, 100, 100, 0)).toBeNull();
  });

  it('caches horde flow fields within 1 second and invalidates when target moves', () => {
    const grid = createTestGrid(16, 16);
    const targetA = { x: 5, y: 5, z: 0 };
    const flow1 = getCachedHordeFlowField(grid, targetA, 10.0, 8);
    const flow2 = getCachedHordeFlowField(grid, targetA, 10.5, 8);
    expect(flow1).toBe(flow2);

    const targetB = { x: 7, y: 7, z: 0 };
    const flow3 = getCachedHordeFlowField(grid, targetB, 10.6, 8);
    expect(flow3).not.toBe(flow1);
    expect(flow3.targetX).toBe(7);

    // After 1.0s expiration
    const flow4 = getCachedHordeFlowField(grid, targetB, 12.0, 8);
    expect(flow4).not.toBe(flow3);

    // Global cached sampler
    expect(sampleCachedHordeFlow(7, 5, 0)).not.toBeNull();
    resetHordeFlowCache();
    expect(sampleCachedHordeFlow(7, 5, 0)).toBeNull();
  });
});
