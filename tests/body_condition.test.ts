import { describe, it, expect } from 'vitest';
import { BodyRegionId } from '../src/core/types';
import { ITEMS } from '../src/data/items_registry';
import { ROOMS } from '../src/data/rooms_registry';
import { XP_THRESHOLDS } from '../src/data/skills_registry';
import { inflictWound, region, disinfect, totalPain, INFECTED_PAIN } from '../src/sim/entities/body_health';
import {
  ensureCondition, foodCalories, conditionMoodles, enduranceCapPenalty, weightSprintMult, carryModOf, trendArrow,
  moodXpMult, KCAL_PER_HUNGER, START_WEIGHT,
} from '../src/sim/entities/body_condition';
import { updateBodyCondition, noteMeal, FITNESS_DECAY_AFTER } from '../src/sim/entities/body_condition_update';
import { carryCapacity } from '../src/sim/entities/wearables';
import { humanMoveSpeed } from '../src/sim/entities/player_controller';
import { grantXp, skillLevel } from '../src/sim/entities/skills_tracker';
import { tryStartSleep, wake } from '../src/sim/entities/rest_and_light';
import { EXERCISE_TIME } from '../src/sim/entities/exercise';
import { spawnTutorialSurvivor } from '../src/sim/spawn_entities';
import { serializeGameState, deserializeGameState, hashState } from '../src/sim/save_load';
import { Simulation } from '../src/sim/sim_loop';
import { quietSim, run, give } from './helpers/sim_helpers';
import type { Simulation as Sim } from '../src/sim/sim_loop';

const H = 3600;

/** Advance only the condition model by `hours` of game time in 60 s steps (idle, not moving). */
function age(sim: Sim, hours: number, moving = false): void {
  const p = sim.state.player;
  for (let t = 0; t < hours * 60; t++) {
    sim.state.clock.totalSeconds += 60;
    updateBodyCondition(sim, p, p.vitals.endurance, 1, 60, moving);
  }
}

describe('body weight & nutrition', () => {
  it('derives calories from hunger when a food has none', () => {
    const beans = ITEMS.get('CannedBeans')!;
    expect(foodCalories(beans)).toBe(35 * KCAL_PER_HUNGER);
    expect(foodCalories(ITEMS.get('WaterBottle')!)).toBe(0);
  });

  it('loses weight without food and gains it when overeating', () => {
    const sim = quietSim();
    const c = ensureCondition(sim.state.player, sim.state.clock.totalSeconds);
    age(sim, 48);
    expect(c.weight).toBeLessThan(START_WEIGHT - 0.8);
    expect(trendArrow(c.trend)).toBe('↓');
    const before = c.weight;
    for (let i = 0; i < 6; i++) noteMeal(sim, sim.state.player, ITEMS.get('HeartyStew')!, null, 1);
    age(sim, 24);
    expect(c.weight).toBeGreaterThan(before + 0.5);
    expect(c.kcalIn).toBeGreaterThan(0);
  });

  it('underweight lowers the endurance cap and carry capacity; emaciated drains health', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const c = ensureCondition(p, 0);
    const carry = carryCapacity(p, 0);
    c.weight = 60;
    expect(enduranceCapPenalty(p)).toBeGreaterThan(0);
    expect(carryModOf(p)).toBeLessThan(0);
    expect(carryCapacity(p, 0)).toBeLessThan(carry);
    expect(conditionMoodles(p)).toContain('Underweight');
    p.vitals.endurance = 100;
    updateBodyCondition(sim, p, 100, 1 / 60, 1, false);
    expect(p.vitals.endurance).toBeLessThanOrEqual(90);
    c.weight = 50;
    const hp = p.body.health;
    updateBodyCondition(sim, p, p.vitals.endurance, 10, 600, false);
    expect(p.body.health).toBeLessThan(hp);
  });

  it('overweight slows sprinting', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const base = humanMoveSpeed(p, 'SPRINT');
    ensureCondition(p, 0).weight = 105;
    expect(weightSprintMult(105)).toBeLessThan(1);
    expect(humanMoveSpeed(p, 'SPRINT')).toBeLessThan(base);
  });
});

