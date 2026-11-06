import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/sim/sim_loop';
import { createGameState } from '../src/sim/spawn';
import { emptyIntent } from '../src/sim/intent';
import { setTutorialStep } from '../src/sim/tutorial';
import { STEP_DEFS, TUTORIAL_STEP_ORDER } from '../src/sim/tutorial_steps';
import { DOG_OWNED_PROGRESS } from '../src/sim/tutorial_dog';
import { interactDog, playerDog, FEED_GAP } from '../src/sim/entities/dog_companion';
import { countOf } from '../src/sim/entities/inventory';
import { findInteractable } from '../src/sim/entities/interactions';
import { dist } from '../src/core/vec';
import { run } from './helpers/sim_helpers';

function dogPage(): Simulation {
  const sim = new Simulation(createGameState({ seed: 42, map: 'tutorial', mode: 'SANDBOX' }));
  setTutorialStep(sim.state.tutorial!, 'DOG_COMPANION');
  return sim;
}

const call = (sim: Simulation): void => sim.step({ ...emptyIntent(), commands: [{ type: 'SPAWN_TUTORIAL_DOG' }] });
const strays = (sim: Simulation) => sim.state.animals.filter((a) => a.type === 'FERAL_DOG' && !a.dead);

describe('tutorial: taming and keeping a dog', () => {
  it('has a full guide page between the survivors and map pages', () => {
    const i = TUTORIAL_STEP_ORDER.indexOf('DOG_COMPANION');
    expect(TUTORIAL_STEP_ORDER[i - 1]).toBe('SURVIVORS');
    expect(TUTORIAL_STEP_ORDER[i + 1]).toBe('MAP_RADIO');
    const g = STEP_DEFS.DOG_COMPANION.guide!;
    expect(STEP_DEFS.DOG_COMPANION.category).toBe('Dog');
    for (const part of [g.why, g.build, g.use]) expect(part.length).toBeGreaterThan(0);
  });

  it('calls one calm stray near the player and hands out dog food', () => {
    const sim = dogPage();
    call(sim);
    call(sim);
    expect(strays(sim).length).toBe(1);
    expect(countOf(sim.state.player.inventory.items, 'DogFood')).toBeGreaterThanOrEqual(4);
    const dog = strays(sim)[0]!;
    const p = sim.state.player.actor;
    expect(dist(dog.actor.pos.x, dog.actor.pos.y, p.pos.x, p.pos.y)).toBeLessThan(5);
    run(sim, 120);
    expect(dog.state).not.toBe('ATTACK');
    expect(sim.state.player.body.regions.every((r) => r.wounds.length === 0)).toBe(true);
  });

  it('F picks the stray you face, even with the supply chest right beside you', () => {
    const sim = dogPage();
    const chest = sim.state.containers.find((c) => c.name === 'Supply Chest')!;
    call(sim);
    const dog = strays(sim)[0]!;
    const p = sim.state.player.actor;
    p.pos = { x: chest.x + 0.5, y: chest.y + 1.3, z: chest.z };       // just south of the chest
    dog.actor.pos = { x: p.pos.x + 1.2, y: p.pos.y, z: chest.z };     // a step east
    p.facing = { x: 1, y: 0 };
    expect(findInteractable(sim.state, sim.state.player)?.kind).toBe('DOG');
    p.facing = { x: 0, y: -1 };
    expect(findInteractable(sim.state, sim.state.player)?.kind).toBe('CONTAINER');
  });

  it('completes after taming the dog and telling it to stay', () => {
    const sim = dogPage();
    const tut = sim.state.tutorial!;
    call(sim);
    const dog = strays(sim)[0]!;
    const p = sim.state.player;
    for (let meal = 0; meal < 2; meal++) {
      dog.actor.pos = { x: p.actor.pos.x + 1, y: p.actor.pos.y, z: 0 };
      interactDog(sim, p, dog.id);
      run(sim, FEED_GAP * 60 + 5);
    }
    expect(playerDog(sim.state)).toBe(dog);
    expect(tut.step).toBe('DOG_COMPANION');
    expect(tut.progress).toBeCloseTo(DOG_OWNED_PROGRESS);
    dog.actor.pos = { x: p.actor.pos.x + 1, y: p.actor.pos.y, z: 0 };
    interactDog(sim, p, dog.id);
    expect(dog.stay).toBe(true);
    run(sim, 1);
    expect(tut.step).toBe('MAP_RADIO');
  });

  it('petting your dog also completes the page', () => {
    const sim = dogPage();
    const tut = sim.state.tutorial!;
    call(sim);
    const dog = strays(sim)[0]!;
    dog.owned = true;
    dog.fedAt = sim.state.clock.totalSeconds;
    const p = sim.state.player;
    run(sim, 1);
    expect(tut.step).toBe('DOG_COMPANION');
    dog.actor.pos = { x: p.actor.pos.x + 1, y: p.actor.pos.y, z: 0 };
    p.actor.stance = 'SNEAK';
    interactDog(sim, p, dog.id);
    run(sim, 1);
    expect(tut.step).toBe('MAP_RADIO');
  });
});

describe('tutorial helpers never call anyone in behind a wall', () => {
  it('the stray and the survivor appear on your side of the wall you face', async () => {
    const { spawnTutorialDog } = await import('../src/sim/tutorial_dog');
    const { spawnTutorialSurvivor } = await import('../src/sim/spawn_entities');
    const { lineWalkable } = await import('../src/sim/world/raycast');
    const { tileWalkable } = await import('../src/sim/world/tile_flags');
    const state = createGameState({ seed: 1, map: 'test', mode: 'SANDBOX' });
    const p = state.player.actor;
    // Just inside the house's west wall, facing it: the yard beyond is walkable but not reachable.
    p.pos = { x: 10.4, y: 13.5, z: 0 };
    p.level = 0;
    p.facing = { x: -1, y: 0 };
    expect(tileWalkable(state.world, 9, 13, 0)).toBe(true);
    expect(lineWalkable(state.world, p.pos.x, p.pos.y, 9.1, 13.5, 0)).toBe(false);
    spawnTutorialDog(state);
    const dog = state.animals.find((a) => a.type === 'FERAL_DOG' && !a.dead)!;
    expect(lineWalkable(state.world, p.pos.x, p.pos.y, dog.actor.pos.x, dog.actor.pos.y, 0)).toBe(true);
    const npc = spawnTutorialSurvivor(state)!;
    expect(lineWalkable(state.world, p.pos.x, p.pos.y, npc.actor.pos.x, npc.actor.pos.y, 0)).toBe(true);
  });
});
