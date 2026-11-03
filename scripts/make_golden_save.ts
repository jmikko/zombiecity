/** Writes tests/fixtures/saves/v<SAVE_VERSION>_<map>.json: a played-in save kept forever so migrations stay tested. */
import { writeFileSync } from 'node:fs';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { serializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION, type MapKind } from '../src/sim/game_state';
import { emptyIntent } from '../src/sim/intent';

for (const map of ['test', 'neighborhood'] as MapKind[]) {
  const sim = new Simulation(createGameState({ seed: 4242, map }));
  for (let t = 0; t < 1200; t++) {
    const i = emptyIntent();
    i.moveX = Math.floor(t / 120) % 2 ? 1 : -1;
    i.moveY = Math.floor(t / 200) % 2 ? 1 : -1;
    i.attack = t % 50 === 0;
    sim.step(i);
  }
  const file = `tests/fixtures/saves/v${SAVE_VERSION}_${map}.json`;
  const json = serializeGameState(sim.state);
  writeFileSync(file, json);
  console.log(file, json.length);
}
