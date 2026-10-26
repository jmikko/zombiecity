import { describe, expect, it } from 'vitest';
import { buildTestMap } from '../src/sim/world/test_map';
import { computeCutaway, isLowWall } from '../src/view/cutaway';
import { rotateEdge, type ViewAngle } from '../src/view/view_rotation';

/** Mirrors tile_layer: camera-side and back-side tiles of a world edge. */
function low(world: ReturnType<typeof buildTestMap>['world'], px: number, py: number, x: number, y: number, edge: 'N' | 'W', angle: ViewAngle = 0): boolean {
  const c = computeCutaway(world, px, py, 0, angle);
  const nx = edge === 'W' ? x - 1 : x;
  const ny = edge === 'N' ? y - 1 : y;
  const re = rotateEdge(x, y, edge, angle);
  const front = re.faceX === x && re.faceY === y;
  return isLowWall(world, c, re.u, re.v, 0, re.edge, re.faceX, re.faceY, front ? nx : x, front ? ny : y);
}

describe('wall cutaway', () => {
  it('lowers the exterior walls in front of a viewer standing inside', () => {
    const { world } = buildTestMap();
    expect(low(world, 13.5, 16.5, 12, 18, 'N')).toBe(true);  // south facade
    expect(low(world, 13.5, 16.5, 18, 16, 'W')).toBe(true);  // east facade
    expect(low(world, 13.5, 16.5, 12, 10, 'N')).toBe(false); // north facade stays up
  });

  it('keeps exterior walls up for a viewer outside', () => {
    const { world } = buildTestMap();
    expect(low(world, 13.5, 8.5, 12, 18, 'N')).toBe(false);
  });

  it('follows the view rotation', () => {
    const { world } = buildTestMap();
    expect(low(world, 13.5, 11.5, 12, 10, 'N', 2)).toBe(true); // north facade faces the camera at 180°
    expect(low(world, 13.5, 11.5, 12, 18, 'N', 2)).toBe(false);
  });
});
