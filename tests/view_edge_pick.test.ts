import { describe, expect, it } from 'vitest';
import { buildTestMap } from '../src/sim/world/test_map';
import { screenToWorld, worldToScreen } from '../src/core/iso_math';
import { pickEdgeOnScreen, pointOnEdge } from '../src/view/edge_pick';
import type { Cutaway } from '../src/view/cutaway';

const outside: Cutaway = { active: false, level: 0, buildingId: 0, px: 14.5, py: 21, pu: 14.5, pv: 21, nearBuildingId: 0, occluders: [] };

/** Pick at the screen pixel `up` px above the front door's base midpoint (DOOR_NORTH at 14,18,0). */
function pickAbove(world: ReturnType<typeof buildTestMap>['world'], cut: Cutaway, up: number) {
  const s = worldToScreen(14.5, 18, 0);
  return pickEdgeOnScreen(world, cut, 0, 0, (lift) => screenToWorld(s.x, s.y - up + lift, 0));
}

describe('screen-space edge picking', () => {
  it('a click on the upper part of a door picks the door, not the floor behind it', () => {
    const { world } = buildTestMap();
    for (const up of [2, 30, 60, 90]) {
      expect(pickAbove(world, outside, up)).toEqual({ x: 14, y: 18, z: 0, edge: 'N' });
    }
    // The floor point under that pixel alone lies well inside the house.
    const s = worldToScreen(14.5, 18, 0);
    expect(screenToWorld(s.x, s.y - 60, 0).y).toBeLessThan(17);
  });

  it('above the wall top the door is no longer hit', () => {
    const { world } = buildTestMap();
    expect(pickAbove(world, outside, 110)).not.toEqual({ x: 14, y: 18, z: 0, edge: 'N' });
  });

  it('a cut-down stub only covers its own low height', () => {
    const { world } = buildTestMap();
    const b = world.get('buildingId', 14, 17, 0);
    const inside: Cutaway = { active: true, level: 0, buildingId: b, px: 14.5, py: 16.5, pu: 14.5, pv: 16.5, nearBuildingId: b, occluders: [] };
    expect(pickAbove(world, inside, 8)).toEqual({ x: 14, y: 18, z: 0, edge: 'N' });
    expect(pickAbove(world, inside, 60)).toBeNull();
  });

  it('pointOnEdge lands on the camera side, nearest to the picked edge', () => {
    const p = pointOnEdge({ x: 14, y: 18, z: 0, edge: 'N' }, 0);
    expect(Math.floor(p.y)).toBe(18);
    expect(p.x).toBeCloseTo(14.5);
  });
});
