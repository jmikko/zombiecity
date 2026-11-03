import { describe, it, expect } from 'vitest';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { spawnZombie } from '../src/sim/spawn_entities';
import { emptyIntent } from '../src/sim/intent';

/**
 * Coarse sim budget: a neighbourhood with 200 awake zombies must tick well inside a 60 Hz frame.
 * The bound is loose (CI machines vary); it exists to catch order-of-magnitude regressions.
 */
const BUDGET_MS = 8;

describe('performance budget', () => {
  it(`200 zombies tick in under ${BUDGET_MS} ms on average`, () => {
    const s = createGameState({ seed: 9, map: 'neighborhood' });
    s.zombies.length = 0;
    const p = s.player.actor.pos;
    for (let i = 0; i < 200; i++) {
      const a = (i / 200) * Math.PI * 2;
      spawnZombie(s, 'SHAMBLER', { x: p.x + Math.cos(a) * (8 + (i % 12)), y: p.y + Math.sin(a) * (8 + (i % 12)), z: 0 }, false);
    }
    const sim = new Simulation(s);
    for (let t = 0; t < 60; t++) sim.step(emptyIntent()); // warm-up (JIT, path caches)
    const start = performance.now();
    const ticks = 240;
    for (let t = 0; t < ticks; t++) sim.step(emptyIntent());
    const avg = (performance.now() - start) / ticks;
    expect(avg).toBeLessThan(BUDGET_MS);
  });
});
