import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer } from './helpers/sim_helpers';
import { spawnAnimal, damageAnimal, canButcher, startButcher, finishButcher } from '../src/sim/entities/animals';
import { countOf, addItem } from '../src/sim/entities/inventory';
import { updateAnimalBrain } from '../src/sim/ai/animal_brain';
import { shoveOrStomp, hasShoveTarget } from '../src/sim/combat/combat_resolver';

describe('Animals & Wildlife AI', () => {
  it('shoving at an animal in front of you does not crash (shoves only move the dead)', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 10.5);
    sim.state.player.actor.facing = { x: 1, y: 0 };
    const dog = spawnAnimal(sim.state, 'FERAL_DOG', { x: 5.3, y: 10.5, z: 0 });
    expect(hasShoveTarget(sim, sim.state.player)).toBe(false);
    expect(() => shoveOrStomp(sim, sim.state.player)).not.toThrow();
    expect(dog.actor.push ?? { x: 0, y: 0 }).toEqual({ x: 0, y: 0 });
  });

  it('deer flees from nearby humans and zombies', () => {
    const sim = quietSim();
    placePlayer(sim, 4, 4);
    const deer = spawnAnimal(sim.state, 'DEER', { x: 8, y: 4, z: 0 });
    expect(deer.state).toBe('IDLE');

    // Run brain update
    updateAnimalBrain(sim, deer);
    expect(deer.state).toBe('FLEE');
    expect(deer.fleeFrom).toEqual({ x: 4, y: 4 });
    // Animal facing/moving away from player (+x)
    expect(deer.actor.pos.x).toBeGreaterThan(8);
  });

  it('rabbit flees when approached', () => {
    const sim = quietSim();
    placePlayer(sim, 4, 15);
    const rabbit = spawnAnimal(sim.state, 'RABBIT', { x: 7, y: 15, z: 0 });

    updateAnimalBrain(sim, rabbit);
    expect(rabbit.state).toBe('FLEE');
    expect(rabbit.actor.pos.x).toBeGreaterThan(7);
  });

  it('feral dog pursues and attacks human targets', () => {
    const sim = quietSim();
    placePlayer(sim, 4, 10);
    const dog = spawnAnimal(sim.state, 'FERAL_DOG', { x: 8, y: 10, z: 0 });

    // Brain detects player in aggro range
    updateAnimalBrain(sim, dog);
    expect(dog.state).toBe('ATTACK');
    expect(dog.targetId).toBe(sim.state.player.actor.id);

    // Position dog adjacent to player and trigger attack
    dog.actor.pos = { x: 4.8, y: 10, z: 0 };
    dog.attackCooldown = 0;
    updateAnimalBrain(sim, dog);

    // Player should receive a wound
    const totalWounds = sim.state.player.body.regions.reduce((acc, r) => acc + r.wounds.length, 0);
    expect(totalWounds).toBeGreaterThan(0);
    expect(dog.attackCooldown).toBeGreaterThan(0);
  });

  it('crow scatters noisily when disturbed within 6 tiles', () => {
    const sim = quietSim();
    placePlayer(sim, 4, 20);
    const crow = spawnAnimal(sim.state, 'CROW', { x: 6, y: 20, z: 0 });
    expect(crow.state).toBe('IDLE');

    let soundEmitted = false;
    sim.bus.on('SOUND_EMITTED', (e) => {
      if (e.sourceType === 'ALARM' && e.radius === 10) soundEmitted = true;
    });

    updateAnimalBrain(sim, crow);
    expect(crow.state).toBe('FLEE');
    expect(soundEmitted).toBe(true);
  });

  it('player can hunt animals with melee or firearms and butcher them with a knife', () => {
    const sim = quietSim();
    placePlayer(sim, 5, 5);
    const p = sim.state.player;
    p.actor.facing = { x: 1, y: 0 };

    const deer = spawnAnimal(sim.state, 'DEER', { x: 5.8, y: 5, z: 0 });

    // Damage deer until dead
    damageAnimal(sim, deer, 35, p.actor.id);
    expect(deer.dead).toBe(true);
    expect(deer.state).toBe('DEAD');

    // Cannot butcher without blade
    expect(canButcher(p, deer)).toBe(false);

    // Give hunting knife
    addItem(p.inventory.items, 'HuntingKnife', 1);
    expect(canButcher(p, deer)).toBe(true);

    const started = startButcher(sim, p, deer);
    expect(started).toBe(true);
    expect(p.action?.kind).toBe('BUTCHER');

    finishButcher(sim, p, deer.id);
    expect(deer.butchered).toBe(true);
    expect(countOf(p.inventory.items, 'RawVenison')).toBe(2);
    expect(countOf(p.inventory.items, 'AnimalHide')).toBe(1);
    expect(p.skills.xp.Foraging).toBeGreaterThanOrEqual(15);
    expect(p.skills.xp.Trapping).toBeGreaterThanOrEqual(10);
  });
});
