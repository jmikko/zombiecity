import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer } from './helpers/sim_helpers';
import { createVehicle, enterVehicle } from '../src/sim/entities/vehicle';
import { updateVehiclePhysics } from '../src/sim/entities/vehicle_physics';
import { VEHICLES } from '../src/data/vehicles_registry';
import { setEdgeStructure, edgeStructure } from '../src/sim/world/tile_flags';
import { WallMat } from '../src/data/materials';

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

  it('actively brakes forward speed down to zero before engaging reverse', () => {
    const sim = quietSim();
    const v = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 1.0);
    v.engineOn = true;
    v.speed = 10.0;

    // Apply brake for 15 ticks (0.25s)
    for (let i = 0; i < 15; i++) {
      updateVehiclePhysics(sim, v, -1.0, 0, 1 / 60);
    }
    // Forward speed should drop rapidly due to 2.2x braking deceleration
    expect(v.speed).toBeLessThan(6.5);
    expect(v.speed).toBeGreaterThanOrEqual(0);

    // Continue braking until stopped and then into reverse
    for (let i = 0; i < 45; i++) {
      updateVehiclePhysics(sim, v, -1.0, 0, 1 / 60);
    }
    expect(v.speed).toBeLessThan(0);
  });

  it('provides responsive steering at low speeds and when starting from rest', () => {
    const sim = quietSim();
    const v = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 1.0);
    v.engineOn = true;
    v.speed = 1.0; // low speed maneuver

    const startAngle = v.angle;
    // Steer right for 30 ticks (0.5s)
    for (let i = 0; i < 30; i++) {
      updateVehiclePhysics(sim, v, 0.5, 1.0, 1 / 60);
    }
    const turnedAngle = v.angle - startAngle;
    // Should have substantial turning authority (at least 0.5 radians in 0.5s)
    expect(turnedAngle).toBeGreaterThan(0.5);
  });

  it('scrubs speed slightly when cornering hard', () => {
    const sim = quietSim();
    const v = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 1.0);
    v.engineOn = true;
    v.speed = 8.0;

    // Coast while steering hard vs coast without steering
    for (let i = 0; i < 30; i++) {
      updateVehiclePhysics(sim, v, 0, 1.0, 1 / 60);
    }
    const speedWithTurn = v.speed;

    const v2 = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 1.0);
    v2.engineOn = true;
    v2.speed = 8.0;
    for (let i = 0; i < 30; i++) {
      updateVehiclePhysics(sim, v2, 0, 0, 1 / 60);
    }
    const speedStraight = v2.speed;

    expect(speedWithTurn).toBeLessThan(speedStraight);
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

  it('drives over bushes without crashing or damaging the car, crushing the bush', () => {
    const sim = quietSim();
    // Place a bush at (6, 5)
    sim.state.world.set('furnitureId', 6, 5, 0, 25);
    sim.state.world.addFlags(6, 5, 0, 1 << 10); // BLOCKS_MOVEMENT

    const v = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 1.0);
    v.engineOn = true;
    v.speed = 6.0;
    v.angle = 0; // East towards x=6

    const initialBody = v.parts.body.condition;
    const initialEngine = v.parts.engine.condition;

    // Drive forward for 20 ticks (1/3s) over the bush at x=6
    for (let i = 0; i < 20; i++) {
      updateVehiclePhysics(sim, v, 1.0, 0, 1 / 60);
    }

    // Vehicle should NOT have stopped or crashed
    expect(v.x).toBeGreaterThan(6.0);
    expect(v.speed).toBeGreaterThan(0);
    expect(v.parts.body.condition).toBe(initialBody);
    expect(v.parts.engine.condition).toBe(initialEngine);

    // Bush at (6, 5) should have been crushed/removed
    expect(sim.state.world.get('furnitureId', 6, 5, 0)).toBe(0);
  });

  it('stops working and shuts down when taking critical damage', () => {
    const sim = quietSim();
    const v = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 1.0);
    v.engineOn = true;
    v.speed = 5.0;

    // Break engine completely
    v.parts.engine.condition = 0;

    // Run physics tick
    updateVehiclePhysics(sim, v, 1.0, 0, 1 / 60);

    // Engine should be shut off, speed set to 0, vehicle unable to accelerate
    expect(v.engineOn).toBe(false);
    expect(v.speed).toBe(0);

    // Attempting to throttle while wrecked should produce no movement
    updateVehiclePhysics(sim, v, 1.0, 0, 1 / 60);
    expect(v.speed).toBe(0);
  });

  it('breaks fences when crashing into them, taking damage and driving through', () => {
    const sim = quietSim();
    // Place a wooden fence along the West edge of (7, 5)
    setEdgeStructure(sim.state.world, { x: 7, y: 5, z: 0, edge: 'W' }, 'WALL', WallMat.FENCE);

    const v = createVehicle(sim.state, 'SEDAN', { x: 5, y: 5, z: 0 }, true, 1.0);
    v.engineOn = true;
    v.speed = 8.0;
    v.angle = 0; // heading east directly into fence at x=7

    const initialBody = v.parts.body.condition;
    const initialEngine = v.parts.engine.condition;

    let fenceBroken = false;
    sim.bus.on('EDGE_BROKEN', (e) => {
      if (e.kind === 'FENCE') fenceBroken = true;
    });

    // Drive forward for 30 ticks (0.5s)
    for (let i = 0; i < 30; i++) {
      updateVehiclePhysics(sim, v, 1.0, 0, 1 / 60);
    }

    // Fence should have been broken
    expect(fenceBroken).toBe(true);
    expect(edgeStructure(sim.state.world, 7, 5, 0, 'W')).toBe('NONE');

    // Car should have driven through past x=7
    expect(v.x).toBeGreaterThan(7.0);

    // Car took damage from smashing through the fence
    expect(v.parts.body.condition).toBeLessThan(initialBody);
    expect(v.parts.engine.condition).toBeLessThan(initialEngine);
  });
});
