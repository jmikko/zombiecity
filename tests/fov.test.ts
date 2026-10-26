import { describe, it, expect } from 'vitest';
import { buildTestMap } from '../src/sim/world/test_map';
import { computeFov, applyVisibility, visionRange, VISION_CONE_DEG, AWARENESS_RADIUS, VISION_RANGE } from '../src/sim/world/fov';
import { toggleOpening, addPlank } from '../src/sim/world/construction';
import { SeenState } from '../src/core/types';
import type { WorldGrid } from '../src/sim/world/chunk_manager';
import { run, placePlayer } from './helpers/sim_helpers';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';

const has = (w: WorldGrid, set: number[], x: number, y: number, z: number): boolean => set.includes(w.index(x, y, z));
const N = { x: 0, y: -1 };
const S = { x: 0, y: 1 };

describe('vision cone & shadowcasting', () => {
  it('has a 200-degree cone, 18-tile range and 5.0-tile awareness', () => {
    expect(VISION_CONE_DEG).toBe(200);
    expect(VISION_RANGE).toBe(18);
    expect(AWARENESS_RADIUS).toBe(5.0);
  });

  it('sees ahead but not behind (outside the awareness radius)', () => {
    const { world } = buildTestMap();
    const v = computeFov(world, 5.5, 20.5, 0, N, 18);
    expect(has(world, v, 5, 12, 0)).toBe(true);    // 8 tiles ahead
    expect(has(world, v, 5, 28, 0)).toBe(false);   // 7.5 tiles behind (outside 5.0 awareness)
    expect(has(world, v, 5, 24, 0)).toBe(true);    // 3.5 tiles behind, within awareness radius
  });

  it('thin walls block sight; windows let it through', () => {
    const { world } = buildTestMap();
    // Standing in the yard south of the house, looking north.
    const fromWindow = computeFov(world, 16.5, 19.5, 0, N, 18);
    expect(has(world, fromWindow, 16, 17, 0)).toBe(true);   // through window (16,18)
    expect(has(world, fromWindow, 16, 15, 0)).toBe(true);   // living room interior
    expect(has(world, fromWindow, 16, 12, 0)).toBe(false);  // kitchen behind interior wall y=14
    const fromWall = computeFov(world, 13.5, 19.5, 0, N, 18);
    expect(has(world, fromWall, 13, 16, 0)).toBe(false);    // solid wall (13,18) in the way
  });

  it('peering through a window reveals much more of the room', () => {
    const { world } = buildTestMap();
    // Standing outside by the east window (18, 16, 'W'), facing NW into the house
    const v = computeFov(world, 18.5, 17.5, 0, { x: -0.707, y: -0.707 }, 18);
    expect(has(world, v, 17, 14, 0)).toBe(true); // bookshelf
    expect(has(world, v, 12, 17, 0)).toBe(true); // sofa
    expect(has(world, v, 10, 17, 0)).toBe(true); // far corner
    expect(has(world, v, 16, 12, 0)).toBe(false); // kitchen behind interior wall
  });

  it('a closed door hides the room behind it; opening reveals it', () => {
    const { world } = buildTestMap();
    const eye = { x: 13.5, y: 15.5 };                        // living room, looking north at door (13,14)
    expect(has(world, computeFov(world, eye.x, eye.y, 0, N, 18), 13, 12, 0)).toBe(false);
    toggleOpening(world, { x: 13, y: 14, z: 0, edge: 'N' });
    expect(has(world, computeFov(world, eye.x, eye.y, 0, N, 18), 13, 12, 0)).toBe(true);
  });

  it('two barricade planks (>= 30 HP) block vision through a window', () => {
    const { world } = buildTestMap();
    const ref = { x: 16, y: 18, z: 0, edge: 'N' as const };
    const items = [{ itemId: 'Hammer', count: 1 }, { itemId: 'Nails', count: 10 }, { itemId: 'WoodenPlank', count: 5 }];
    addPlank(world, ref, items);
    expect(has(world, computeFov(world, 16.5, 19.5, 0, N, 18), 16, 15, 0)).toBe(true);
    addPlank(world, ref, items);
    expect(has(world, computeFov(world, 16.5, 19.5, 0, N, 18), 16, 15, 0)).toBe(false);
  });

  it('looking out of an upper window reveals ground tiles below (vertical sightline)', () => {
    const { world } = buildTestMap();
    const v = computeFov(world, 16.5, 17.5, 1, S, 18);      // bedroom, window (16,18) on z = 1
    expect(has(world, v, 16, 21, 1)).toBe(true);             // open air outside
    expect(has(world, v, 16, 21, 0)).toBe(true);             // ground below it
  });

  it('stair railings block movement but not sight', () => {
    const { world } = buildTestMap();
    const v = computeFov(world, 10.5, 12.5, 0, { x: 1, y: 0 }, 18);   // hall, looking east across the stair run
    expect(has(world, v, 12, 12, 0)).toBe(true);
    expect(has(world, v, 11, 12, 0)).toBe(true);
  });

  it('range shrinks at night', () => {
    expect(visionRange(1)).toBeCloseTo(18);
    expect(visionRange(0.15)).toBeLessThan(8);
  });

  it('demotes VISIBLE to FOG when tiles leave the view', () => {
    const { world } = buildTestMap();
    const first = applyVisibility(world, [], computeFov(world, 5.5, 20.5, 0, N, 18));
    expect(world.seen(5, 12, 0)).toBe(SeenState.VISIBLE);
    applyVisibility(world, first, computeFov(world, 5.5, 20.5, 0, S, 18));
    expect(world.seen(5, 12, 0)).toBe(SeenState.FOG);
    expect(world.seen(5, 25, 0)).toBe(SeenState.VISIBLE);
    expect(world.seen(30, 2, 0)).toBe(SeenState.UNSEEN);
  });
});

