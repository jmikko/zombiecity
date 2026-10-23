import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer } from './helpers/sim_helpers';
import { createVehicle, enterVehicle } from '../src/sim/entities/vehicle';
import { updateVehiclePhysics } from '../src/sim/entities/vehicle_physics';
import { VEHICLES } from '../src/data/vehicles_registry';

describe('Vehicle Physics & Driving Model', () => {
  it('accelerates up to maxSpeed and brakes into reverse', () => {
    const sim = quietSim();
    const v = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 1.0);
    v.engineOn = true;
    const def = VEHICLES.SEDAN;

    // Throttle forward for 2 seconds
    for (let i = 0; i < 120; i++) {
      updateVehiclePhysics(sim, v, 1.0, 0, 1 / 60);
    }
    expect(v.speed).toBeGreaterThan(10.0);
    expect(v.speed).toBeLessThanOrEqual(def.maxSpeed);

    // Brake / reverse
    for (let i = 0; i < 60; i++) {
      updateVehiclePhysics(sim, v, -1.0, 0, 1 / 60);
    }
    expect(v.speed).toBeLessThan(5.0);
  });

  it('steers heading proportional to speed', () => {
    const sim = quietSim();
    const v = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 1.0);
    v.engineOn = true;
    v.speed = 8.0;

    const initialAngle = v.angle;
    // Steer right for 1 second
    for (let i = 0; i < 60; i++) {
      updateVehiclePhysics(sim, v, 0.5, 1.0, 1 / 60);
    }
    expect(v.angle).toBeGreaterThan(initialAngle);
  });

  it('crashes into obstacles, stops speed and inflicts damage', () => {
    const sim = quietSim();
    const v = createVehicle(sim.state, 'SEDAN', { x: 8, y: 10, z: 0 }, true, 1.0);
    v.engineOn = true;
    v.speed = 10.0;
    v.angle = 0; // heading east directly into house west wall at x=10

    const initialBody = v.parts.body.condition;
    // Advance towards wall
    for (let i = 0; i < 30; i++) {
      updateVehiclePhysics(sim, v, 1.0, 0, 1 / 60);
      if (v.speed === 0) break;
    }

    expect(v.speed).toBe(0);
    expect(v.parts.body.condition).toBeLessThan(initialBody);
  });

  it('synchronises driver position to vehicle while driving', () => {
    const sim = quietSim();
    placePlayer(sim, 5, 5);
    const p = sim.state.player;
    const v = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 1.0);
    enterVehicle(sim, p, v);
    v.engineOn = true;

    // Drive forward with player intent (W = forward)
    run(sim, 60, { moveY: -1.0 });

    expect(v.x).toBeGreaterThan(5.0);
    expect(p.actor.pos.x).toBe(v.x);
    expect(p.actor.pos.y).toBe(v.y);
  });
});
