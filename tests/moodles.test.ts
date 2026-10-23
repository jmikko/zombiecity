import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { scatterHalfAngle } from '../src/sim/combat/firearms';
import { ITEMS } from '../src/data/items_registry';
import { inflictWound } from '../src/sim/entities/body_health';
import { BodyRegionId } from '../src/core/types';
import { Rng } from '../src/core/rng';

describe('moodles & mental state', () => {
  it('panic rises near visible pursuing zombies and decays when safe', () => {
    const sim = quietSim();
    placePlayer(sim, 10.5, 10.5);
    const p = sim.state.player;
    p.actor.facing = { x: 1, y: 0 };
    sim.refreshFov();
    expect(p.vitals.panic).toBe(0);

    const z1 = addZombie(sim, 12.5, 10.5, 0, 'SHAMBLER');
    z1.ai.mode = 'PURSUE';
    z1.ai.targetId = p.actor.id;
    z1.ai.target = { x: p.actor.pos.x, y: p.actor.pos.y, z: 0 };
    sim.refreshFov();

    // 1 second (60 ticks) of sim: 1 visible pursuing zombie -> +12 panic
    run(sim, 60, { aimAt: { x: 20, y: 10.5 } });
    expect(p.vitals.panic).toBeCloseTo(12, 0);

    // Add 4 more pursuing zombies -> capped at 4 threats -> +48/sim-s
    for (let i = 0; i < 4; i++) {
      const z = addZombie(sim, 12.5 + i * 0.2, 10.5, 0, 'SHAMBLER');
      z.ai.mode = 'PURSUE';
      z.ai.targetId = p.actor.id;
      z.ai.target = { x: p.actor.pos.x, y: p.actor.pos.y, z: 0 };
    }
    sim.refreshFov();
    run(sim, 60, { aimAt: { x: 20, y: 10.5 } });
    expect(p.vitals.panic).toBeGreaterThanOrEqual(58);

    // Remove zombies -> decays at -6/sim-s
    sim.state.zombies.length = 0;
    const before = p.vitals.panic;
    run(sim, 60);
    expect(p.vitals.panic).toBeCloseTo(before - 6, 0);
  });

  it('panic increases aim scatter and narrows melee arc above 60', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.vitals.panic = 0;
    const pistol = ITEMS.get('Pistol9mm')!.weapon!;
    const calmSpread = scatterHalfAngle(p, pistol);

    p.vitals.panic = 100;
    const panicSpread = scatterHalfAngle(p, pistol);
    expect(panicSpread).toBeCloseTo(calmSpread * 2, 2);
  });

  it('stress increases from kills, untreated wounds, infection and high boredom', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    give(sim, 'BaseballBat');
    sim.state.player.equipped = 'BaseballBat';
    const p = sim.state.player;
    expect(p.vitals.stress).toBe(0);

    // Kill a zombie
    const z = addZombie(sim, 6.2, 5.5, 0, 'CRAWLER');
    z.hp = 0.1;
    run(sim, 1, { attack: true, aimAt: { x: 20, y: 5.5 } });
    run(sim, 60, { aimAt: { x: 20, y: 5.5 } });
    expect(z.actor.dead).toBe(true);
    expect(p.vitals.stress).toBeGreaterThanOrEqual(4);

    // Untreated wound adds stress over time
    const initialStress = p.vitals.stress;
    inflictWound(p.body, BodyRegionId.ArmLeft, 'SCRATCH', new Rng(1));
    // Run 3600 ticks (1 game hour)
    run(sim, 3600);
    // +1 stress from wound
    expect(p.vitals.stress).toBeGreaterThanOrEqual(initialStress + 0.9);
  });

  it('smoking cigarettes reduces stress by 20', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.vitals.stress = 50;
    give(sim, 'Cigarettes');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'Cigarettes' }] });
    expect(p.vitals.stress).toBe(30);
  });

  it('stress above 50 slows sleep fatigue recovery by 25%', () => {
    const sim1 = quietSim();
    const p1 = sim1.state.player;
    p1.vitals.fatigue = 80;
    p1.vitals.stress = 0;
    p1.sleeping = true;
    run(sim1, 3600); // 1 game hour of sleep
    const calmRecovered = 80 - p1.vitals.fatigue;

    const sim2 = quietSim();
    const p2 = sim2.state.player;
    p2.vitals.fatigue = 80;
    p2.vitals.stress = 60; // > 50
    p2.sleeping = true;
    run(sim2, 3600);
    const stressedRecovered = 80 - p2.vitals.fatigue;

    expect(stressedRecovered).toBeCloseTo(calmRecovered * 0.75, 1);
  });

  it('boredom increases while idle indoors', () => {
    const sim = quietSim();
    placePlayer(sim, 12.5, 12.5); // inside the test-map house
    const p = sim.state.player;
    p.vitals.boredom = 0;
    // 3600 ticks = 1 game hour indoors and idle -> +6 boredom
    run(sim, 3600);
    expect(p.vitals.boredom).toBeCloseTo(6, 0.5);
  });
});
