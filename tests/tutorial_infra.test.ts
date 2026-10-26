import { describe, it, expect } from 'vitest';
import { createGameState } from '../src/sim/spawn';
import { applyUiCommand } from '../src/sim/entities/ui_commands';
import { furnitureUse, useFurniture } from '../src/sim/entities/utilities';
import { countOf } from '../src/sim/entities/inventory';
import { furnitureDef } from '../src/data/furniture_registry';
import { waterSource } from '../src/sim/entities/food';
import { mainsWater, gridPowered } from '../src/sim/world/environment';
import { EventBus } from '../src/core/event_bus';
import type { SimEvents } from '../src/sim/events';
import type { TutorialStep } from '../src/sim/tutorial_steps';
import { STEP_DEFS, TUTORIAL_STEP_ORDER } from '../src/sim/tutorial_steps';
import { createTutorial, normalizeTutorial, setTutorialStep, stepTutorial } from '../src/sim/tutorial';

const INFRA: TutorialStep[] = ['PLUMBING_SINK', 'GENERATOR_POWER', 'SOLAR_POWER', 'WIRE_GRID'];

function tutorialCtx() {
  const state = createGameState({ seed: 42, map: 'tutorial', spawnZombies: false, spawnNpcs: false, hordes: 0 });
  return { state, bus: new EventBus<SimEvents>() };
}

describe('Tutorial base-infrastructure pages', () => {
  it('splits plumbing and power into four consecutive pages, each with a full guide', () => {
    const start = TUTORIAL_STEP_ORDER.indexOf('PLUMBING_SINK');
    expect(TUTORIAL_STEP_ORDER.slice(start, start + 4)).toEqual(INFRA);
    for (const step of INFRA) {
      const g = STEP_DEFS[step].guide;
      expect(g?.what.length).toBeGreaterThan(0);
      expect(g?.why.length).toBeGreaterThan(0);
      expect(g?.build.length).toBeGreaterThan(0);
      expect(g?.use.length).toBeGreaterThan(0);
    }
  });

  it('plumbs the shelter sink under the pre-filled barrel and fills clean bottles from it', () => {
    const ctx = tutorialCtx();
    const p = ctx.state.player;
    applyUiCommand(ctx, { type: 'TAKE_TUTORIAL_SUPPLIES', category: 'PLUMBING' });
    p.actor.pos = { x: 24.5, y: 13.4, z: 0 };
    p.actor.facing = { x: 0, y: -1 };
    const tut = ctx.state.tutorial!;
    setTutorialStep(tut, 'PLUMBING_SINK');
    applyUiCommand(ctx, { type: 'PLUMB_SINK' });
    expect(ctx.state.plumbedSinks).toEqual(['24,12,0']);
    expect(furnitureDef(ctx.state.world.get('furnitureId', 24, 12, 0))?.key).toBe('SINK_PLUMBED');

    // Plumbing alone is half the page: it stays open so the bottles can be filled
    stepTutorial(tut, ctx.state, 0.1);
    expect(tut.step).toBe('PLUMBING_SINK');
    expect(tut.progress).toBe(0.5);

    const water = countOf(p.inventory.items, 'WaterBottle');
    applyUiCommand(ctx, { type: 'FILL_BOTTLES' });
    expect(countOf(p.inventory.items, 'EmptyBottle')).toBe(0);
    expect(countOf(p.inventory.items, 'WaterBottle')).toBe(water + 2);
    stepTutorial(tut, ctx.state, 0.1);
    expect(tut.step).toBe('GENERATOR_POWER');
  });

  it('fuels and starts the yard generator, completing the generator page', () => {
    const ctx = tutorialCtx();
    const p = ctx.state.player;
    const tut = ctx.state.tutorial!;
    setTutorialStep(tut, 'GENERATOR_POWER');
    applyUiCommand(ctx, { type: 'TAKE_TUTORIAL_SUPPLIES', category: 'PLUMBING' });
    for (let i = 0; i < 3; i++) useFurniture(ctx, p, furnitureUse(ctx.state, p, 20, 13, 0)!);
    expect(ctx.state.env.generators[0]).toMatchObject({ fuel: 100, on: true });
    stepTutorial(tut, ctx.state, 0.1);
    expect(tut.step).toBe('SOLAR_POWER');
  });

  it('separates solar panels from copper wire nodes', () => {
    const ctx = tutorialCtx();
    const tut = ctx.state.tutorial!;
    setTutorialStep(tut, 'SOLAR_POWER');
    ctx.state.wireNodes.push({ x: 18, y: 18, z: 0 });
    stepTutorial(tut, ctx.state, 0.1);
    expect(tut.step).toBe('SOLAR_POWER');
    applyUiCommand(ctx, { type: 'TAKE_TUTORIAL_SUPPLIES', category: 'PLUMBING' });
    ctx.state.player.actor.facing = { x: 1, y: 0 };   // panels go on free floor, not on the supply crate
    applyUiCommand(ctx, { type: 'PLACE_WIRE', isSolar: true });
    stepTutorial(tut, ctx.state, 0.1);
    expect(tut.step).toBe('WIRE_GRID');
  });

  it('moves a save made on the retired combined page onto the plumbing page', () => {
    const tut = createTutorial();
    setTutorialStep(tut, 'CRAFTING_BUILDING');
    (tut as { step: string }).step = 'PLUMBING_POWER';
    tut.totalSteps = 24;
    normalizeTutorial(tut);
    expect(tut.step).toBe('PLUMBING_SINK');
    expect(tut.title).toBe(STEP_DEFS.PLUMBING_SINK.title);
    expect(tut.stepIndex).toBe(TUTORIAL_STEP_ORDER.indexOf('PLUMBING_SINK'));
    expect(tut.totalSteps).toBe(TUTORIAL_STEP_ORDER.length);
  });
});

describe('tutorial utilities', () => {
  it('starts with the city water and power off, so the sink is dry until it is plumbed', () => {
    const state = createGameState({ seed: 42, map: 'tutorial', spawnZombies: false, spawnNpcs: false, hordes: 0 });
    expect(mainsWater(state.env, state.clock.totalSeconds)).toBe(false);
    expect(gridPowered(state.env, state.clock.totalSeconds)).toBe(false);
    const a = state.player.actor;
    a.pos = { x: 24.5, y: 13.5, z: 0 };
    a.facing = { x: 0, y: -1 };
    expect(waterSource(state, state.player)).toBeNull();
    expect(furnitureUse(state, state.player, 24, 12, 0)?.label).toMatch(/kitchen sink \(dry/i);
  });
});
