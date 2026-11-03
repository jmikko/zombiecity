/**
 * Balance run: npx vite-node scripts/soak.ts [seeds=8] [days=3] [map=county]
 * Plays SurvivorBot on several seeds and prints how long it lived and what killed it.
 */
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { SurvivorBot } from '../src/sim/bot';
import { getTimeOfDay, formatTime } from '../src/core/clock';
import type { MapKind } from '../src/sim/game_state';

const [seeds = '8', days = '3', map = 'county'] = process.argv.slice(2);
const rows: string[] = [];
for (let seed = 1; seed <= Number(seeds); seed++) {
  const t0 = performance.now();
  const sim = new Simulation(createGameState({ seed, map: map as MapKind }));
  const bot = new SurvivorBot(seed);
  const end = Number(days) * 24 * 3600;
  let ticks = 0;
  while (!sim.state.gameOver && ticks < end) { sim.step(bot.intent(sim.state)); ticks++; }
  const s = sim.state;
  rows.push(`seed ${seed}\t${formatTime(s.clock)}\tday ${getTimeOfDay(s.clock).day}\tkills ${s.stats.kills}\twounds ${s.stats.wounds}\t${s.gameOver ?? 'alive'}\t${((performance.now() - t0) / ticks).toFixed(2)} ms/tick`);
  console.log(rows[rows.length - 1]);
}
