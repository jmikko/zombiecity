import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { countOf } from '../src/sim/entities/inventory';
import { grantXp, xpMultiplier } from '../src/sim/entities/skills_tracker';
import { skillBookId } from '../src/data/books_registry';

describe('reading & literature', () => {
  it('reading a magazine removes boredom and consumes the magazine', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.vitals.boredom = 60;
    give(sim, 'ComicBook');
    expect(countOf(p.inventory.items, 'ComicBook')).toBe(1);

    run(sim, 1, { commands: [{ type: 'READ', itemId: 'ComicBook' }] });
    expect(p.action?.kind).toBe('READ');

    // 30 game minutes = 30 sim seconds = 30 * 60 = 1800 ticks
    run(sim, 1800);
    expect(p.action).toBeNull();
    expect(p.vitals.boredom).toBe(20);
    expect(countOf(p.inventory.items, 'ComicBook')).toBe(0);
  });

  it('reading a skill book triples XP only in its level range and is not consumed', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const vol1 = skillBookId('Carpentry', 1); // levels 0-3
    give(sim, vol1);

    const baseMult = xpMultiplier(p.skills, 'Carpentry');

    run(sim, 1, { commands: [{ type: 'READ', itemId: vol1 }] });
    // 120 game minutes = 120 sim seconds = 7200 ticks
    run(sim, 7200);

    expect(p.skills.readBooks).toContain(vol1);
    expect(countOf(p.inventory.items, vol1)).toBe(1); // not consumed

    // At level 0, multiplier is tripled
    expect(xpMultiplier(p.skills, 'Carpentry')).toBe(baseMult * 3);

    // Grant XP up to level 4
    grantXp(p.skills, 'Carpentry', 600); // Level 4 requires 560 XP
    expect(p.skills.xp.Carpentry).toBeGreaterThanOrEqual(560);
    // At level 4, vol 1 (0-3) no longer multiplies XP
    expect(xpMultiplier(p.skills, 'Carpentry')).toBe(baseMult);
  });

  it('reading is prevented or interrupted if a zombie is in line of sight', () => {
    const sim = quietSim();
    placePlayer(sim, 10.5, 10.5);
    const p = sim.state.player;
    p.actor.facing = { x: 1, y: 0 };
    sim.refreshFov();
    give(sim, 'ComicBook');

    const z = addZombie(sim, 12.5, 10.5, 0, 'SHAMBLER');
    sim.refreshFov();

    // Prevented from starting
    run(sim, 1, { commands: [{ type: 'READ', itemId: 'ComicBook' }] });
    expect(p.action).toBeNull();

    // Move zombie far away and start reading
    z.actor.pos.x = 80;
    sim.refreshFov();
    run(sim, 1, { commands: [{ type: 'READ', itemId: 'ComicBook' }] });
    expect(p.action?.kind).toBe('READ');

    // Zombie walks back into view -> interrupts
    z.actor.pos.x = 12.5;
    sim.refreshFov();
    run(sim, 5);
    expect(p.action).toBeNull();
  });
});
