/**
 * Replay check: npx vite-node scripts/replay.ts zc-replay-<seed>-<date>.json
 * Plays a downloaded input replay headlessly and reports how it ended and whether the
 * final state hash matches the one recorded in the browser (exit code 1 on a mismatch).
 */
import { readFileSync } from 'node:fs';
import { playReplay, type Replay } from '../src/sim/replay';
import { formatTime } from '../src/core/clock';
import { hashState } from '../src/sim/save_load';
import { recentRunLog } from '../src/sim/run_log';

const file = process.argv[2];
if (!file) {
  console.error('usage: npx vite-node scripts/replay.ts <replay.json>');
  process.exit(2);
}
const replay = JSON.parse(readFileSync(file, 'utf8')) as Replay;
if (replay.format !== 1) {
  console.error(`unsupported replay format ${String(replay.format)}`);
  process.exit(2);
}
const t0 = performance.now();
const { sim, ticks, hashOk } = playReplay(replay);
const s = sim.state;
console.log(`base      ${replay.base.kind === 'new' ? `new game, seed ${replay.base.options.seed}, map ${replay.base.options.map ?? 'county'}` : 'saved game'}`);
console.log(`ticks     ${ticks} (${(ticks / 60 / 60).toFixed(1)} real minutes) in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
console.log(`final     ${formatTime(s.clock)}`);
console.log(`gameOver  ${s.gameOver ?? 'alive'}`);
console.log(`hash      ${hashState(s)}${replay.endHash ? ` (recorded ${replay.endHash})` : ''}`);
console.log(`match     ${hashOk === null ? 'no recorded hash' : hashOk ? 'yes' : 'NO - the run diverged'}`);
const recap = recentRunLog(s, 10);
if (recap.length) {
  console.log('last events:');
  for (const e of recap) console.log(`  ${formatTime({ totalSeconds: e.t })}  ${e.text}`);
}
if (hashOk === false) process.exit(1);