describe('fitness & exercise', () => {
  it('the Exercise command trains Fitness and Strength, costs endurance and relieves boredom', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.vitals.boredom = 50;
    const fit = p.skills.xp.Fitness;
    const str = p.skills.xp.Strength;
    run(sim, 1, { commands: [{ type: 'EXERCISE' }] });
    expect(p.action?.kind).toBe('EXERCISE');
    run(sim, Math.ceil(EXERCISE_TIME * 60) + 2);
    expect(p.action).toBeNull();
    expect(p.skills.xp.Fitness).toBeGreaterThan(fit);
    expect(p.skills.xp.Strength).toBeGreaterThan(str);
    expect(p.vitals.endurance).toBeLessThan(90);
    expect(p.vitals.boredom).toBeLessThan(50);
  });

  it('refuses to exercise when winded', () => {
    const sim = quietSim();
    sim.state.player.vitals.endurance = 10;
    run(sim, 1, { commands: [{ type: 'EXERCISE' }] });
    expect(sim.state.player.action).toBeNull();
  });

  it('fitness decays after days of inactivity, never below the occupation level', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.skills.xp.Fitness = XP_THRESHOLDS[3] as number;
    ensureCondition(p, sim.state.clock.totalSeconds);
    age(sim, FITNESS_DECAY_AFTER / H + 24);
    expect(p.skills.xp.Fitness).toBeLessThan(XP_THRESHOLDS[3] as number);
    expect(p.skills.xp.Fitness).toBeGreaterThanOrEqual(0);
  });
});

describe('unhappiness', () => {
  it('rises with boredom and stress, falls with a cooked meal', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.vitals.boredom = 100;
    p.vitals.stress = 100;
    const c = ensureCondition(p, 0);
    age(sim, 6);
    expect(c.unhappiness).toBeGreaterThan(20);
    const u = c.unhappiness;
    noteMeal(sim, p, ITEMS.get('HeartyStew')!, null, 1);
    expect(c.unhappiness).toBeLessThan(u);
  });

  it('canned food in a row makes you unhappier', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const c = ensureCondition(p, 0);
    for (let i = 0; i < 3; i++) noteMeal(sim, p, ITEMS.get('CannedBeans')!, null, 1);
    expect(c.unhappiness).toBeGreaterThan(5);
    expect(c.blandStreak).toBe(3);
  });

  it('a companion dying hits hard; high unhappiness slows XP gain and shows a moodle', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const n = spawnTutorialSurvivor(sim.state);
    expect(n).not.toBeNull();
    n!.companion = true;
    sim.bus.emit('ACTOR_DIED', { actorId: n!.actor.id, cause: 'test' });
    const c = ensureCondition(p, 0);
    expect(c.unhappiness).toBeGreaterThanOrEqual(25);
    c.unhappiness = 90;
    updateBodyCondition(sim, p, p.vitals.endurance, 1 / 60, 1, false);
    expect(conditionMoodles(p)).toContain('Depressed');
    expect(p.skills.moodXpMult).toBeCloseTo(moodXpMult(c.unhappiness));
    const before = p.skills.xp.Carpentry;
    grantXp(p.skills, 'Carpentry', 10);
    expect(p.skills.xp.Carpentry - before).toBeLessThan(10);
  });

  it('comfort items relieve unhappiness with a cooldown', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const c = ensureCondition(p, 0);
    c.unhappiness = 50;
    give(sim, 'PlayingCards');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'PlayingCards' }] });
    const after = c.unhappiness;
    expect(after).toBeLessThan(45);
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'PlayingCards' }] });
    expect(c.unhappiness).toBeGreaterThan(after - 1);
  });
});

