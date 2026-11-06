import { describe, it, expect } from 'vitest';
import { createGameState } from '../src/sim/spawn';
import { TileFlags } from '../src/core/types';
import { dist } from '../src/core/vec';
import { spawnAnimal } from '../src/sim/entities/animals';
import { updateWildlife, WILDLIFE_INTERVAL, WILDLIFE_CAP, WILDLIFE_NEAR, DESPAWN_RANGE } from '../src/sim/entities/wildlife';
import type { GameState } from '../src/sim/game_state';

/** Runs the wildlife upkeep `rounds` times (it acts once every WILDLIFE_INTERVAL ticks). */
function rounds(state: GameState, n: number): void {
  for (let i = 0; i < n; i++) {
    state.tick = (Math.floor(state.tick / WILDLIFE_INTERVAL) + 1) * WILDLIFE_INTERVAL + WILDLIFE_INTERVAL / 2;
    updateWildlife(state);
  }
}

const wild = (s: GameState) => s.animals.filter((a) => !a.owned && !a.dead && a.type !== 'FERAL_DOG');

describe('wildlife on the big maps', () => {
  it('deer, rabbits and crows turn up outdoors near you, out of sight range, up to a cap', () => {
    const state = createGameState({ seed: 5, map: 'county' });
    expect(state.animals.length).toBe(0);
    rounds(state, 40);
    const p = state.player.actor.pos;
    const near = wild(state).filter((a) => dist(a.actor.pos.x, a.actor.pos.y, p.x, p.y) < WILDLIFE_NEAR);
    expect(near.length).toBeGreaterThan(0);
    expect(near.length).toBeLessThanOrEqual(WILDLIFE_CAP.county);
    for (const a of wild(state)) {
      const x = Math.floor(a.actor.pos.x);
      const y = Math.floor(a.actor.pos.y);
      expect(a.actor.pos.z).toBe(0);
      expect(state.world.has(x, y, 0, TileFlags.INTERIOR_TILE)).toBe(false);
      expect(state.world.has(x, y, 0, TileFlags.SOLID_FLOOR)).toBe(true);
      expect(dist(a.actor.pos.x, a.actor.pos.y, p.x, p.y)).toBeGreaterThan(20);
    }
  });

  it('is deterministic from the seed', () => {
    const a = createGameState({ seed: 9, map: 'county' });
    const b = createGameState({ seed: 9, map: 'county' });
    rounds(a, 20);
    rounds(b, 20);
    expect(a.animals.map((x) => [x.type, x.actor.pos.x, x.actor.pos.y])).toEqual(b.animals.map((x) => [x.type, x.actor.pos.x, x.actor.pos.y]));
  });

  it('never spawns on the fixed test map', () => {
    const state = createGameState({ seed: 5, map: 'test' });
    rounds(state, 40);
    expect(state.animals.length).toBe(0);
  });

  it('drops animals left far behind and crows that flew off, but keeps your dog and half-tamed strays', () => {
    const state = createGameState({ seed: 5, map: 'county' });
    const p = state.player.actor.pos;
    const far = { x: p.x + DESPAWN_RANGE + 10, y: p.y, z: 0 };
    const deer = spawnAnimal(state, 'DEER', far);
    const carcass = spawnAnimal(state, 'RABBIT', far);
    carcass.dead = true;
    carcass.health = 0;
    const dog = spawnAnimal(state, 'FERAL_DOG', far);
    dog.owned = true;
    const stray = spawnAnimal(state, 'FERAL_DOG', far);
    stray.tame = 1;
    const crow = spawnAnimal(state, 'CROW', { ...p });
    crow.dead = true;   // flew away (health untouched)
    const shot = spawnAnimal(state, 'CROW', { x: p.x + 2, y: p.y, z: 0 });
    shot.dead = true;
    shot.health = 0;
    rounds(state, 1);
    const ids = new Set(state.animals.map((a) => a.id));
    expect(ids.has(deer.id)).toBe(false);
    expect(ids.has(carcass.id)).toBe(false);
    expect(ids.has(crow.id)).toBe(false);
    expect(ids.has(dog.id)).toBe(true);
    expect(ids.has(stray.id)).toBe(true);
    expect(ids.has(shot.id)).toBe(true);
  });
});
