import { describe, it, expect } from 'vitest';
import { BodyRegionId } from '../src/core/types';
import { inflictWound } from '../src/sim/entities/body_health';
import { damageZombie, zombieWoundsHuman } from '../src/sim/combat/damage';
import { Simulation } from '../src/sim/sim_loop';
import { serializeGameState, deserializeGameState, hashState } from '../src/sim/save_load';
import { pushRunLog, recentRunLog, RUN_LOG_CAP } from '../src/sim/run_log';
import { quietSim, run, addZombie } from './helpers/sim_helpers';

/** Death recap: the run log records wounds, kills, infection, thresholds and the death itself. */
describe('run log', () => {
  it('a zombie wound is logged with region, type and source', () => {
    const sim = quietSim();
    sim.state.player.worn = {};
    const z = addZombie(sim, 20, 20);
    zombieWoundsHuman(sim, z, sim.state.player);
    const e = recentRunLog(sim.state)[0]!;
    expect(['WOUND', 'BITE']).toContain(e.kind);
    expect(e.text).toMatch(/on the .+ \(Shambler\)$/);
    expect(e.t).toBe(sim.state.clock.totalSeconds);
  });

  it('wounds without a bus event (traps, cuts) are picked up by the poll, once', () => {
    const sim = quietSim();
    inflictWound(sim.state.player.body, BodyRegionId.FootLeft, 'FRACTURE', sim.state.rng);
    run(sim, 5);
    const wounds = recentRunLog(sim.state, 60).filter((e) => e.kind === 'WOUND');
    expect(wounds.map((e) => e.text)).toEqual(['Fracture on the left foot']);
  });

  it('an infectious wound logs the infection onset', () => {
    const sim = quietSim();
    sim.state.player.body.zombieInfected = true;
    run(sim, 1);
    expect(recentRunLog(sim.state).some((e) => e.kind === 'INFECTED')).toBe(true);
    run(sim, 10);
    expect(recentRunLog(sim.state, 60).filter((e) => e.kind === 'INFECTED')).toHaveLength(1);
  });

  it('thresholds log once and re-arm after recovering', () => {
    const sim = quietSim();
    const hungry = (): number => recentRunLog(sim.state, 60).filter((e) => e.text === 'Very hungry').length;
    sim.state.player.vitals.hunger = 65;
    run(sim, 30);
    expect(hungry()).toBe(1);
    sim.state.player.vitals.hunger = 30;
    run(sim, 1);
    sim.state.player.vitals.hunger = 70;
    run(sim, 1);
    expect(hungry()).toBe(2);
  });

  it('kills in one fight merge into a single entry', () => {
    const sim = quietSim();
    const id = sim.state.player.actor.id;
    for (let i = 0; i < 3; i++) damageZombie(sim, addZombie(sim, 20 + i, 20), 99, id, 0);
    const kills = recentRunLog(sim.state).filter((e) => e.kind === 'KILL');
    expect(kills).toHaveLength(1);
    expect(kills[0]!.text).toBe('Killed 3 zombies');
    expect(kills[0]!.n).toBe(3);
  });

  it('bleeding out leaves a timeline ending in the death', () => {
    const sim = quietSim();
    inflictWound(sim.state.player.body, BodyRegionId.Neck, 'LACERATION', sim.state.rng);
    run(sim, 60 * 70);
    expect(sim.state.gameOver).toBe('Bled out');
    const tail = recentRunLog(sim.state, 10);
    const texts = tail.map((e) => e.text);
    expect(texts).toContain('Laceration on the neck');
    expect(texts).toContain('Bleeding heavily');
    expect(texts).toContain('Critically injured');
    expect(tail[tail.length - 1]).toMatchObject({ kind: 'DEATH', text: 'Bled out' });
    for (let i = 1; i < tail.length; i++) expect(tail[i]!.t).toBeGreaterThanOrEqual(tail[i - 1]!.t);
  });

  it('is a ring buffer capped at RUN_LOG_CAP entries', () => {
    const sim = quietSim();
    for (let i = 0; i < RUN_LOG_CAP + 15; i++) pushRunLog(sim.state, 'NEED', `entry ${i}`);
    const all = recentRunLog(sim.state, 1000);
    expect(all).toHaveLength(RUN_LOG_CAP);
    expect(all[0]!.text).toBe('entry 15');
    expect(recentRunLog(sim.state, 3).map((e) => e.text)).toEqual([`entry ${RUN_LOG_CAP + 12}`, `entry ${RUN_LOG_CAP + 13}`, `entry ${RUN_LOG_CAP + 14}`]);
  });

  it('survives save/load without re-logging old wounds; continuation stays hash-identical', () => {
    const sim = quietSim();
    sim.state.player.vitals.thirst = 70;
    inflictWound(sim.state.player.body, BodyRegionId.ArmLeft, 'SCRATCH', sim.state.rng);
    run(sim, 10);
    const json = serializeGameState(sim.state);
    const loaded = new Simulation(deserializeGameState(json));
    expect(loaded.state.runLog).toEqual(sim.state.runLog);
    run(sim, 120);
    run(loaded, 120);
    expect(recentRunLog(loaded.state, 60).filter((e) => e.kind === 'WOUND')).toHaveLength(1);
    expect(hashState(loaded.state)).toBe(hashState(sim.state));
  });
});
