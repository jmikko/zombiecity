import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer, give } from './helpers/sim_helpers';
import { SAVE_VERSION } from '../src/sim/game_state';
import { countOf } from '../src/sim/entities/inventory';
import { createVehicle, type VehicleState } from '../src/sim/entities/vehicle';
import { installFrontArmor, installWindowArmor, siphonFuel, jumpStartVehicle } from '../src/sim/entities/vehicle_mods';
import { checkVehicleZombieCollisions, applyZombieVehicleSwarm } from '../src/sim/entities/vehicle_damage';
import { spawnZombie } from '../src/sim/spawn_entities';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';

function makeTestContext(): { sim: any; v: VehicleState } {
  const sim = quietSim();
  placePlayer(sim, 10, 10, 0);
  const v = createVehicle(sim.state, 'SEDAN', { x: 10, y: 11, z: 0 }, true, 1.0);
  return { sim, v };
}

describe('Phase 24: Vehicle Armoring & Logistics', () => {
  it('installs front cowcatcher and reduces collision damage', () => {
    const { sim, v } = makeTestContext();
    const p = sim.state.player;

    // Fails without wrench or scrap metal
    expect(installFrontArmor(sim, p, v)).toBe(false);

    give(sim, 'Wrench', 1);
    give(sim, 'ScrapMetal', 3);
    expect(installFrontArmor(sim, p, v)).toBe(false);

    give(sim, 'ScrapMetal', 1); // now 4
    expect(installFrontArmor(sim, p, v)).toBe(true);
    expect(v.armorFront).toBe(true);
    expect(countOf(p.inventory.items, 'ScrapMetal')).toBe(0);

    // Collision with zombie test
    spawnZombie(sim.state, 'SHAMBLER', { x: 10, y: 11, z: 0 }, true);
    v.speed = 10.0;
    v.engineOn = true;
    const bodyBefore = v.parts.body.condition;
    checkVehicleZombieCollisions(sim, v);
    const bodyLostWithArmor = bodyBefore - v.parts.body.condition;

    // Compare with unarmored vehicle
    const { sim: sim2, v: vUnarmored } = makeTestContext();
    spawnZombie(sim2.state, 'SHAMBLER', { x: 10, y: 11, z: 0 }, true);
    vUnarmored.speed = 10.0;
    vUnarmored.engineOn = true;
    const bodyBefore2 = vUnarmored.parts.body.condition;
    checkVehicleZombieCollisions(sim2, vUnarmored);
    const bodyLostWithoutArmor = bodyBefore2 - vUnarmored.parts.body.condition;

    expect(bodyLostWithArmor).toBeLessThan(bodyLostWithoutArmor);
    expect(bodyLostWithArmor).toBeCloseTo(bodyLostWithoutArmor * 0.35, 2);
  });

  it('installs window bars and mitigates swarm pounding', () => {
    const { sim, v } = makeTestContext();
    const p = sim.state.player;

    give(sim, 'Wrench', 1);
    give(sim, 'ScrapMetal', 2);
    give(sim, 'WoodenPlank', 2);
    expect(installWindowArmor(sim, p, v)).toBe(true);
    expect(v.armorWindows).toBe(true);

    // Swarm damage test
    spawnZombie(sim.state, 'SHAMBLER', { x: 10.5, y: 11.5, z: 0 }, false);
    const bodyBefore = v.parts.body.condition;
    applyZombieVehicleSwarm(sim, v, 2.0);
    const bodyLostWithArmor = bodyBefore - v.parts.body.condition;

    const { sim: sim2, v: vUnarmored } = makeTestContext();
    spawnZombie(sim2.state, 'SHAMBLER', { x: 10.5, y: 11.5, z: 0 }, false);
    const bodyBefore2 = vUnarmored.parts.body.condition;
    applyZombieVehicleSwarm(sim2, vUnarmored, 2.0);
    const bodyLostWithoutArmor = bodyBefore2 - vUnarmored.parts.body.condition;

    expect(bodyLostWithArmor).toBeCloseTo(bodyLostWithoutArmor * 0.35, 2);
  });

  it('siphons fuel using Fuel Siphon Hose and an Empty Bottle', () => {
    const { sim, v } = makeTestContext();
    const p = sim.state.player;
    v.fuel = 30.0;

    // Fails without hose
    expect(siphonFuel(sim, p, v)).toBe(false);

    give(sim, 'SiphonHose', 1);
    // Fails without empty bottle
    expect(siphonFuel(sim, p, v)).toBe(false);

    give(sim, 'EmptyBottle', 1);
    expect(siphonFuel(sim, p, v)).toBe(true);
    expect(v.fuel).toBe(20.0);
    expect(countOf(p.inventory.items, 'EmptyBottle')).toBe(0);
    expect(countOf(p.inventory.items, 'Gasoline')).toBe(1);
  });

  it('jump starts a dead battery from a nearby running vehicle', () => {
    const { sim, v } = makeTestContext();
    const p = sim.state.player;
    v.parts.battery.condition = 0;

    // Second vehicle (donor) within 2 tiles
    const donor = createVehicle(sim.state, 'PICKUP', { x: 11, y: 11, z: 0 }, true, 1.0);
    donor.engineOn = true;
    donor.parts.battery.condition = 80;

    // Fails without jumper cables
    expect(jumpStartVehicle(sim, p, v)).toBe(false);

    give(sim, 'JumperCables', 1);
    expect(jumpStartVehicle(sim, p, v)).toBe(true);
    expect(v.parts.battery.condition).toBe(50);
  });

  it('jump starts a dead battery from a nearby running generator', () => {
    const { sim, v } = makeTestContext();
    const p = sim.state.player;
    v.parts.battery.condition = 0;

    // Active generator within 3 tiles
    sim.state.env.generators.push({
      x: 12,
      y: 11,
      z: 0,
      fuel: 50,
      on: true,
      noise: 60,
    });

    give(sim, 'JumperCables', 1);
    expect(jumpStartVehicle(sim, p, v)).toBe(true);
    expect(v.parts.battery.condition).toBe(50);
  });

  it('serializes armor state and migrates v17 saves to v18', () => {
    const { sim, v } = makeTestContext();
    v.armorFront = true;
    v.armorWindows = true;

    const json = serializeGameState(sim.state);
    const loaded = deserializeGameState(json);
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.vehicles[0].armorFront).toBe(true);
    expect(loaded.vehicles[0].armorWindows).toBe(true);

    // Test v17 migration
    const v17Json = json.replace(`"version":${SAVE_VERSION}`, '"version":17');
    const migrated = deserializeGameState(v17Json);
    expect(migrated.version).toBe(SAVE_VERSION);
    expect(migrated.vehicles[0].armorFront).toBe(true);
  });
});
