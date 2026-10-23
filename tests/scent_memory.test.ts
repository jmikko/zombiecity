import { describe, it, expect } from 'vitest';
import { quietSim, addZombie } from './helpers/sim_helpers';
import { updateScent, findScentNear, BASE_SCENT_LIFETIME, MAX_SCENT_NODES } from '../src/sim/ai/scent';
import { addChunkHeat, decayChunkHeat, hottestChunkTarget, updateZombieMemory } from '../src/sim/ai/zombie_memory';
import { inflictWound } from '../src/sim/entities/body_health';
import { BodyRegionId } from '../src/core/types';

describe('Player Scent Trail', () => {
  it('drops scent nodes as the player moves', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.actor.pos.x = 10;
    p.actor.pos.y = 10;

    updateScent(sim, 0.1);
    expect(sim.state.scentTrail.length).toBe(1);
    expect(sim.state.scentTrail[0]?.x).toBe(10);
    expect(sim.state.scentTrail[0]?.y).toBe(10);

    // Moving less than 1 tile does not drop a new node
    p.actor.pos.x = 10.5;
    updateScent(sim, 0.1);
    expect(sim.state.scentTrail.length).toBe(1);

    // Moving >= 1 tile drops a new node
    p.actor.pos.x = 11.5;
    updateScent(sim, 0.1);
    expect(sim.state.scentTrail.length).toBe(2);
  });

  it('doubles scent lifetime when bleeding and halves in rain', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.actor.pos.x = 10;
    p.actor.pos.y = 10;

    // Normal lifetime
    updateScent(sim, 0.1);
    expect(sim.state.scentTrail[0]?.maxAge).toBe(BASE_SCENT_LIFETIME);

    // Bleeding
    inflictWound(p.body, BodyRegionId.ArmLeft, 'LACERATION', sim.state.rng);
    p.actor.pos.x = 12;
    updateScent(sim, 0.1);
    const bleedNode = sim.state.scentTrail[sim.state.scentTrail.length - 1];
    expect(bleedNode?.maxAge).toBe(BASE_SCENT_LIFETIME * 2);

    // Rain
    sim.state.env.weather.rain = 0.5;
    p.actor.pos.x = 14;
    updateScent(sim, 0.1);
    const rainNode = sim.state.scentTrail[sim.state.scentTrail.length - 1];
    expect(rainNode?.maxAge).toBe(BASE_SCENT_LIFETIME * 2 * 0.5);
  });

  it('caps at MAX_SCENT_NODES and ages nodes out', () => {
    const sim = quietSim();
    const p = sim.state.player;

    for (let i = 0; i < MAX_SCENT_NODES + 10; i++) {
      p.actor.pos.x = 10 + i * 1.5;
      updateScent(sim, 0.01);
    }
    expect(sim.state.scentTrail.length).toBe(MAX_SCENT_NODES);

    // Advance time past maxAge
    updateScent(sim, BASE_SCENT_LIFETIME + 5);
    expect(sim.state.scentTrail.length).toBe(1); // Only the newly dropped one remains
  });

  it('finds newest scent near location on same floor', () => {
    const sim = quietSim();
    sim.state.scentTrail = [
      { x: 10, y: 10, z: 0, age: 20, maxAge: 90 },
      { x: 11, y: 10, z: 0, age: 5, maxAge: 90 },
      { x: 10, y: 10, z: 1, age: 1, maxAge: 90 },
    ];

    // Node on level 1 ignored when querying level 0
    const near = findScentNear(sim.state, 10.5, 10, 0, 2.0);
    expect(near).not.toBeNull();
    expect(near?.x).toBe(11); // newer than age 20
    expect(near?.age).toBe(5);

    // Out of range returns null
    const far = findScentNear(sim.state, 20, 20, 0, 2.0);
    expect(far).toBeNull();
  });
});

describe('Zombie Memory & Chunk Heat', () => {
  it('updates zombie memory and loiters at last seen spot', () => {
    const sim = quietSim();
    const z = addZombie(sim, 10, 10, 0, 'SHAMBLER');
    z.ai.mode = 'WANDER';
    z.ai.lastSeenAt = { x: 15, y: 10, z: 0 };
    z.ai.lastSeenTick = sim.state.tick;

    // Moving toward last seen
    updateZombieMemory(sim.state, z, 0.1);
    expect(z.ai.target).toEqual({ x: 15, y: 10, z: 0 });

    // When reached, starts loitering
    z.actor.pos.x = 15;
    z.actor.pos.y = 10;
    updateZombieMemory(sim.state, z, 10.0);
    expect(z.ai.loiterTimer).toBe(10.0);
    expect(z.ai.lastSeenAt).not.toBeNull();

    // After 60s loitering, memory clears
    updateZombieMemory(sim.state, z, 55.0);
    expect(z.ai.lastSeenAt).toBeNull();
    expect(z.ai.loiterTimer).toBe(0);
  });

  it('tracks noise heat per chunk and targets hottest chunk', () => {
    const sim = quietSim();
    expect(hottestChunkTarget(sim.state)).toBeNull();

    // Gunshot noise emitted in chunk (1, 1, 0) -> tile (40, 40)
    addChunkHeat(sim.state, 40, 40, 0, 3);
    addChunkHeat(sim.state, 10, 10, 0, 1);

    const target = hottestChunkTarget(sim.state);
    expect(target).not.toBeNull();
    expect(target?.x).toBe(32 + 16);
    expect(target?.y).toBe(32 + 16);

    // Heat decays over game time
    decayChunkHeat(sim.state, 3600); // 1 hour
    expect(sim.state.chunkHeat['0,0,0']).toBeUndefined(); // decayed below 0.05
  });
});
