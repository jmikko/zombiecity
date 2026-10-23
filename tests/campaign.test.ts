import { describe, it, expect } from 'vitest';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { run, placePlayer, give } from './helpers/sim_helpers';
import { countyPlan, SECTOR_SIZE } from '../src/sim/world/county/county_plan';
import { helipadRect, campaignObjective } from '../src/sim/campaign';
import { createClock } from '../src/core/clock';
import { tileWalkable } from '../src/sim/world/tile_flags';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';

const campaignSim = (difficulty: 'CASUAL' | 'SURVIVOR' | 'NIGHTMARE' = 'SURVIVOR'): Simulation =>
  new Simulation(createGameState({ seed: 21, map: 'county', mode: 'CAMPAIGN', difficulty, spawnNpcs: false, hordes: 0 }));

function walkableNear(sim: Simulation, x: number, y: number): [number, number] {
  for (let r = 0; r < 30; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (tileWalkable(sim.state.world, Math.floor(x) + dx, Math.floor(y) + dy, 0)) return [Math.floor(x) + dx + 0.5, Math.floor(y) + dy + 0.5];
    }
  }
  throw new Error('no walkable tile');
}

function teleport(sim: Simulation, x: number, y: number): void {
  placePlayer(sim, x, y);
  sim.state.zombies = [];
  run(sim, 21);
  const [wx, wy] = walkableNear(sim, x, y);
  placePlayer(sim, wx, wy);
  sim.state.zombies = [];
}

describe('campaign', () => {
  it('starts in the small town with a radio hidden nearby and a difficulty-based deadline', () => {
    const sim = campaignSim();
    const c = sim.state.campaign!;
    expect(c.step).toBe('FIND_RADIO');
    expect(c.radioAt).not.toBeNull();
    expect(c.deadline).toBe(7 * 86400 + 12 * 3600);
    expect(campaignSim('NIGHTMARE').state.campaign!.deadline).toBe(5 * 86400 + 12 * 3600);
    const plan = countyPlan(21);
    const small = plan.towns[1]!;
    const p = sim.state.player.actor.pos;
    expect(Math.floor(p.x / SECTOR_SIZE)).toBe(small.sx0);
    const stored = [...sim.state.containers, ...Object.values(sim.state.stream!.frozen).flatMap((f) => f.containers)];
    expect(stored.some((ct) => ct.items.some((s) => s.itemId === 'EmergencyRadio'))).toBe(true);
    expect(campaignObjective(sim.state)!.marker).toEqual(c.radioAt);
  });

  it('plays through: radio, dawn broadcast, WKNX power, transmission, base, helicopter', () => {
    const sim = campaignSim();
    const s = sim.state;
    const c = s.campaign!;
    const plan = countyPlan(21);
    give(sim, 'EmergencyRadio');
    run(sim, 60);
    expect(c.step).toBe('LISTEN');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'EmergencyRadio' }] });
    expect(c.step).toBe('LISTEN');
    s.clock = createClock(2, 7, 0);
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'EmergencyRadio' }] });
    expect(c.step).toBe('REACH_STATION');
    const radio = plan.landmarks.find((l) => l.id === 'radio')!;
    teleport(sim, radio.sx * SECTOR_SIZE + 48, radio.sy * SECTOR_SIZE + 30);
    run(sim, 60);
    expect(c.step).toBe('POWER_STATION');
    expect(c.consoleAt).not.toBeNull();
    const gen = s.env.generators.find((g) => Math.hypot(g.x - c.consoleAt!.x, g.y - c.consoleAt!.y) < 14)!;
    expect(gen).toBeDefined();
    gen.fuel = 80;
    gen.on = true;
    run(sim, 60);
    expect(c.step).toBe('TRANSMIT');
    sim.bus.emit('RADIO_CONSOLE', { actorId: s.player.actor.id, ...c.consoleAt!, powered: true });
    expect(c.step).toBe('REACH_BASE');
    const base = plan.landmarks.find((l) => l.id === 'military')!;
    teleport(sim, base.sx * SECTOR_SIZE + 30, base.sy * SECTOR_SIZE + 30);
    run(sim, 60);
    expect(c.step).toBe('SIGNAL');
    sim.bus.emit('RADIO_CONSOLE', { actorId: s.player.actor.id, x: base.sx * SECTOR_SIZE + 30, y: base.sy * SECTOR_SIZE + 30, z: 0, powered: false });
    expect(c.step).toBe('HOLD_OUT');
    // Saving mid-finale keeps the campaign.
    expect(deserializeGameState(serializeGameState(s)).campaign!.step).toBe('HOLD_OUT');
    const pad = helipadRect(s)!;
    teleport(sim, (pad.x0 + pad.x1) / 2, (pad.y0 + pad.y1) / 2);
    s.clock.totalSeconds = c.heliAt + 30;
    run(sim, 60);
    expect(c.step).toBe('WON');
    expect(s.gameOver).toBe('Evacuated');
  });

  it('fails once the last flight has gone, and the run continues', () => {
    const sim = campaignSim();
    sim.state.clock.totalSeconds = sim.state.campaign!.deadline + 10;
    run(sim, 60);
    expect(sim.state.campaign!.step).toBe('FAILED');
    expect(sim.state.gameOver).toBeNull();
  });

  it('tracks run statistics', () => {
    const sim = campaignSim();
    run(sim, 120, { moveX: 1, moveY: 0 });
    expect(sim.state.stats.distance).toBeGreaterThan(1);
  });
});
