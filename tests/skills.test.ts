import { describe, it, expect } from 'vitest';
import { createSkills, grantXp, skillLevel, xpProgress } from '../src/sim/entities/skills_tracker';
import { XP_THRESHOLDS, levelFromXp } from '../src/data/skills_registry';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { meleeDamage, swingDuration } from '../src/sim/combat/combat_resolver';
import { scatterHalfAngle } from '../src/sim/combat/firearms';
import { maxCarryWeight } from '../src/sim/entities/inventory';
import { footstepRadius } from '../src/sim/entities/player_controller';
import { weaponOf } from '../src/data/items_registry';
import { BodyRegionId } from '../src/core/types';
import { inflictWound } from '../src/sim/entities/body_health';
import { Rng } from '../src/core/rng';

describe('skill ledger', () => {
  it('levels 0..10 from cumulative thresholds', () => {
    expect(XP_THRESHOLDS.length).toBe(11);
    expect(levelFromXp(0)).toBe(0);
    expect(levelFromXp(59)).toBe(0);
    expect(levelFromXp(60)).toBe(1);
    expect(levelFromXp(1e9)).toBe(10);
  });

  it('occupations grant starting levels and XP boosts; traits multiply XP', () => {
    const cop = createSkills('police');
    expect(skillLevel(cop, 'Firearms')).toBe(3);
    const a = createSkills('carpenter');
    const b = createSkills('carpenter', ['fast_learner']);
    grantXp(a, 'Carpentry', 10);
    grantXp(b, 'Carpentry', 10);
    expect(b.xp.Carpentry - XP_THRESHOLDS[3]!).toBeCloseTo((a.xp.Carpentry - XP_THRESHOLDS[3]!) * 1.3);
  });

  it('reports level-ups and progress', () => {
    const s = createSkills('construction');
    expect(grantXp(s, 'Fitness', 100)).toBe(1);
    const p = xpProgress(s, 'Fitness');
    expect(p.level).toBe(1);
    expect(p.into).toBeGreaterThan(0);
  });
});

describe('learn by doing', () => {
  it('melee hits train Blunt and Strength', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    give(sim, 'BaseballBat');
    sim.state.player.equipped = 'BaseballBat';
    const z = addZombie(sim, 6.4, 5.5, 0, 'BRUTE');
    run(sim, 1, { attack: true, aimAt: { x: 20, y: 5.5 } });
    run(sim, 60, { aimAt: { x: 20, y: 5.5 } });
    expect(z.hp).toBeLessThan(z.maxHp);
    expect(sim.state.player.skills.xp.Blunt).toBeGreaterThan(0);
    expect(sim.state.player.skills.xp.Strength).toBeGreaterThan(0);
  });

  it('sprinting above 50% endurance trains Fitness; bandaging trains First Aid', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 4.5);
    run(sim, 120, { moveX: 1, sprint: true });
    expect(sim.state.player.skills.xp.Fitness).toBeGreaterThan(0);
    inflictWound(sim.state.player.body, BodyRegionId.ArmLeft, 'LACERATION', new Rng(1));
    give(sim, 'Bandage');
    run(sim, 1, { commands: [{ type: 'MEDICAL', action: 'BANDAGE', region: BodyRegionId.ArmLeft }] });
    run(sim, 200);
    expect(sim.state.player.skills.xp.FirstAid).toBeGreaterThan(0);
  });

  it('sneaking within 12 tiles of an unaware zombie trains Sneaking', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 4.5);
    const z = addZombie(sim, 6.5, 12.5);
    z.actor.facing = { x: 0, y: 1 };
    run(sim, 120, { moveX: 1, sneak: true });
    expect(sim.state.player.skills.xp.Sneaking).toBeGreaterThan(0);
  });

  it('higher levels improve mechanical stats', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const bat = weaponOf('BaseballBat');
    const pistol = weaponOf('Pistol9mm');
    const before = {
      swing: swingDuration(p, bat), scatter: scatterHalfAngle(p, pistol),
      carry: maxCarryWeight(p.inventory, skillLevel(p.skills, 'Strength')), sneak: footstepRadius('SNEAK', p.skills),
    };
    for (const id of ['Blunt', 'Firearms', 'Strength', 'Sneaking'] as const) p.skills.xp[id] = XP_THRESHOLDS[5]!;
    expect(swingDuration(p, bat)).toBeLessThan(before.swing);
    expect(scatterHalfAngle(p, pistol)).toBeLessThan(before.scatter);
    expect(maxCarryWeight(p.inventory, skillLevel(p.skills, 'Strength'))).toBeGreaterThan(before.carry);
    expect(footstepRadius('SNEAK', p.skills)).toBeLessThan(before.sneak);
    sim.state.rng.state = 7;
    const dHigh = meleeDamage(sim, p, bat);
    p.skills.xp.Blunt = 0;
    p.skills.xp.Strength = 0;
    sim.state.rng.state = 7;
    expect(dHigh).toBeGreaterThan(meleeDamage(sim, p, bat));
  });
});
