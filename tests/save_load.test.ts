import { describe, it, expect } from 'vitest';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { serializeGameState, deserializeGameState, hashState } from '../src/sim/save_load';
import { emptyIntent, type PlayerIntent } from '../src/sim/intent';
import { addPlank } from '../src/sim/world/construction';
import { inflictWound } from '../src/sim/entities/body_health';
import { BodyRegionId } from '../src/core/types';
import { barricadeHp, setEdgeStructure } from '../src/sim/world/tile_flags';

/** Deterministic scripted input: wander, sprint, swing, shove, aim. */
function script(t: number): PlayerIntent {
  const i = emptyIntent();
  const phase = Math.floor(t / 90) % 4;
  i.moveX = phase === 0 ? 1 : phase === 2 ? -1 : 0;
  i.moveY = phase === 1 ? 1 : phase === 3 ? -1 : 0;
  i.sprint = t % 300 < 60;
  i.attack = t % 45 === 0;
  i.shove = t % 70 === 0;
  i.aimAt = { x: 40 + Math.sin(t / 30) * 10, y: 40 + Math.cos(t / 30) * 10 };
  return i;
}

function runTicks(sim: Simulation, from: number, to: number): void {
  for (let t = from; t < to; t++) sim.step(script(t));
}

describe('save / load', () => {
  it('round-trips the complete state losslessly', () => {
    const s = createGameState({ seed: 77, map: 'neighborhood' });
    addPlank(s.world, { x: 1, y: 1, z: 0, edge: 'N' }, []);  // no-op without supplies
    inflictWound(s.player.body, BodyRegionId.ArmLeft, 'BITE', s.rng, { infectious: true });
    const json = serializeGameState(s);
    const back = deserializeGameState(json);
    expect(serializeGameState(back)).toBe(json);
    expect(back.player.body.regions.find((r) => r.id === 'ARM_L')!.wounds[0]!.type).toBe('BITE');
    expect(back.world.stairs.length).toBe(s.world.stairs.length);
    expect(back.rng.state).toBe(s.rng.state);
  });

  it('a loaded game continues exactly like the uninterrupted one', () => {
    const a = new Simulation(createGameState({ seed: 5, map: 'neighborhood' }));
    runTicks(a, 0, 400);
    const items = [{ itemId: 'Hammer', count: 1 }, { itemId: 'Nails', count: 4 }, { itemId: 'WoodenPlank', count: 2 }];
    const b0 = a.state.buildings[0]!;
    const edge = { x: b0.rect.x0 + 1, y: b0.rect.y0, z: 0, edge: 'N' as const };
    setEdgeStructure(a.state.world, edge, 'WINDOW');
    addPlank(a.state.world, edge, items);
    const saved = serializeGameState(a.state);
    runTicks(a, 400, 1000);
    const b = new Simulation(deserializeGameState(saved));
    runTicks(b, 400, 1000);
    expect(hashState(b.state)).toBe(hashState(a.state));
    expect(barricadeHp(b.state.world, edge.x, edge.y, 0, 'N')).toBe(25);
    expect(b.state.zombies.length).toBe(a.state.zombies.length);
  });

  it('the same seed and inputs always produce the same world', () => {
    const a = new Simulation(createGameState({ seed: 11, map: 'neighborhood' }));
    const b = new Simulation(createGameState({ seed: 11, map: 'neighborhood' }));
    runTicks(a, 0, 600);
    runTicks(b, 0, 600);
    expect(hashState(a.state)).toBe(hashState(b.state));
  });
});
