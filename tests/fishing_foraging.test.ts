import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer } from './helpers/sim_helpers';
import { canForage, startForage, finishForage } from '../src/sim/entities/foraging';
import { canFish, startFishing, finishFishing, isNearWater } from '../src/sim/entities/fishing';
import { FloorMat } from '../src/data/materials';
import { countOf, addItem } from '../src/sim/entities/inventory';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION } from '../src/sim/game_state';
import { createClock } from '../src/core/clock';

describe('Wilderness: Foraging & Fishing', () => {
  it('foraging is only allowed outdoors on natural ground', () => {
    const sim = quietSim();
    placePlayer(sim, 5, 5);
    const p = sim.state.player;

    // Outdoor yard tile at 5,5 is grass
    sim.state.world.set('floorId', 5, 5, 0, FloorMat.GRASS);
    expect(canForage(sim, p)).toBe(true);

    // On asphalt road, cannot forage
    sim.state.world.set('floorId', 5, 5, 0, FloorMat.ASPHALT);
    expect(canForage(sim, p)).toBe(false);

    // Back on grass, can start forage
    sim.state.world.set('floorId', 5, 5, 0, FloorMat.GRASS);
    const ok = startForage(sim, p);
    expect(ok).toBe(true);
    expect(p.action?.kind).toBe('FORAGE');

    finishForage(sim, p);
    expect(p.skills.xp.Foraging).toBeGreaterThanOrEqual(10);
    const items = p.inventory.items;
    const foundAny = items.some((i) =>
      ['TreeBranch', 'SharpStone', 'BaitWorm', 'WildBerries', 'WildMushrooms', 'PoisonousMushrooms'].includes(i.itemId),
    );
    expect(foundAny).toBe(true);
  });

  it('fishing requires water proximity, fishing rod and bait', () => {
    const sim = quietSim();
    placePlayer(sim, 5, 15);
    const p = sim.state.player;

    // Away from water
    expect(canFish(sim, p).ok).toBe(false);

    // Place water adjacent to player
    sim.state.world.set('floorId', 6, 15, 0, FloorMat.WATER);
    expect(isNearWater(sim.state.world, 5, 15, 0)).toBe(true);

    // Missing rod and bait
    expect(canFish(sim, p).ok).toBe(false);

    addItem(p.inventory.items, 'FishingRod', 1);
    expect(canFish(sim, p).ok).toBe(false); // still needs bait

    addItem(p.inventory.items, 'BaitWorm', 2);
    expect(canFish(sim, p).ok).toBe(true);

    const started = startFishing(sim, p);
    expect(started).toBe(true);
    expect(p.action?.kind).toBe('FISH');

    finishFishing(sim, p);
    // Consumed 1 bait
    expect(countOf(p.inventory.items, 'BaitWorm')).toBe(1);
    expect(p.skills.xp.Foraging).toBeGreaterThanOrEqual(4);
  });

  it('fishing in frozen sub-zero winter water requires an axe or crowbar', () => {
    const sim = quietSim();
    placePlayer(sim, 5, 20);
    const p = sim.state.player;
    sim.state.world.set('floorId', 6, 20, 0, FloorMat.WATER);

    addItem(p.inventory.items, 'FishingRod', 1);
    addItem(p.inventory.items, 'BaitWorm', 2);

    // Simulate freezing winter (day 45 is mid-winter, base temp <= -7 °C)
    sim.state.env.living = true;
    sim.state.clock = createClock(45, 0, 0);

    const checkNoAxe = canFish(sim, p);
    expect(checkNoAxe.ok).toBe(false);
    expect(checkNoAxe.reason).toContain('frozen solid');

    // Equip or carry an axe
    addItem(p.inventory.items, 'FireAxe', 1);
    const checkWithAxe = canFish(sim, p);
    expect(checkWithAxe.ok).toBe(true);
  });

  it('migrates v10 save to v11 with animals array initialized', () => {
    const sim = quietSim();
    const json = serializeGameState(sim.state);
    const parsed = JSON.parse(json);
    parsed.version = 10;
    delete parsed.animals;

    const loaded = deserializeGameState(JSON.stringify(parsed));
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.animals).toEqual([]);
  });
});
