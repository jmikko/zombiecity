import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION } from '../src/sim/game_state';
import { countOf } from '../src/sim/entities/inventory';
import { isPlumbedSink, plumbSink } from '../src/sim/entities/plumbing';
import { isWiredPowered, updateElectrifiedFences } from '../src/sim/entities/wiring';
import { isPowered } from '../src/sim/world/environment';
import { fillBottles, waterSource } from '../src/sim/entities/food';
import { furnitureByKey } from '../src/data/furniture_registry';
import { isProne } from '../src/sim/entities/actor';

describe('Phase 22: Base Infrastructure (Plumbing & Electrical Grids)', () => {
  it('sinks can be plumbed to an overhead rain barrel using a PipeWrench', () => {
    const sim = quietSim();
    placePlayer(sim, 10, 10, 0);
    sim.state.player.actor.facing = { x: 1, y: 0 }; // facing (11, 10, 0)

    // Place a kitchen counter on floor 0
    const counterDef = furnitureByKey('COUNTER');
    sim.state.world.set('furnitureId', 11, 10, 0, counterDef.id);

    // Try plumbing without a rain barrel above
    give(sim, 'PipeWrench', 1);
    expect(plumbSink(sim, sim.state.player)).toBe(false);

    // Add a rain barrel directly above on floor 1
    const barrelDef = furnitureByKey('RAIN_BARREL');
    sim.state.world.set('furnitureId', 11, 10, 1, barrelDef.id);
    sim.state.env.barrels['11,10,1'] = { level: 10, at: 0 };

    // Now plumb with PipeWrench
    expect(plumbSink(sim, sim.state.player)).toBe(true);
    expect(isPlumbedSink(sim.state, 11, 10, 0)).toBe(true);
  });

  it('plumbed sink supplies clean filtered WaterBottles drawing from the barrel above', () => {
    const sim = quietSim();
    placePlayer(sim, 10, 10, 0);

    // Counter on (11, 10, 0), barrel on (11, 10, 1)
    sim.state.world.set('furnitureId', 11, 10, 0, furnitureByKey('COUNTER').id);
    sim.state.world.set('furnitureId', 11, 10, 1, furnitureByKey('RAIN_BARREL').id);
    sim.state.env.barrels['11,10,1'] = { level: 5, at: 0 };
    sim.state.plumbedSinks.push('11,10,0');

    // Fill bottles
    give(sim, 'EmptyBottle', 2);
    expect(waterSource(sim.state, sim.state.player)).toBe('PLUMBED_SINK');

    const filled = fillBottles(sim, sim.state.player);
    expect(filled).toBe(true);
    expect(countOf(sim.state.player.inventory.items, 'WaterBottle')).toBe(3);
    expect(countOf(sim.state.player.inventory.items, 'TaintedWater')).toBe(0);
    expect(sim.state.env.barrels['11,10,1']!.level).toBe(3);
  });

  it('wiring nodes extend power from running generators across distances', () => {
    const sim = quietSim();
    sim.state.env.powerOffAt = 0; // grid off
    sim.state.clock.totalSeconds = 1000;

    // Running generator at (5, 5, 0)
    sim.state.env.generators.push({ x: 5, y: 5, z: 0, fuel: 100, on: true, noise: 0 });

    // Place wire nodes extending to (18, 5)
    sim.state.wireNodes.push({ x: 10, y: 5, z: 0 }); // near generator
    sim.state.wireNodes.push({ x: 16, y: 5, z: 0 }); // chained from node 1

    // Node 2 powers tile (18, 5)
    expect(isWiredPowered(sim.state, 18, 5, 0)).toBe(true);
    expect(isPowered(sim.state, 18, 5)).toBe(true);

    // Tile far away at (40, 40) is unpowered
    expect(isPowered(sim.state, 40, 40)).toBe(false);
  });

  it('solar panels generate clean silent power during daytime', () => {
    const sim = quietSim({ livingWorld: true });
    sim.state.env.powerOffAt = 0;
    sim.state.clock.totalSeconds = 12 * 3600; // Noon

    sim.state.wireNodes.push({ x: 15, y: 15, z: 1, isSolar: true });
    expect(isWiredPowered(sim.state, 16, 15, 1)).toBe(true);
    expect(isPowered(sim.state, 16, 15)).toBe(true);
  });

  it('electrified fence grid shocks and knocks down approaching zombies', () => {
    const sim = quietSim();
    sim.state.env.generators.push({ x: 10, y: 10, z: 0, fuel: 100, on: true, noise: 0 });

    // Place electrified grid container at (10, 10, 0)
    sim.state.containers.push({
      id: 99, x: 10, y: 10, z: 0, name: 'Electrified Fence Grid', items: [], searched: true,
    });

    const z = addZombie(sim, 10.3, 10.3, 0, 'SHAMBLER', false);
    const startHp = z.hp;

    updateElectrifiedFences(sim);

    expect(z.hp).toBeLessThan(startHp);
    expect(isProne(z.actor)).toBe(true);
  });

  it('migrates v15 save cleanly to v16', () => {
    const sim = quietSim();
    const json = serializeGameState(sim.state);
    const parsed = JSON.parse(json);
    parsed.version = 15;
    delete parsed.plumbedSinks;
    delete parsed.wireNodes;

    const loaded = deserializeGameState(JSON.stringify(parsed));
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.plumbedSinks).toEqual([]);
    expect(loaded.wireNodes).toEqual([]);
  });
});
