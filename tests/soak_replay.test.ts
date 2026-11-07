import { describe, it, expect } from 'vitest';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { serializeGameState, deserializeGameState, hashState } from '../src/sim/save_load';
import { SurvivorBot } from '../src/sim/bot';
import { ReplayRecorder, playReplay } from '../src/sim/replay';
import type { GameState } from '../src/sim/game_state';

/** Long bot-driven runs: invariants hold, save/load mid-run is invisible, replays reproduce exactly. */
function invariants(s: GameState): string[] {
  const bad: string[] = [];
  const p = s.player.actor.pos;
  if (![p.x, p.y, p.z].every(Number.isFinite)) bad.push('player pos');
  for (const [k, v] of Object.entries(s.player.vitals)) if (!Number.isFinite(v)) bad.push(`vital ${k}`);
  for (const z of s.zombies) if (!Number.isFinite(z.actor.pos.x + z.actor.pos.y + z.actor.pos.z)) bad.push(`zombie ${z.actor.id}`);
  for (const st of s.player.inventory.items) if (!(st.count > 0)) bad.push(`stack ${st.itemId}`);
  return bad;
}

describe('soak: bot runs', () => {
  for (const seed of [3, 17]) {
    it(`neighbourhood seed ${seed}: 2 game hours keep invariants; save/load mid-run is hash-identical`, () => {
      const options = { seed, map: 'neighborhood' as const };
      const sim = new Simulation(createGameState(options));
      const bot = new SurvivorBot(seed);
      const rec = new ReplayRecorder({ kind: 'new', options });
      const TICKS = 60 * 60 * 2;
      for (let t = 0; t < TICKS && !sim.state.gameOver; t++) {
        const i = bot.intent(sim.state);
        rec.record(i);
        sim.step(i);
        if (t % 600 === 0) expect(invariants(sim.state)).toEqual([]);
        if (t === TICKS / 2) {
          const json = serializeGameState(sim.state);
          expect(hashState(deserializeGameState(json))).toBe(hashState(sim.state));
        }
      }
      // The bot actually plays: still alive, armed, and it searched the neighbourhood.
      expect(sim.state.gameOver).toBeNull();
      expect(sim.state.player.equipped).not.toBeNull();
      expect(sim.state.stats.containersSearched).toBeGreaterThanOrEqual(5);
      const replay = rec.finish(hashState(sim.state));
      const back = playReplay(JSON.parse(JSON.stringify(replay)));
      expect(back.ticks).toBe(rec.ticks);
      expect(back.hashOk).toBe(true);
    }, 120_000);
  }
});
