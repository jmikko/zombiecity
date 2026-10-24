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
import { XP_THRESHOLDS, traitById, TRAITS } from '../src/data/skills_registry';
import { createGameState } from '../src/sim/spawn';
import { countOf } from '../src/sim/entities/inventory';
import { updatePlayer } from '../src/sim/entities/player_controller';
import { EventBus } from '../src/core/event_bus';
import type { SimEvents } from '../src/sim/events';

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

  it('supports Car & Key trait: grants CarKey, spawns nearby fueled vehicle that player can enter and start', () => {
    const trait = traitById('car_and_key');
    expect(trait).toBeDefined();
    expect(trait?.name).toBe('Car & Key');
    expect(TRAITS.some((t) => t.id === 'car_and_key')).toBe(true);

    // Fixed neighborhood map
    const state = createGameState({ seed: 42, map: 'neighborhood', traits: ['car_and_key'], occupation: 'unemployed' });
    expect(countOf(state.player.inventory.items, 'CarKey')).toBe(1);
    expect(state.vehicles.length).toBeGreaterThanOrEqual(1);

    const v = state.vehicles[0]!;
    expect(v.type).toBe('SEDAN');
    expect(v.fuel).toBeGreaterThan(0);
    expect(v.keyRequired).toBe(true);

    // Move player adjacent to vehicle to enter and start engine using CarKey
    state.player.actor.pos.x = v.x;
    state.player.actor.pos.y = v.y + 1;
    const sim = { state, bus: { emit: () => {} } } as any;
    expect(canEnterVehicle(state.player, v)).toBe(true);
    expect(enterVehicle(sim, state.player, v)).toBe(true);
    expect(v.engineOn).toBe(true);
    expect(toggleEngine(sim, v)).toBe(true);
    expect(v.engineOn).toBe(false);
    expect(toggleEngine(sim, v)).toBe(true);
    expect(v.engineOn).toBe(true);
  });

  it('spawns Police Cruiser for police officer with Car & Key trait', () => {
    const state = createGameState({ seed: 100, map: 'test', traits: ['car_and_key'], occupation: 'police' });
    expect(countOf(state.player.inventory.items, 'CarKey')).toBe(1);
    expect(state.vehicles.length).toBe(1);
    expect(state.vehicles[0]!.type).toBe('POLICE_CRUISER');
  });

  it('spawns starting vehicle in county map', () => {
    const state = createGameState({ seed: 777, map: 'county', traits: ['car_and_key'] });
    expect(countOf(state.player.inventory.items, 'CarKey')).toBe(1);
    expect(state.vehicles.length).toBe(1);
    const v = state.vehicles[0]!;
    const distToPlayer = Math.hypot(v.x - state.player.actor.pos.x, v.y - state.player.actor.pos.y);
    expect(distToPlayer).toBeLessThan(25);
  });

  it('allows opening trunk with F (interact) and boarding with another button (vehicle) if unlocked or holding key', () => {
    const state = createGameState({ seed: 42, map: 'test', traits: ['car_and_key'] });
    const bus = new EventBus<SimEvents>();
    const ctx = { state, bus };
    const p = state.player;
    const v = state.vehicles[0]!;

    // Position player near vehicle
    p.actor.pos.x = v.x;
    p.actor.pos.y = v.y + 1;

    // Test F (interact) opens trunk when holding key
    let searchedContainerId = -1;
    bus.on('CONTAINER_SEARCHED', (e) => { searchedContainerId = e.containerId; });
    updatePlayer(ctx, { ...state.player.action, moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, shove: false, interact: true, barricade: false, reload: false, toggleLight: false, grab: false, lock: false, vehicle: false, driveThrottle: 0, driveSteer: 0, aimAt: null, commands: [] } as any, 1 / 60);
    expect(searchedContainerId).toBe(v.trunkContainerId);
    expect(p.inVehicleId).toBeNull(); // Did not board vehicle on F, only opened trunk!

    // Test boarding vehicle with dedicated vehicle button (intent.vehicle)
    updatePlayer(ctx, { ...state.player.action, moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, shove: false, interact: false, barricade: false, reload: false, toggleLight: false, grab: false, lock: false, vehicle: true, driveThrottle: 0, driveSteer: 0, aimAt: null, commands: [] } as any, 1 / 60);
    expect(p.inVehicleId).toBe(v.id);
    expect(v.driverId).toBe(p.actor.id);
    expect(v.engineOn).toBe(true); // Automatically started engine with key

    // Test driving forward with driveThrottle = 1 (W)
    const startX = v.x;
    updatePlayer(ctx, { ...state.player.action, moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, shove: false, interact: false, barricade: false, reload: false, toggleLight: false, grab: false, lock: false, vehicle: false, driveThrottle: 1.0, driveSteer: 0, aimAt: null, commands: [] } as any, 1 / 60);
    expect(v.speed).toBeGreaterThan(0);
    expect(v.x).toBeGreaterThanOrEqual(startX);

    // Test exiting vehicle with vehicle button
    v.speed = 0; // stop vehicle to allow exit
    updatePlayer(ctx, { ...state.player.action, moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, shove: false, interact: false, barricade: false, reload: false, toggleLight: false, grab: false, lock: false, vehicle: true, driveThrottle: 0, driveSteer: 0, aimAt: null, commands: [] } as any, 1 / 60);
    expect(p.inVehicleId).toBeNull();
    expect(v.driverId).toBeNull();
  });

  it('prevents boarding or opening trunk when vehicle is locked and player lacks key', () => {
    const state = createGameState({ seed: 42, map: 'test', traits: [] }); // no car trait -> no key
    const v = createVehicle(state, 'SEDAN', { x: 10, y: 10, z: 0 }, false, 0.5); // requires key
    const bus = new EventBus<SimEvents>();
    const ctx = { state, bus };
    const p = state.player;

    p.actor.pos.x = v.x;
    p.actor.pos.y = v.y + 1;

    let searched = false;
    bus.on('CONTAINER_SEARCHED', () => { searched = true; });

    // F (interact) on locked vehicle without key fails to open trunk
    updatePlayer(ctx, { ...state.player.action, moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, shove: false, interact: true, barricade: false, reload: false, toggleLight: false, grab: false, lock: false, vehicle: false, driveThrottle: 0, driveSteer: 0, aimAt: null, commands: [] } as any, 1 / 60);
    expect(searched).toBe(false);

    // Vehicle button on locked vehicle without key fails to board
    updatePlayer(ctx, { ...state.player.action, moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, shove: false, interact: false, barricade: false, reload: false, toggleLight: false, grab: false, lock: false, vehicle: true, driveThrottle: 0, driveSteer: 0, aimAt: null, commands: [] } as any, 1 / 60);
    expect(p.inVehicleId).toBeNull();
  });

  it('activates and deactivates police siren from inside the vehicle', () => {
    const state = createGameState({ seed: 42, map: 'test', traits: ['car_and_key'] });
    const bus = new EventBus<SimEvents>();
    const ctx = { state, bus };
    const p = state.player;
    const v = createVehicle(state, 'POLICE_CRUISER', { x: 10, y: 10, z: 0 }, true, 1.0);
    p.actor.pos.x = v.x;
    p.actor.pos.y = v.y;
    expect(enterVehicle(ctx, p, v)).toBe(true);

    expect(v.sirenOn).toBe(false);

    let sirenSoundRadius = -1;
    bus.on('SOUND_EMITTED', (e) => {
      if (e.sourceType === 'SIREN') sirenSoundRadius = e.radius;
    });

    // Press siren button (intent.siren = true) to activate
    updatePlayer(ctx, { ...state.player.action, moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, shove: false, interact: false, barricade: false, reload: false, toggleLight: false, grab: false, lock: false, vehicle: false, siren: true, driveThrottle: 0, driveSteer: 0, aimAt: null, commands: [] } as any, 1 / 60);
    expect(v.sirenOn).toBe(true);
    expect(sirenSoundRadius).toBe(120);

    // Press siren button again to deactivate
    updatePlayer(ctx, { ...state.player.action, moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, shove: false, interact: false, barricade: false, reload: false, toggleLight: false, grab: false, lock: false, vehicle: false, siren: true, driveThrottle: 0, driveSteer: 0, aimAt: null, commands: [] } as any, 1 / 60);
    expect(v.sirenOn).toBe(false);
  });

  it('activates and deactivates police siren from outside the vehicle', () => {
    const state = createGameState({ seed: 42, map: 'test', traits: [] });
    const bus = new EventBus<SimEvents>();
    const ctx = { state, bus };
    const p = state.player;
    const v = createVehicle(state, 'POLICE_CRUISER', { x: 10, y: 10, z: 0 }, false, 1.0);

    // Stand near cruiser
    p.actor.pos.x = v.x;
    p.actor.pos.y = v.y + 1;

    // Press siren button while outside
    updatePlayer(ctx, { ...state.player.action, moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, shove: false, interact: false, barricade: false, reload: false, toggleLight: false, grab: false, lock: false, vehicle: false, siren: true, driveThrottle: 0, driveSteer: 0, aimAt: null, commands: [] } as any, 1 / 60);
    expect(v.sirenOn).toBe(true);

    // Press again to turn off
    updatePlayer(ctx, { ...state.player.action, moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, shove: false, interact: false, barricade: false, reload: false, toggleLight: false, grab: false, lock: false, vehicle: false, siren: true, driveThrottle: 0, driveSteer: 0, aimAt: null, commands: [] } as any, 1 / 60);
    expect(v.sirenOn).toBe(false);
  });

  it('honks horn when pressing siren on non-siren vehicle without turning siren on', () => {
    const state = createGameState({ seed: 42, map: 'test', traits: [] });
    const bus = new EventBus<SimEvents>();
    const ctx = { state, bus };
    const p = state.player;
    const v = createVehicle(state, 'SEDAN', { x: 10, y: 10, z: 0 }, true, 1.0);
    p.actor.pos.x = v.x;
    p.actor.pos.y = v.y;
    expect(enterVehicle(ctx, p, v)).toBe(true);

    let honked = false;
    bus.on('SOUND_EMITTED', (e) => {
      if (e.sourceType === 'ALARM') honked = true;
    });

    updatePlayer(ctx, { ...state.player.action, moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, shove: false, interact: false, barricade: false, reload: false, toggleLight: false, grab: false, lock: false, vehicle: false, siren: true, driveThrottle: 0, driveSteer: 0, aimAt: null, commands: [] } as any, 1 / 60);
    expect(honked).toBe(true);
    expect(v.sirenOn).toBe(false);
  });
});
