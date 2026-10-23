import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer, give } from './helpers/sim_helpers';
import {
  seasonFromDay,
  seasonBaseTemperature,
  isSnowing,
  isWaterFrozen,
} from '../src/sim/world/seasons';
import { createClock } from '../src/core/clock';
import { tileWalkable } from '../src/sim/world/tile_flags';
import { FloorMat } from '../src/data/materials';
import { fillBottles } from '../src/sim/entities/food';
import { updateScent, BASE_SCENT_LIFETIME } from '../src/sim/ai/scent';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION } from '../src/sim/game_state';

const living = () => {
  const sim = quietSim({ livingWorld: true });
  sim.state.env.weather.nextChangeAt = 1e12;
  return sim;
};

describe('Seasons & Winter Mechanics', () => {
  it('determines season from day across a 120-day year', () => {
    expect(seasonFromDay(1)).toBe('AUTUMN');
    expect(seasonFromDay(30)).toBe('AUTUMN');
    expect(seasonFromDay(31)).toBe('WINTER');
    expect(seasonFromDay(60)).toBe('WINTER');
    expect(seasonFromDay(61)).toBe('SPRING');
    expect(seasonFromDay(90)).toBe('SPRING');
    expect(seasonFromDay(91)).toBe('SUMMER');
    expect(seasonFromDay(120)).toBe('SUMMER');
    expect(seasonFromDay(121)).toBe('AUTUMN'); // loops
  });

  it('calculates seasonal base temperature curve', () => {
    // Autumn: 14 °C down to 0 °C
    expect(seasonBaseTemperature(1)).toBe(14);
    expect(seasonBaseTemperature(30)).toBeCloseTo(0, 0);

    // Winter: dips down to ~ -8 °C
    expect(seasonBaseTemperature(45)).toBeLessThanOrEqual(-7);

    // Spring: warms to 18 °C
    expect(seasonBaseTemperature(61)).toBeCloseTo(5, 0);
    expect(seasonBaseTemperature(90)).toBeCloseTo(18, 0);

    // Summer: warms up to ~ 28 °C
    expect(seasonBaseTemperature(105)).toBeGreaterThanOrEqual(25);
  });

  it('detects snow when raining below zero', () => {
    const sim = living();
    sim.state.env.weather.rain = 0.5;
    expect(isSnowing(sim.state.env, -2)).toBe(true);
    expect(isSnowing(sim.state.env, 5)).toBe(false);

    sim.state.env.weather.rain = 0.0;
    expect(isSnowing(sim.state.env, -5)).toBe(false);
  });

  it('freezes waterways in sub-zero winter temperatures', () => {
    const sim = living();
    sim.state.world.set('floorId', 10, 10, 0, FloorMat.WATER);

    // Normal temperature: water blocks movement
    expect(tileWalkable(sim.state.world, 10, 10, 0, false)).toBe(false);

    // Sub-zero: water is frozen and walkable with allowFrozenWater
    expect(isWaterFrozen(-3)).toBe(true);
    expect(tileWalkable(sim.state.world, 10, 10, 0, true)).toBe(true);

    // Cannot draw water from frozen natural lake/river
    placePlayer(sim, 10, 11);
    give(sim, 'EmptyBottle', 2);
    // Set clock to winter cold day
    sim.state.clock = createClock(45, 12, 0);
    const ok = fillBottles(sim, sim.state.player);
    expect(ok).toBe(false);
  });

  it('doubles player scent footprint lifetime in snow', () => {
    const sim = living();
    const p = sim.state.player;
    p.actor.pos.x = 10;
    p.actor.pos.y = 10;
    sim.state.clock = createClock(45, 3, 0); // winter night: cold
    sim.state.env.weather.rain = 0.4; // snow

    updateScent(sim, 0.1);
    const node = sim.state.scentTrail[0];
    expect(node?.maxAge).toBe(BASE_SCENT_LIFETIME * 2);
  });

  it('migrates v8 save to v9 with crops initialized', () => {
    const sim = quietSim();
    const json = serializeGameState(sim.state);
    const parsed = JSON.parse(json);
    parsed.version = 8;
    delete parsed.crops;

    const loaded = deserializeGameState(JSON.stringify(parsed));
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.crops).toEqual([]);
  });
});