describe('medicines & wound infection', () => {
  it('an untreated wound becomes infected; disinfectant prevents it; antibiotics cure it', () => {
    const sim = quietSim();
    const p = sim.state.player;
    ensureCondition(p, 0);
    inflictWound(p.body, BodyRegionId.ArmLeft, 'DEEP_WOUND', sim.state.rng);
    inflictWound(p.body, BodyRegionId.ArmRight, 'DEEP_WOUND', sim.state.rng);
    disinfect(p.body, BodyRegionId.ArmRight);
    age(sim, 9);
    const left = region(p.body, BodyRegionId.ArmLeft).wounds[0]!;
    const right = region(p.body, BodyRegionId.ArmRight).wounds[0]!;
    expect(left.infected).toBe(true);
    expect(right.infected).toBeFalsy();
    expect(conditionMoodles(p)).toContain('Infected Wound');
    expect(totalPain(p.body)).toBeGreaterThan(INFECTED_PAIN);
    give(sim, 'Antibiotics');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'Antibiotics' }] });
    expect(p.condition!.drugs.antibiotics).toBeGreaterThan(11 * H);
    age(sim, 7);
    expect(left.infected).toBe(false);
  });

  it('painkillers dull pain for 4 hours; too many make you sick', () => {
    const sim = quietSim();
    const p = sim.state.player;
    give(sim, 'Painkillers', 4);
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'Painkillers' }] });
    expect(p.body.painkillerTimer).toBeGreaterThan(3.9 * H);
    expect(p.vitals.sickness).toBe(0);
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'Painkillers' }, { type: 'USE', itemId: 'Painkillers' }] });
    expect(p.vitals.sickness).toBeGreaterThan(0);
  });

  it('sleeping pills let you sleep at low fatigue and leave you groggy', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.vitals.fatigue = 2;
    expect(tryStartSleep(sim, p)).toBe(false);
    give(sim, 'SleepingPills');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'SleepingPills' }] });
    expect(tryStartSleep(sim, p)).toBe(true);
    wake(sim, p, 'manual');
    expect(p.condition!.drugs.groggy).toBeGreaterThan(0);
    expect(conditionMoodles(p)).toContain('Groggy');
  });

  it('beta blockers cap panic; vitamins slow fatigue', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.vitals.panic = 90;
    give(sim, 'BetaBlockers');
    give(sim, 'Vitamins');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'BetaBlockers' }, { type: 'USE', itemId: 'Vitamins' }] });
    expect(p.vitals.panic).toBeLessThanOrEqual(20);
    p.vitals.panic = 80;
    run(sim, 1);
    expect(p.vitals.panic).toBeLessThanOrEqual(20);
    const f = p.vitals.fatigue;
    age(sim, 2);
    expect(p.vitals.fatigue).toBeLessThan(f);   // only the vitamin bonus runs in age()
  });

  it('new medicines and comfort items appear in loot tables', () => {
    const loot = new Set(Object.values(ROOMS).flatMap((r) => r.loot.entries.map((e) => e.itemId)));
    for (const id of ['Antibiotics', 'SleepingPills', 'Vitamins', 'BetaBlockers', 'TeddyBear', 'PlayingCards', 'Mp3Player']) {
      expect(loot.has(id), id).toBe(true);
    }
  });
});

describe('condition persistence', () => {
  it('round-trips through save / load and continues hash-equal', () => {
    const sim = quietSim();
    run(sim, 30, { moveX: 1, sprint: true });
    const c = sim.state.player.condition!;
    c.unhappiness = 33;
    c.drugs.vitamins = 5 * H;
    inflictWound(sim.state.player.body, BodyRegionId.LegLeft, 'LACERATION', sim.state.rng);
    const loaded = new Simulation(deserializeGameState(serializeGameState(sim.state)));
    expect(hashState(loaded.state)).toBe(hashState(sim.state));
    run(sim, 120);
    run(loaded, 120);
    expect(hashState(loaded.state)).toBe(hashState(sim.state));
    expect(loaded.state.player.condition!.weight).toBeCloseTo(sim.state.player.condition!.weight);
    expect(skillLevel(loaded.state.player.skills, 'Fitness')).toBe(skillLevel(sim.state.player.skills, 'Fitness'));
  });
});
