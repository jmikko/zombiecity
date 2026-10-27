import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION } from '../src/sim/game_state';
import { countOf } from '../src/sim/entities/inventory';
import { isPlumbedSink, plumbSink } from '../src/sim/entities/plumbing';
import { isWiredPowered, updateElectrifiedFences, placeWireNode, wireNodeLabel } from '../src/sim/entities/wiring';
import { isPowered } from '../src/sim/world/environment';
import { fillBottles, waterSource } from '../src/sim/entities/food';
import { furnitureByKey } from '../src/data/furniture_registry';
import { poweredLookup, powerSignature } from '../src/view/light/power_lookup';
import { findInteractable, interact } from '../src/sim/entities/interactions';
import { isProne } from '../src/sim/entities/actor';

describe('Phase 22: Base Infrastructure (Plumbing & Electrical Grids)', () => {
  it('sinks can be plumbed to an overhead rain barrel using a PipeWrench', () => {
    const sim = quietSim();
    placePlayer(sim, 10, 10, 0);
    sim.state.player.actor.facing = { x: 1, y: 0 }; // facing (11, 10, 0)

    // A rain barrel directly above on floor 1, a plain counter below: counters have no tap
    sim.state.world.set('furnitureId', 11, 10, 1, furnitureByKey('RAIN_BARREL').id);
    sim.state.env.barrels['11,10,1'] = { level: 10, at: 0 };
    sim.state.world.set('furnitureId', 11, 10, 0, furnitureByKey('COUNTER').id);
    give(sim, 'PipeWrench', 1);
    expect(plumbSink(sim, sim.state.player)).toBe(false);

    // A kitchen sink below the barrel can be plumbed, and turns into the plumbed sink
    sim.state.world.set('furnitureId', 11, 10, 0, furnitureByKey('SINK').id);
    expect(plumbSink(sim, sim.state.player)).toBe(true);
    expect(isPlumbedSink(sim.state, 11, 10, 0)).toBe(true);
    expect(sim.state.world.get('furnitureId', 11, 10, 0)).toBe(furnitureByKey('SINK_PLUMBED').id);
  });

  it('generated kitchens come with a kitchen sink', async () => {
    const { generateNeighborhood } = await import('../src/sim/world/proc_gen');
    const map = generateNeighborhood(42);
    const sinkId = furnitureByKey('SINK').id;
    let sinks = 0;
    for (let z = 0; z < 2; z++) for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) if (map.world.get('furnitureId', x, y, z) === sinkId) sinks++;
    expect(sinks).toBeGreaterThanOrEqual(5);
  });

  it('a sink cannot be plumbed without a barrel above it', () => {
    const sim = quietSim();
    placePlayer(sim, 10, 10, 0);
    sim.state.player.actor.facing = { x: 1, y: 0 };
    sim.state.world.set('furnitureId', 11, 10, 0, furnitureByKey('SINK').id);
    give(sim, 'PipeWrench', 1);
    expect(plumbSink(sim, sim.state.player)).toBe(false);
    expect(sim.state.plumbedSinks).toEqual([]);
  });

  it('plumbed sink supplies clean filtered WaterBottles drawing from the barrel above', () => {
    const sim = quietSim();
    placePlayer(sim, 10, 10, 0);

    // Plumbed sink on (11, 10, 0), barrel on (11, 10, 1)
    sim.state.world.set('furnitureId', 11, 10, 0, furnitureByKey('SINK_PLUMBED').id);
    sim.state.world.set('furnitureId', 11, 10, 1, furnitureByKey('RAIN_BARREL').id);
    sim.state.env.barrels['11,10,1'] = { level: 5, at: 0 };
    sim.state.plumbedSinks.push('11,10,0');

    // While the mains run the tap is used and the barrel is spared
    give(sim, 'EmptyBottle', 2);
    expect(waterSource(sim.state, sim.state.player)).toBe('TAP');

    // After the shut-off the sink draws from the barrel
    sim.state.env.waterOffAt = 0;
    sim.state.clock.totalSeconds = 1000;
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

describe('kitchen sink prompt', () => {
  const setup = () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5, 0);
    sim.state.player.actor.facing = { x: 1, y: 0 };
    sim.state.world.set('furnitureId', 5, 4, 0, furnitureByKey('SINK').id);
    return sim;
  };
  const label = (sim: ReturnType<typeof quietSim>): string => findInteractable(sim.state, sim.state.player)?.label ?? '';

  it('always names the sink and says what it needs', () => {
    const sim = setup();
    expect(label(sim)).toMatch(/kitchen sink.*the tap runs/i);
    sim.state.env.waterOffAt = 0;
    expect(label(sim)).toMatch(/kitchen sink \(dry; plumb it/i);
    sim.state.world.set('furnitureId', 5, 4, 1, furnitureByKey('RAIN_BARREL').id);
    sim.state.env.barrels['5,4,1'] = { level: 10, at: 0 };
    give(sim, 'PipeWrench', 1);
    expect(label(sim)).toMatch(/^Plumb the kitchen sink/);
  });

  it('F plumbs the sink, then fills empty bottles from it', () => {
    const sim = setup();
    sim.state.env.waterOffAt = 0;
    sim.state.world.set('furnitureId', 5, 4, 1, furnitureByKey('RAIN_BARREL').id);
    sim.state.env.barrels['5,4,1'] = { level: 10, at: 0 };
    give(sim, 'PipeWrench', 1);
    interact(sim, sim.state.player);
    expect(isPlumbedSink(sim.state, 5, 4, 0)).toBe(true);
    give(sim, 'EmptyBottle', 2);
    expect(label(sim)).toMatch(/^Fill 2 empty bottles at the kitchen sink/);
    const before = countOf(sim.state.player.inventory.items, 'WaterBottle');
    interact(sim, sim.state.player);
    expect(countOf(sim.state.player.inventory.items, 'WaterBottle')).toBe(before + 2);
  });
});

describe('placing wire nodes and solar panels', () => {
  it('goes on the free floor tile in front, never on furniture or an existing node', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5, 0);
    sim.state.player.actor.facing = { x: 1, y: 0 };
    give(sim, 'CopperWire', 3);
    give(sim, 'SolarPanel', 1);
    expect(placeWireNode(sim, sim.state.player, true)).toBe(true);
    expect(sim.state.wireNodes).toEqual([{ x: 5, y: 4, z: 0, isSolar: true }]);
    expect(placeWireNode(sim, sim.state.player, false)).toBe(false);       // a panel is already there
    sim.state.player.actor.facing = { x: 0, y: 1 };
    sim.state.world.set('furnitureId', 4, 5, 0, furnitureByKey('CRATE').id);
    expect(placeWireNode(sim, sim.state.player, false)).toBe(false);       // furniture in the way
    sim.state.player.actor.facing = { x: -1, y: 0 };
    expect(placeWireNode(sim, sim.state.player, false)).toBe(true);
    expect(countOf(sim.state.player.inventory.items, 'CopperWire')).toBe(2);
    expect(wireNodeLabel(sim.state, 0)).toMatch(/^Solar panel \(producing: powers 5 tiles/);
    expect(wireNodeLabel(sim.state, 1)).toMatch(/^Copper wire node \(powered: everything within 5 tiles/);
  });
});


describe('wiring a house', () => {
  it('powers the whole building as soon as a live circle touches any part of it', () => {
    const sim = quietSim();
    sim.state.env.powerOffAt = 0;                      // grid is dead
    const farCorner = { x: 17, y: 17 };                // inside the house (x, y in [10, 18))
    expect(poweredLookup(sim.state, 1)(farCorner.x, farCorner.y, 0)).toBe(false);
    sim.state.wireNodes.push({ x: 0, y: 12, z: 0, isSolar: true });   // panel far outside
    expect(isPowered(sim.state, farCorner.x + 0.5, farCorner.y + 0.5, 0)).toBe(false);
    const before = powerSignature(sim.state);
    sim.state.wireNodes.push({ x: 6, y: 12, z: 0 });   // last node outside, 4 tiles from the west wall
    const lit = poweredLookup(sim.state, 1);
    expect(lit(farCorner.x, farCorner.y, 0)).toBe(true);           // 11 tiles away, same building
    expect(lit(farCorner.x, farCorner.y, 1)).toBe(true);           // upstairs too
    expect(isPowered(sim.state, farCorner.x + 0.5, farCorner.y + 0.5, 1)).toBe(true);
    expect(lit(20, 25, 0)).toBe(false);                             // the street is not
    expect(powerSignature(sim.state)).not.toBe(before);
  });
});

