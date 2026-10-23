import { describe, it, expect } from 'vitest';
import {
  worldToScreen, screenToWorld, computeDepthKey, actorDepthKey, TILE_WIDTH, TILE_HEIGHT, FLOOR_HEIGHT_PX, DepthLayer,
} from '../src/core/iso_math';

describe('iso_math', () => {
  it('uses 2:1 dimetric constants', () => {
    expect(TILE_WIDTH).toBe(64);
    expect(TILE_HEIGHT).toBe(32);
    expect(FLOOR_HEIGHT_PX).toBe(96);
  });

  it('projects world axes onto the screen diamond', () => {
    expect(worldToScreen(0, 0, 0)).toEqual({ x: 0, y: 0 });
    expect(worldToScreen(1, 0, 0)).toEqual({ x: 32, y: 16 });   // east -> down-right
    expect(worldToScreen(0, 1, 0)).toEqual({ x: -32, y: 16 });  // south -> down-left
    expect(worldToScreen(1, 1, 0)).toEqual({ x: 0, y: 32 });
    expect(worldToScreen(0, 0, 1)).toEqual({ x: 0, y: -96 });   // one floor up
  });

  it('round-trips screen <-> world on every floor', () => {
    for (const [x, y, z] of [[3.25, 7.5, 0], [10, 18, 1], [31.9, 0.1, 2], [-4, 6, 3]] as const) {
      const s = worldToScreen(x, y, z);
      const w = screenToWorld(s.x, s.y, z);
      expect(w.x).toBeCloseTo(x, 9);
      expect(w.y).toBeCloseTo(y, 9);
    }
  });

  it('W key direction (-1,-1) points straight up the screen', () => {
    const a = worldToScreen(5, 5, 0);
    const b = worldToScreen(4, 4, 0);
    expect(b.x).toBe(a.x);
    expect(b.y).toBeLessThan(a.y);
  });

  it('depth key orders floors, then diagonals, then layers', () => {
    expect(computeDepthKey(31, 31, 0, DepthLayer.OVERLAY)).toBeLessThan(computeDepthKey(0, 0, 1, DepthLayer.FLOOR));
    expect(computeDepthKey(5, 5, 0, DepthLayer.ACTOR)).toBeLessThan(computeDepthKey(6, 5, 0, DepthLayer.FLOOR));
    expect(computeDepthKey(5, 5, 0, DepthLayer.WALL)).toBeLessThan(computeDepthKey(5, 5, 0, DepthLayer.ACTOR));
    expect(computeDepthKey(2, 3, 1, 10)).toBe(100000 + 500 + 10);
  });

  it('an actor north of a thin north wall sorts behind it, south of it in front', () => {
    const wall = computeDepthKey(10, 10, 0, DepthLayer.WALL); // north wall of tile (10,10)
    expect(actorDepthKey(10.9, 9.7, 0)).toBeLessThan(wall);   // in tile (10,9), just north
    expect(actorDepthKey(10.1, 10.3, 0)).toBeGreaterThan(wall);
  });
});
