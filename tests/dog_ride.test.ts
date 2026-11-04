import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie } from './helpers/sim_helpers';
import type { Simulation } from '../src/sim/sim_loop';
import { spawnAnimal, type AnimalState } from '../src/sim/entities/animals';
import { createVehicle, enterVehicle, exitVehicle, type VehicleState } from '../src/sim/entities/vehicle';
import { BOARD_MAX_SPEED } from '../src/sim/entities/dog_ride';
import { serializeGameState, deserializeGameState, hashState } from '../src/sim/save_load';
import { dist } from '../src/core/vec';

function setup(dogAt = { x: 8.5, y: 25.5 }): { sim: Simulation; dog: AnimalState; car: VehicleState } {
  const sim = quietSim();
  placePlayer(sim, 5.5, 25.5);
  const car = createVehicle(sim.state, 'SEDAN', { x: 5.5, y: 25.5, z: 0 }, true, 1.0);
  const dog = spawnAnimal(sim.state, 'FERAL_DOG', { ...dogAt, z: 0 });
  dog.owned = true;
  dog.morale = 80;
  dog.fedAt = sim.state.clock.totalSeconds;
  return { sim, dog, car };
}

const board = (sim: Simulation, car: VehicleState): void => { expect(enterVehicle(sim, sim.state.player, car)).toBe(true); };

describe('your dog rides along', () => {
  it('runs to the car you got into, jumps in and travels with it', () => {
    const { sim, dog, car } = setup();
    board(sim, car);
    run(sim, 90);
    expect(dog.inVehicleId).toBe(car.id);
    car.x += 20;                                       // drive off
    run(sim, 1);
    expect(dist(dog.actor.pos.x, dog.actor.pos.y, car.x, car.y)).toBeLessThan(0.01);
  });

  it('hops out next to you when you get out', () => {
    const { sim, dog, car } = setup();
    board(sim, car);
    run(sim, 90);
    car.x += 10;
    car.speed = 0;
    run(sim, 1);
    expect(exitVehicle(sim, sim.state.player, car)).toBe(true);
    run(sim, 1);
    expect(dog.inVehicleId).toBeUndefined();
    const p = sim.state.player.actor.pos;
    expect(dist(dog.actor.pos.x, dog.actor.pos.y, p.x, p.y)).toBeLessThan(1);
  });

  it('a dog told to stay, one too far away, or a moving car leaves it behind', () => {
    const staying = setup();
    staying.dog.stay = true;
    board(staying.sim, staying.car);
    run(staying.sim, 120);
    expect(staying.dog.inVehicleId).toBeUndefined();

    const far = setup({ x: 25.5, y: 25.5 });
    board(far.sim, far.car);
    run(far.sim, 120);
    expect(far.dog.inVehicleId).toBeUndefined();
    expect(far.dog.actor.pos.x).toBeCloseTo(25.5);

    const moving = setup({ x: 8.5, y: 25.5 });
    board(moving.sim, moving.car);
    run(moving.sim, 30, () => { moving.car.speed = BOARD_MAX_SPEED + 3; return {}; });
    expect(moving.dog.inVehicleId).toBeUndefined();
    expect(moving.dog.actor.pos.x).toBeCloseTo(8.5);
  });

  it('is safe from the dead while riding', () => {
    const { sim, dog, car } = setup();
    board(sim, car);
    run(sim, 90);
    const hp = dog.health;
    for (const [dx, dy] of [[0, 1], [1, 0], [0, -1]]) addZombie(sim, car.x + dx!, car.y + dy!, 0, 'SHAMBLER', true);
    run(sim, 600);
    expect(dog.health).toBe(hp);
    expect(dog.inVehicleId).toBe(car.id);
  });

  it('a riding dog survives save / load', () => {
    const { sim, dog, car } = setup();
    board(sim, car);
    run(sim, 90);
    const loaded = deserializeGameState(serializeGameState(sim.state));
    expect(loaded.animals.find((a) => a.id === dog.id)?.inVehicleId).toBe(car.id);
    expect(hashState(loaded)).toBe(hashState(sim.state));
  });
});
