import { describe, it, expect } from 'vitest';
import { buildTestMap } from '../src/sim/world/test_map';
import { findPath, HUMAN_PATH, ZOMBIE_PATH, crossingCost } from '../src/sim/ai/pathfinder';
import { toggleOpening, addPlank } from '../src/sim/world/construction';

const triples = (p: number[]): [number, number, number][] => {
  const out: [number, number, number][] = [];
  for (let i = 0; i < p.length; i += 3) out.push([p[i]!, p[i + 1]!, p[i + 2]!]);
  return out;
};
const strict = { ...HUMAN_PATH, allowPartial: false };

describe('3D A* pathfinder', () => {
  it('routes from the street to the upper floor through the door and up the stairs', () => {
    const { world } = buildTestMap();
    const p = findPath(world, 14, 21, 0, 16, 16, 1, strict)!;
    expect(p).not.toBeNull();
    const nodes = triples(p);
    expect(nodes[nodes.length - 1]).toEqual([16, 16, 1]);
    expect(nodes.some(([x, y, z]) => x === 14 && y === 17 && z === 0)).toBe(true);   // through the front door
    const upIdx = nodes.findIndex(([, , z]) => z === 1);
    expect(nodes[upIdx]).toEqual([11, 14, 1]);                                        // landing
    expect(nodes[upIdx - 1]).toEqual([11, 13, 0]);                                    // stair top
    // Consecutive nodes are neighbours (or the stair hop).
    for (let i = 1; i < nodes.length; i++) {
      const [ax, ay] = nodes[i - 1]!;
      const [bx, by] = nodes[i]!;
      expect(Math.max(Math.abs(ax - bx), Math.abs(ay - by))).toBeLessThanOrEqual(1);
    }
  });

  it('humans cannot climb through closed windows; zombies may bash them', () => {
    const { world } = buildTestMap();
    expect(crossingCost(world, 16, 18, 16, 17, 0, HUMAN_PATH)).toBe(Infinity);
    expect(crossingCost(world, 16, 18, 16, 17, 0, ZOMBIE_PATH)).toBeGreaterThan(1);
    expect(crossingCost(world, 14, 18, 14, 17, 0, HUMAN_PATH)).toBe(1.5);           // closed door: open it
    toggleOpening(world, { x: 14, y: 18, z: 0, edge: 'N' });
    expect(crossingCost(world, 14, 18, 14, 17, 0, HUMAN_PATH)).toBe(1);
    expect(crossingCost(world, 13, 18, 13, 17, 0, ZOMBIE_PATH)).toBe(Infinity);     // solid wall
  });

  it('barricades make humans route around and zombies pay to bash', () => {
    const { world } = buildTestMap();
    const items = [{ itemId: 'Hammer', count: 1 }, { itemId: 'Nails', count: 8 }, { itemId: 'WoodenPlank', count: 4 }];
    addPlank(world, { x: 14, y: 18, z: 0, edge: 'N' }, items);
    expect(findPath(world, 14, 21, 0, 14, 16, 0, strict)).toBeNull();                 // only entrance boarded
    const z = findPath(world, 14, 21, 0, 14, 16, 0, { ...ZOMBIE_PATH, allowPartial: false });
    expect(z).not.toBeNull();
  });

  it('returns a partial path toward unreachable goals when allowed', () => {
    const { world } = buildTestMap();
    const p = findPath(world, 2, 2, 0, 12, 12, 0, { ...HUMAN_PATH, canOpenDoors: false })!;
    expect(p.length).toBeGreaterThan(0);
  });
});
