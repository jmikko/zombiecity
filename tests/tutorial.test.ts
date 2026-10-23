import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer } from './helpers/sim_helpers';
import { createTutorial, stepTutorial } from '../src/sim/tutorial';
import { BodyRegionId } from '../src/core/types';
import { inflictWound } from '../src/sim/entities/body_health';

describe('Game Feel & UX: The First Night Tutorial', () => {
  it('progresses through all 5 tutorial steps to completion', () => {
    const sim = quietSim();
    placePlayer(sim, 12, 12);
    const p = sim.state.player;
    const tut = createTutorial();

    expect(tut.step).toBe('SNEAK');
    expect(tut.completed).toBe(false);

    // 1. Sneak step: move in sneak stance for 2 seconds
    p.actor.stance = 'SNEAK';
    p.actor.vel = { x: 0.5, y: 0.5 };
    stepTutorial(tut, sim.state, 1.0);
    expect(tut.step).toBe('SNEAK');
    stepTutorial(tut, sim.state, 1.1);
    expect(tut.step).toBe('LOOT');

    // 2. Loot step: search a container
    const c = { id: 50, x: 12, y: 12, z: 0, name: 'Drawer', items: [], searched: true };
    sim.state.containers.push(c);
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('BANDAGE');

    // 3. Bandage step: wound must be bandaged
    inflictWound(p.body, BodyRegionId.ArmLeft, 'SCRATCH', sim.state.rng);
    const wound = p.body.regions.find((r) => r.id === 'ARM_L')!.wounds[0]!;
    wound.isBandaged = true;
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('BARRICADE');

    // 4. Barricade step: nail a plank
    const b = { id: 1, kind: 'HOUSE' as const, rect: { x0: 10, y0: 10, x1: 18, y1: 18 }, floors: 1 };
    sim.state.buildings.push(b);
    sim.state.world.set('barricadeN', 14, 18, 0, 25);
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('SURVIVE');

    // 5. Survive step: survive 20 seconds
    stepTutorial(tut, sim.state, 10.0);
    expect(tut.step).toBe('SURVIVE');
    stepTutorial(tut, sim.state, 11.0);
    expect(tut.step).toBe('COMPLETED');
    expect(tut.completed).toBe(true);
  });
});
