import { describe, it, expect } from 'vitest';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { run, give } from './helpers/sim_helpers';
import { createHorde, HORDE_MAX_OFFSET } from '../src/sim/ai/meta_director';
import { emitSound } from '../src/sim/context';

describe('MetaDirector', () => {
  it('keeps hordes off-map until a loud noise pulls them in', () => {
    const sim = new Simulation(createGameState({ seed: 3, map: 'test', spawnZombies: false, spawnNpcs: false, hordes: 3 }));
    const w = sim.state.world;
    for (const h of sim.state.director.hordes) {
      expect(h.x < 0 || h.y < 0 || h.x >= w.width || h.y >= w.height).toBe(true);
      expect(h.target).toBeNull();
    }
    emitSound(sim, { x: 10, y: 10, z: 0 }, 'WALK_STEP', -1);
    expect(sim.state.director.hordes.every((h) => h.target === null)).toBe(true);
  });

  it('a pistol shot brings off-screen hordes to the street edges within 30 seconds', () => {
    const sim = new Simulation(createGameState({ seed: 3, map: 'test', spawnZombies: false, spawnNpcs: false, hordes: 3 }));
    const p = sim.state.player;
    give(sim, 'Pistol9mm');
    p.equipped = 'Pistol9mm';
    p.loadedAmmo = 1;
    const arrivals: { at: { x: number; y: number }; tick: number }[] = [];
    sim.bus.on('HORDE_MATERIALIZED', (e) => arrivals.push({ at: e.at, tick: sim.state.tick }));
    run(sim, 1, { aim: true, attack: true, aimAt: { x: 0, y: 0 } });
    expect(sim.state.director.hordes.every((h) => h.target !== null)).toBe(true);
    run(sim, 30 * 60, { aimAt: { x: 0, y: 0 } });
    expect(arrivals.length).toBeGreaterThan(0);
    const w = sim.state.world;
    for (const a of arrivals) {
      const onEdge = a.at.x === 0 || a.at.y === 0 || a.at.x === w.width - 1 || a.at.y === w.height - 1;
      expect(onEdge).toBe(true);
    }
    const spawned = sim.state.zombies.filter((z) => z.ai.mode === 'INVESTIGATE_SOUND' || z.ai.mode === 'PURSUE');
    expect(spawned.length).toBeGreaterThan(0);
  });

  it('creates hordes within the configured off-map band', () => {
    const sim = new Simulation(createGameState({ seed: 9, map: 'test', spawnZombies: false, spawnNpcs: false, hordes: 0 }));
    for (let i = 0; i < 20; i++) {
      const h = createHorde(sim, 5);
      const w = sim.state.world;
      const dx = Math.max(-h.x, h.x - w.width, 0);
      const dy = Math.max(-h.y, h.y - w.height, 0);
      expect(Math.max(dx, dy)).toBeLessThanOrEqual(HORDE_MAX_OFFSET);
    }
  });
});
