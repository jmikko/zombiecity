import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { emitSound } from '../src/sim/context';
import { createClock } from '../src/core/clock';
import { flashlightActive, FLASHLIGHT_DRAIN_PER_GAME_SEC } from '../src/sim/entities/rest_and_light';
import { zombieSightRange } from '../src/sim/ai/perception';
import { countOf } from '../src/sim/entities/inventory';
import { furnitureByKey } from '../src/data/furniture_registry';
import { wallRect, placeFurniture } from '../src/sim/world/world_builder';
import { setEdgeStructure } from '../src/sim/world/tile_flags';
import { WallMat } from '../src/data/materials';
import { findPath, ZOMBIE_PATH, HUMAN_PATH } from '../src/sim/ai/pathfinder';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';

const BED_SPOT = { x: 10.5, y: 16.4, z: 1 };        // upstairs, facing the bed at (10,17,1)
const SOUTH = { x: 10.5, y: 30 };

function readyToSleep() {
  const sim = quietSim();
  placePlayer(sim, BED_SPOT.x, BED_SPOT.y, BED_SPOT.z);
  sim.state.player.vitals.fatigue = 80;
  sim.state.director.nextEventAt = 1e9;                 // no helicopter to wake us
  run(sim, 1, { aimAt: SOUTH });
  run(sim, 1, { interact: true, aimAt: SOUTH });
  return sim;
}

describe('sleeping', () => {
  it('a bed lets a tired survivor sleep off fatigue and wake rested', () => {
    const sim = readyToSleep();
    const p = sim.state.player;
    expect(p.sleeping).toBe(true);
    run(sim, 10);
    expect(sim.visible.size).toBe(0);                      // eyes closed
    let ticks = 0;
    while (p.sleeping && ticks < 9 * 3600) { run(sim, 60); ticks += 60; }
    expect(p.sleeping).toBe(false);
    expect(p.vitals.fatigue).toBeLessThan(1.5);                  // woke at <= 1, then a few awake ticks
    expect(ticks / 3600).toBeGreaterThan(5);               // roughly a night (game hours)
    expect(sim.messages.at(-1)?.text).toMatch(/rested/);
  });

  it('a helicopter overhead wakes the sleeper', () => {
    const sim = readyToSleep();
    sim.state.director.nextEventAt = sim.state.clock.totalSeconds + 5;
    run(sim, 10);
    expect(sim.state.player.sleeping).toBe(false);
  });

  it('refuses when not tired', () => {
    const sim = quietSim();
    placePlayer(sim, BED_SPOT.x, BED_SPOT.y, BED_SPOT.z);
    run(sim, 1, { interact: true, aimAt: SOUTH });
    expect(sim.state.player.sleeping).toBe(false);
  });

  it('nearby noise or moving wakes the sleeper', () => {
    const sim = readyToSleep();
    emitSound(sim, { x: 14.5, y: 21.5, z: 0 }, 'WINDOW_SMASH', -1);
    expect(sim.state.player.sleeping).toBe(false);
    const sim2 = readyToSleep();
    run(sim2, 1, { moveX: 1 });
    expect(sim2.state.player.sleeping).toBe(false);
  });
});

describe('flashlight', () => {
  it('extends night vision, drains, and is recharged by batteries', () => {
    const sim = quietSim();
    sim.state.clock = createClock(1, 0, 0);
    placePlayer(sim, 4.5, 20.5);
    run(sim, 3, { aimAt: { x: 4.5, y: 0 } });
    const dark = sim.visible.size;
    run(sim, 1, { toggleLight: true, aimAt: { x: 4.5, y: 0 } });
    expect(flashlightActive(sim.state.player)).toBe(true);
    run(sim, 3, { aimAt: { x: 4.5, y: 0 } });
    expect(sim.visible.size).toBeGreaterThan(dark * 1.5);
    const p = sim.state.player;
    const before = p.flashlightCharge;
    run(sim, 600);
    expect(before - p.flashlightCharge).toBeCloseTo(600 * FLASHLIGHT_DRAIN_PER_GAME_SEC, 3);
    p.flashlightCharge = 0.001;
    run(sim, 2);
    expect(p.flashlightOn).toBe(false);
    give(sim, 'Battery');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'Battery' }] });
    expect(p.flashlightCharge).toBe(100);
    expect(countOf(p.inventory.items, 'Battery')).toBe(0);
  });

  it('makes the carrier easier for zombies to spot at night', () => {
    const sim = quietSim();
    sim.state.clock = createClock(1, 0, 0);
    const z = addZombie(sim, 10.5, 25.5);
    const off = zombieSightRange(sim.state, z, sim.state.player);
    sim.state.player.flashlightOn = true;
    expect(zombieSightRange(sim.state, z, sim.state.player)).toBeGreaterThan(off * 1.5);
  });
});

