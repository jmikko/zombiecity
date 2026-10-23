import { describe, it, expect } from 'vitest';
import { quietSim, addZombie } from './helpers/sim_helpers';
import { addItem } from '../src/sim/entities/inventory';
import { startPlaceTrap, finishPlaceTrap, updateTraps, rewindLurePost } from '../src/sim/entities/traps';
import { deserializeGameState, serializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION } from '../src/sim/game_state';
import { region } from '../src/sim/entities/body_health';
import { BodyRegionId, type Wound } from '../src/core/types';

describe('Traps System', () => {
  it('places a trap, consumes item and awards Trapping XP', () => {
    const sim = quietSim();
    const p = sim.state.player;
    addItem(p.inventory.items, 'TrapTripwire', 1);

    p.actor.pos.x = 10;
    p.actor.pos.y = 10;
    p.actor.facing = { x: 1, y: 0 };

    const ok = startPlaceTrap(sim, p, 'TRIPWIRE', 'TrapTripwire');
    expect(ok).toBe(true);
    expect(p.action?.kind).toBe('BUILD');

    finishPlaceTrap(sim, p, { x: 11, y: 10, z: 0 }, 'TrapTripwire');
    expect(sim.state.traps.length).toBe(1);
    expect(sim.state.traps[0]?.kind).toBe('TRIPWIRE');
    expect(sim.state.traps[0]?.armed).toBe(true);
    expect(p.skills.xp.Trapping).toBeGreaterThan(0);
  });

  it('triggers tripwire on zombie and emits alarm sound', () => {
    const sim = quietSim();
    finishPlaceTrap(sim, sim.state.player, { x: 10, y: 10, z: 0 }, 'TrapTripwire');

    addZombie(sim, 10.5, 10.5, 0, 'SHAMBLER');
    let alarmEmitted = false;
    sim.bus.on('SOUND_EMITTED', (s) => {
      if (s.sourceType === 'ALARM') alarmEmitted = true;
    });

    updateTraps(sim, 0.1);
    expect(alarmEmitted).toBe(true);
    expect(sim.state.traps.length).toBe(0); // single-use tripwire removed
  });

  it('damages and slows zombies on spike strips', () => {
    const sim = quietSim();
    finishPlaceTrap(sim, sim.state.player, { x: 10, y: 10, z: 0 }, 'TrapSpikes');

    const z = addZombie(sim, 10.5, 10.5, 0, 'SHAMBLER');
    z.actor.vel = { x: 2.0, y: 0 };
    const initialHp = z.hp;

    updateTraps(sim, 1.0);
    expect(z.hp).toBeLessThan(initialHp);
    expect(z.actor.vel.x).toBeLessThan(1.0);
  });

  it('bear trap immobilizes zombie and fractures player', () => {
    const sim = quietSim();
    finishPlaceTrap(sim, sim.state.player, { x: 10, y: 10, z: 0 }, 'TrapBear');

    const z = addZombie(sim, 10.5, 10.5, 0, 'SHAMBLER');
    updateTraps(sim, 0.1);
    expect(z.actor.proneTimer).toBeGreaterThan(0);
    expect(sim.state.traps.length).toBe(0);

    // Player steps in bear trap
    finishPlaceTrap(sim, sim.state.player, { x: 15, y: 15, z: 0 }, 'TrapBear');
    sim.state.player.actor.pos.x = 15.5;
    sim.state.player.actor.pos.y = 15.5;
    updateTraps(sim, 0.1);

    const wounds = region(sim.state.player.body, BodyRegionId.FootLeft).wounds;
    expect(wounds.some((w: Wound) => w.type === 'FRACTURE')).toBe(true);
  });

  it('lure post rings periodically when rewound', () => {
    const sim = quietSim();
    finishPlaceTrap(sim, sim.state.player, { x: 10, y: 10, z: 0 }, 'TrapLurePost');
    const trap = sim.state.traps[0]!;

    rewindLurePost(sim, trap);
    expect(trap.timer).toBe(12);

    let rings = 0;
    sim.bus.on('SOUND_EMITTED', (s) => {
      if (s.sourceType === 'ALARM') rings++;
    });

    updateTraps(sim, 0.1);
    expect(rings).toBe(1);
  });

  it('migrates v7 save to v8 with traps, scent and memory initialized', () => {
    const sim = quietSim();
    const json = serializeGameState(sim.state);
    const parsed = JSON.parse(json);
    parsed.version = 7;
    delete parsed.scentTrail;
    delete parsed.chunkHeat;
    delete parsed.traps;

    const loaded = deserializeGameState(JSON.stringify(parsed));
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.scentTrail).toEqual([]);
    expect(loaded.chunkHeat).toEqual({});
    expect(loaded.traps).toEqual([]);
  });
});
