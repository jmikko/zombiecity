import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION } from '../src/sim/game_state';
import { countOf } from '../src/sim/entities/inventory';
import { cookDish, canCookRecipe, COOKING_RECIPES } from '../src/sim/entities/cooking';
import { corpseStage, updateCorpseMiasma, buryCorpse, burnCorpse, STAGE_ROTTING_AGE } from '../src/sim/entities/sanitation';
import { eatItem } from '../src/sim/entities/food';

describe('Phase 23: Cooking, Nutrition & Corpse Ecology', () => {
  it('cooking hearty recipes requires cooking pot, ingredients, and an active heat source', () => {
    const sim = quietSim();
    const p = sim.state.player;
    placePlayer(sim, 10, 10, 0);

    const recipe = COOKING_RECIPES.find((r) => r.id === 'HEARTY_STEW')!;

    // Missing ingredients and heat
    expect(canCookRecipe(p, recipe).ok).toBe(false);
    expect(cookDish(sim, p, 'HEARTY_STEW')).toBe(false);

    // Provide pot, ingredients, and campfire
    give(sim, 'CookingPot', 1);
    give(sim, 'Potato', 1);
    give(sim, 'Carrot', 1);
    give(sim, 'WaterBottle', 1);
    sim.state.env.campfires.push({ x: 10, y: 11, z: 0, remaining: 1000 });

    expect(canCookRecipe(p, recipe).ok).toBe(true);
    expect(cookDish(sim, p, 'HEARTY_STEW')).toBe(true);

    expect(countOf(p.inventory.items, 'HeartyStew')).toBe(1);
    expect(countOf(p.inventory.items, 'EmptyBottle')).toBe(1);
    expect(countOf(p.inventory.items, 'CookingPot')).toBe(1); // retained tool
  });

  it('eating HeartyStew provides massive hunger recovery and wipes away stress and boredom', () => {
    const sim = quietSim();
    const p = sim.state.player;
    give(sim, 'HeartyStew', 1);

    p.vitals.hunger = 80;
    p.vitals.stress = 50;
    p.vitals.boredom = 60;

    eatItem(sim, p, 'HeartyStew');

    expect(p.vitals.hunger).toBeLessThan(10);
    expect(p.vitals.stress).toBe(10); // -40
    expect(p.vitals.boredom).toBe(20); // -40
  });

  it('corpses progress through decomposition stages based on age', () => {
    expect(corpseStage(0)).toBe('FRESH');
    expect(corpseStage(3000)).toBe('BLOATED');
    expect(corpseStage(8000)).toBe('ROTTING');
    expect(corpseStage(15000)).toBe('SKELETON');
  });

  it('rotting corpses create sickness miasma which is cured by burying with a Shovel', () => {
    const sim = quietSim();
    const p = sim.state.player;
    placePlayer(sim, 10, 10, 0);

    // Add 2 rotting corpses nearby
    const z1 = addZombie(sim, 10.5, 10.5, 0, 'SHAMBLER', false);
    z1.actor.dead = true;
    z1.corpseAge = STAGE_ROTTING_AGE + 100;

    const z2 = addZombie(sim, 11, 10, 0, 'SHAMBLER', false);
    z2.actor.dead = true;
    z2.corpseAge = STAGE_ROTTING_AGE + 100;

    p.vitals.sickness = 0;
    // 2 hours pass near rotting corpses
    updateCorpseMiasma(sim, 7200);

    expect(p.vitals.sickness).toBeGreaterThan(0);

    // Burying requires a Shovel or Trowel
    expect(buryCorpse(sim, p, z1.actor.id)).toBe(false);

    give(sim, 'Shovel', 1);
    expect(buryCorpse(sim, p, z1.actor.id)).toBe(true);
    expect(sim.state.zombies.find((z) => z.actor.id === z1.actor.id)).toBeUndefined();
  });

  it('corpses can be incinerated to ash with fire or lighter', () => {
    const sim = quietSim();
    const p = sim.state.player;
    placePlayer(sim, 10, 10, 0);

    const z = addZombie(sim, 10.5, 10.5, 0, 'SHAMBLER', false);
    z.actor.dead = true;

    give(sim, 'Lighter', 1);
    expect(burnCorpse(sim, p, z.actor.id)).toBe(true);
    expect(sim.state.zombies.find((zb) => zb.actor.id === z.actor.id)).toBeUndefined();
  });

  it('migrates v16 save cleanly to v17', () => {
    const sim = quietSim();
    const json = serializeGameState(sim.state);
    const parsed = JSON.parse(json);
    parsed.version = 16;

    const loaded = deserializeGameState(JSON.stringify(parsed));
    expect(loaded.version).toBe(SAVE_VERSION);
  });
});