describe('crates and furniture moving', () => {
  it('builds a crate container in front from 3 planks + 4 nails with a hammer', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    give(sim, 'Hammer');
    give(sim, 'WoodenPlank', 3);
    give(sim, 'Nails', 4);
    run(sim, 1, { aimAt: { x: 10, y: 4.5 }, commands: [{ type: 'BUILD_CRATE' }] });
    expect(sim.state.player.action?.kind).toBe('BUILD');
    run(sim, 200, { aimAt: { x: 10, y: 4.5 } });
    const w = sim.state.world;
    expect(w.get('furnitureId', 5, 4, 0)).toBe(furnitureByKey('CRATE').id);
    expect(sim.state.containers.some((c) => c.x === 5 && c.y === 4 && c.name === 'Crate')).toBe(true);
    expect(countOf(sim.state.player.inventory.items, 'WoodenPlank')).toBe(0);
    expect(sim.state.player.skills.xp.Carpentry).toBeGreaterThan(0);
  });

  it('lifts furniture with its contents, slows the carrier, and puts it down elsewhere', () => {
    const sim = quietSim();
    placePlayer(sim, 16.45, 17.5);                       // facing the dresser at (17,17)
    const east = { x: 30, y: 17.5 };
    run(sim, 1, { aimAt: east });
    run(sim, 1, { grab: true, aimAt: east });
    const p = sim.state.player;
    expect(p.carrying?.container?.items.some((s) => s.itemId === 'Hammer')).toBe(true);
    expect(sim.state.world.get('furnitureId', 17, 17, 0)).toBe(0);
    run(sim, 30, { moveX: -1, aimAt: { x: 0, y: 17.5 } });
    expect(Math.abs(p.actor.vel.x)).toBeLessThan(2.8 * 0.6);
    run(sim, 1, { grab: true, aimAt: { x: 0, y: 17.5 } });
    expect(p.carrying).toBeNull();
    const placed = sim.state.containers.find((c) => c.items.some((s) => s.itemId === 'Hammer'))!;
    expect(placed.x).toBeLessThan(16);
    expect(sim.state.world.get('furnitureId', placed.x, placed.y, 0)).toBe(furnitureByKey('DRESSER').id);
    const back = deserializeGameState(serializeGameState(sim.state));
    expect(back.player.carrying).toBeNull();
  });

  it('zombies smash furniture that blocks the only way in', () => {
    const sim = quietSim();
    const w = sim.state.world;
    wallRect(w, { x0: 22, y0: 2, x1: 28, y1: 8 }, 0, WallMat.BRICK);
    setEdgeStructure(w, { x: 22, y: 5, z: 0, edge: 'W' }, 'NONE');   // single gap...
    placeFurniture(w, 22, 5, 0, furnitureByKey('CRATE').id);        // ...plugged with a crate
    expect(findPath(w, 19, 5, 0, 25, 5, 0, { ...HUMAN_PATH, allowPartial: false })).toBeNull();
    expect(findPath(w, 19, 5, 0, 25, 5, 0, { ...ZOMBIE_PATH, allowPartial: false })).not.toBeNull();
    placePlayer(sim, 25.5, 5.5);
    const z = addZombie(sim, 19.5, 5.5, 0, 'SHAMBLER', true);
    z.ai.mode = 'PURSUE';
    z.ai.targetId = sim.state.player.actor.id;
    z.ai.target = { x: 25.5, y: 5.5, z: 0 };
    let smashed = false;
    for (let i = 0; i < 60 * 60 && !smashed; i++) {
      z.ai.lostTimer = 0;
      run(sim, 1, { aimAt: { x: 25.5, y: 0 } });
      smashed = w.get('furnitureId', 22, 5, 0) === 0;
    }
    expect(smashed).toBe(true);
  });
});
