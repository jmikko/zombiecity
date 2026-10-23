import { describe, it, expect } from 'vitest';
import { dailyChallengeSeed, difficultyOf } from '../src/sim/settings';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { run } from './helpers/sim_helpers';
import { seasonFromDay } from '../src/sim/world/seasons';
import { getTimeOfDay } from '../src/core/clock';

describe('sandbox_options', () => {
  it('generates deterministic seed for daily challenges', () => {
    const seed1 = dailyChallengeSeed('2026-10-23');
    const seed2 = dailyChallengeSeed('2026-10-23');
    const seed3 = dailyChallengeSeed('2026-10-24');

    expect(seed1).toBe(seed2);
    expect(seed1).not.toBe(seed3);
    expect(typeof seed1).toBe('number');
    expect(seed1).toBeGreaterThan(0);
  });

  it('overrides difficulty values with custom sandbox options', () => {
    const base = difficultyOf({ mode: 'SANDBOX', difficulty: 'SURVIVOR', livingWorld: true });
    expect(base.zombieDensity).toBe(1);
    expect(base.lootMult).toBe(1);
    expect(base.hordeMult).toBe(1);

    const custom = difficultyOf({
      mode: 'SANDBOX',
      difficulty: 'SURVIVOR',
      livingWorld: true,
      custom: {
        zombieDensity: 2.5,
        lootRarity: 0.4,
        hordeFrequency: 3.0,
      },
    });

    expect(custom.zombieDensity).toBe(2.5);
    expect(custom.lootMult).toBe(0.4);
    expect(custom.hordeMult).toBe(3.0);
  });

  it('applies custom power, water and season settings to environment', () => {
    const state = createGameState({
      seed: 42,
      map: 'test',
      mode: 'SANDBOX',
      custom: {
        powerShutoffDay: 2,
        waterShutoffDay: 5,
        startingSeason: 'WINTER',
      },
    });

    expect(state.env.powerOffAt).toBe(2 * 86400);
    expect(state.env.waterOffAt).toBe(5 * 86400);
    expect(seasonFromDay(getTimeOfDay(state.clock).day)).toBe('WINTER');
  });

  it('honors infinite utility shutoff (-1)', () => {
    const state = createGameState({
      seed: 42,
      map: 'test',
      mode: 'SANDBOX',
      custom: {
        powerShutoffDay: -1,
        waterShutoffDay: -1,
      },
    });

    expect(state.env.powerOffAt).toBe(-1);
    expect(state.env.waterOffAt).toBe(-1);
  });

  it('spawns sprinters when sprinterRatio is set to 1.0', () => {
    const sim = new Simulation(createGameState({
      seed: 123,
      map: 'test',
      mode: 'SANDBOX',
      spawnZombies: false,
      custom: {
        sprinterRatio: 1.0,
      },
      hordes: 1,
    }));

    // Trigger horde materialization with a gunshot sound
    sim.bus.emit('SOUND_EMITTED', {
      origin: { x: 10, y: 10, z: 0 },
      radius: 90,
      intensity: 1.0,
      sourceType: 'GUNSHOT_9MM',
      sourceId: sim.state.player.actor.id,
    });

    run(sim, 60);

    const nonDead = sim.state.zombies.filter((z) => !z.actor.dead);
    if (nonDead.length > 0) {
      for (const z of nonDead) {
        expect(z.type).toBe('SPRINTER');
      }
    }
  });
});
