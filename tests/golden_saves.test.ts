import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Simulation } from '../src/sim/sim_loop';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { emptyIntent } from '../src/sim/intent';

/**
 * Every save version ever shipped keeps a fixture (scripts/make_golden_save.ts writes the current one).
 * Old saves must load through the migrations, keep running and round-trip losslessly.
 */
const DIR = join(__dirname, 'fixtures', 'saves');
const fixtures = readdirSync(DIR).filter((f) => f.endsWith('.json'));

describe('golden saves', () => {
  it('has at least one fixture', () => expect(fixtures.length).toBeGreaterThan(0));

  for (const file of fixtures) {
    it(`${file} loads, runs and round-trips`, () => {
      const state = deserializeGameState(readFileSync(join(DIR, file), 'utf8'));
      const json = serializeGameState(state);
      expect(serializeGameState(deserializeGameState(json))).toBe(json);
      const sim = new Simulation(state);
      for (let t = 0; t < 300; t++) sim.step(emptyIntent());
      const p = sim.state.player.actor.pos;
      expect([p.x, p.y, p.z].every(Number.isFinite)).toBe(true);
      expect(sim.state.zombies.every((z) => Number.isFinite(z.actor.pos.x) && Number.isFinite(z.actor.pos.y))).toBe(true);
    });
  }
});
