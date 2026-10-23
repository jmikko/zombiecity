import { createGameState, type NewGameOptions } from '../../src/sim/spawn';
import { Simulation } from '../../src/sim/sim_loop';
import { emptyIntent, type PlayerIntent } from '../../src/sim/intent';
import type { GameState } from '../../src/sim/game_state';

/** Test map without zombies / NPCs / hordes unless asked for. */
export function quietState(over: Partial<NewGameOptions> = {}): GameState {
  return createGameState({ seed: 1234, map: 'test', spawnZombies: false, spawnNpcs: false, hordes: 0, ...over });
}

export function quietSim(over: Partial<NewGameOptions> = {}): Simulation {
  return new Simulation(quietState(over));
}

/** Run `ticks` steps with a fixed (or per-tick generated) intent. */
export function run(sim: Simulation, ticks: number, intent: Partial<PlayerIntent> | ((t: number) => Partial<PlayerIntent>) = {}): void {
  for (let t = 0; t < ticks; t++) {
    const part = typeof intent === 'function' ? intent(t) : intent;
    sim.step({ ...emptyIntent(), ...part });
  }
}

export function placePlayer(sim: Simulation, x: number, y: number, z = 0): void {
  const a = sim.state.player.actor;
  a.pos = { x, y, z };
  a.level = z;
  a.stairRun = -1;
}
