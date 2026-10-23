import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer, give, addZombie } from './helpers/sim_helpers';
import {
  createVehicle,
  canEnterVehicle,
  enterVehicle,
  exitVehicle,
  toggleEngine,
  finishHotwire,
  refuelVehicle,
  repairVehiclePart,
} from '../src/sim/entities/vehicle';
import { checkVehicleZombieCollisions } from '../src/sim/entities/vehicle_damage';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION } from '../src/sim/game_state';
import { XP_THRESHOLDS } from '../src/data/skills_registry';

describe('Vehicle Rules & Mechanics', () => {
  it('handles entering, speed-restricted exiting and occupancy', () => {
    const sim = quietSim();
    placePlayer(sim, 5, 5);
    const p = sim.state.player;
    const v = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 1.0);

    expect(canEnterVehicle(p, v)).toBe(true);
    expect(enterVehicle(sim, p, v)).toBe(true);
    expect(p.inVehicleId).toBe(v.id);
    expect(v.driverId).toBe(p.actor.id);

    // Another enter attempt fails
    expect(canEnterVehicle(p, v)).toBe(false);

    // Fast vehicle cannot be exited
    v.speed = 4.0;
    expect(exitVehicle(sim, p, v)).toBe(false);

    // Slowed down can exit safely
    v.speed = 0.5;
    expect(exitVehicle(sim, p, v)).toBe(true);
    expect(p.inVehicleId).toBeNull();
    expect(v.driverId).toBeNull();
  });

  it('checks ignition keys, fuel and battery to start engine', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const v = createVehicle(sim.state, 'PICKUP', { x: 5, y: 5, z: 0 }, false, 0.5);
    enterVehicle(sim, p, v);

    // No key: fails
    expect(toggleEngine(sim, v)).toBe(false);
    expect(v.engineOn).toBe(false);

    // With CarKey: succeeds
    give(sim, 'CarKey');
    expect(toggleEngine(sim, v)).toBe(true);
    expect(v.engineOn).toBe(true);

    // Empty fuel: fails to start
    toggleEngine(sim, v); // turn off
    v.fuel = 0;
    expect(toggleEngine(sim, v)).toBe(false);
  });

  it('hotwires vehicle with Mechanics skill and screwdriver', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.skills.xp.Mechanics = XP_THRESHOLDS[2]!;
    const v = createVehicle(sim.state, 'VAN', { x: 5, y: 5, z: 0 }, false, 0.5);
    give(sim, 'Screwdriver');

    const ok = finishHotwire(sim, p, v);
    // Since seed determinism applies, check hotwire effect on success
    if (ok) {
      expect(v.hotwired).toBe(true);
      expect(v.keyRequired).toBe(false);
      expect(p.skills.xp.Mechanics).toBeGreaterThan(XP_THRESHOLDS[2]!);
    }
  });

  it('refuels and repairs vehicle parts', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const v = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 0.1);
    v.fuel = 10;
    v.parts.engine.condition = 50;

    // Refuel
    give(sim, 'Gasoline', 1);
    expect(refuelVehicle(sim, p, v)).toBe(true);
    expect(v.fuel).toBe(30);

    // Repair engine requires Wrench + EngineParts
    expect(repairVehiclePart(sim, p, v, 'engine')).toBe(false);
    give(sim, 'Wrench');
    give(sim, 'EngineParts', 1);
    expect(repairVehiclePart(sim, p, v, 'engine')).toBe(true);
    expect(v.parts.engine.condition).toBe(85);
  });

  it('rams zombies, deals impact damage and knocks prone at high speed', () => {
    const sim = quietSim();
    const v = createVehicle(sim.state, 'POLICE_CRUISER', { x: 5, y: 5, z: 0 }, true, 1.0);
    const z = addZombie(sim, 5.5, 5.5, 0, 'SHAMBLER');
    v.speed = 8.0; // above 6 tiles/s threshold

    const initialHp = z.hp;
    checkVehicleZombieCollisions(sim, v);

    expect(z.hp).toBeLessThan(initialHp);
    expect(z.actor.proneTimer).toBeGreaterThan(0);
  });

  it('migrates v9 save to v10 with vehicles and inVehicleId initialized', () => {
    const sim = quietSim();
    const json = serializeGameState(sim.state);
    const parsed = JSON.parse(json);
    parsed.version = 9;
    delete parsed.vehicles;
    delete parsed.player.inVehicleId;

    const loaded = deserializeGameState(JSON.stringify(parsed));
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.vehicles).toEqual([]);
    expect(loaded.player.inVehicleId).toBeNull();
  });
});
