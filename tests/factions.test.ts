import { describe, it, expect } from 'vitest';
import { quietSim } from './helpers/sim_helpers';
import { adjustFactionStance, updateFactions } from '../src/sim/ai/factions';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION } from '../src/sim/game_state';

describe('Survivors 2.0: Factions System', () => {
  it('initializes default county factions with appropriate stances', () => {
    const sim = quietSim();
    const factions = sim.state.factions;
    expect(factions).toBeDefined();
    expect(factions.length).toBeGreaterThanOrEqual(3);

    const raiders = factions.find((f) => f.id === 'raiders');
    const militia = factions.find((f) => f.id === 'militia');
    const commune = factions.find((f) => f.id === 'commune');

    expect(raiders?.stance).toBeLessThan(0);
    expect(militia?.stance).toBe(0);
    expect(commune?.stance).toBeGreaterThan(0);
  });

  it('adjusts faction stance through trading/gifting or hostility and clamps to [-100, 100]', () => {
    const sim = quietSim();
    adjustFactionStance(sim, 'commune', 30, 'Gifted medicine');
    const commune = sim.state.factions.find((f) => f.id === 'commune')!;
    expect(commune.stance).toBe(55);

    // Clamp at 100
    adjustFactionStance(sim, 'commune', 100);
    expect(commune.stance).toBe(100);

    // Negative adjustment and clamp at -100
    adjustFactionStance(sim, 'commune', -250);
    expect(commune.stance).toBe(-100);
  });

  it('grows faction members over time when food is sufficient', () => {
    const sim = quietSim();
    const commune = sim.state.factions.find((f) => f.id === 'commune')!;
    commune.memberCount = 5;
    commune.foodStock = 20;

    // Advance clock past 2 days (172800 s)
    sim.state.clock.totalSeconds = 172800;
    updateFactions(sim, 10);

    expect(commune.memberCount).toBe(6);
    expect(commune.foodStock).toBe(18);
  });

  it('migrates v11 save to v12 with factions initialized', () => {
    const sim = quietSim();
    const json = serializeGameState(sim.state);
    const parsed = JSON.parse(json);
    parsed.version = 11;
    delete parsed.factions;

    const loaded = deserializeGameState(JSON.stringify(parsed));
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.factions).toBeDefined();
    expect(loaded.factions.length).toBeGreaterThanOrEqual(3);
  });
});