describe('dummy zombie occlusion (Phase 2 scene)', () => {
  it('spawns 5 dummy zombies around the test house', () => {
    const state = createGameState({ seed: 1, map: 'test', spawnNpcs: false, hordes: 0 });
    expect(state.zombies.length).toBe(5);
  });

  it('zombies behind walls or behind the player are not visible, even in explored rooms', () => {
    const sim = new Simulation(createGameState({ seed: 1, map: 'test', spawnNpcs: false, hordes: 0 }));
    for (const z of sim.state.zombies) z.ai.mode = 'DORMANT', z.ai.timer = 1e9;
    placePlayer(sim, 4.5, 20.5);
    run(sim, 3, { aimAt: { x: 4.5, y: 10 } });
    const inside = sim.state.zombies.find((z) => z.actor.pos.x === 16.5 && z.actor.pos.y === 11.5)!;
    expect(sim.isVisible(inside.actor.pos.x, inside.actor.pos.y, 0)).toBe(false);   // kitchen, behind walls
    const outside = sim.state.zombies.find((z) => z.actor.pos.x === 8.5)!;
    expect(sim.isVisible(outside.actor.pos.x, outside.actor.pos.y, 0)).toBe(true);  // in the cone across the yard
    run(sim, 3, { aimAt: { x: 4.5, y: 30 } });                                      // turn around
    expect(sim.isVisible(outside.actor.pos.x, outside.actor.pos.y, 0)).toBe(false);
    expect(sim.state.world.seen(8, 13, 0)).toBe(SeenState.FOG);
  });

  it('pre-reveals player home and surrounding block as FOG on game start', () => {
    const state = createGameState({ seed: 42, map: 'neighborhood', spawnNpcs: false, hordes: 0 });
    const p = state.player.actor.pos;
    const px = Math.floor(p.x);
    const py = Math.floor(p.y);

    // Player's home tile is known (FOG before simulation FoV sweep)
    expect(state.world.seen(px, py, 0)).toBe(SeenState.FOG);

    // Outdoor tile on the street/yard 5 tiles away is known (FOG)
    expect(state.world.seen(px + 5, py, 0)).not.toBe(SeenState.UNSEEN);

    // Far away tile (50 tiles away across the neighborhood) is completely UNSEEN
    expect(state.world.seen(Math.min(state.world.width - 1, px + 50), py, 0)).toBe(SeenState.UNSEEN);
  });
});
