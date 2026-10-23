import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { createEnv, gridPowered, mainsWater, isPowered, outdoorTemperature, weatherSightMult } from '../src/sim/world/environment';
import { Rng } from '../src/core/rng';
import { placeFurniture } from '../src/sim/world/world_builder';
import { furnitureByKey } from '../src/data/furniture_registry';
import { countOf } from '../src/sim/entities/inventory';
import { freshness } from '../src/sim/entities/food';
import { settleCold } from '../src/sim/entities/utilities';
import { zombieSightRange, effectiveHearing } from '../src/sim/ai/perception';
import { feltTemperature } from '../src/sim/entities/body_temperature';
import { createClock } from '../src/core/clock';
import type { Simulation } from '../src/sim/sim_loop';

const living = (): Simulation => {
  const sim = quietSim({ livingWorld: true });
  sim.state.env.weather.nextChangeAt = 1e12;   // keep the sky under test control
  return sim;
};
const OUTSIDE = { x: 14.5, y: 20.5 };          // front yard of the test house

function face(sim: Simulation, x: number, y: number): void {
  const a = sim.state.player.actor;
  const len = Math.hypot(x - a.pos.x, y - a.pos.y);
  a.facing = { x: (x - a.pos.x) / len, y: (y - a.pos.y) / len };
}

describe('utilities', () => {
  it('fail on a seeded day with the living world on, never without it', () => {
    for (let s = 1; s < 30; s++) {
      const env = createEnv(new Rng(s), true);
      expect(env.powerOffAt).toBeGreaterThanOrEqual(2 * 86400);
      expect(env.powerOffAt).toBeLessThan(6 * 86400);
      expect(env.waterOffAt).toBeGreaterThanOrEqual(3 * 86400);
      expect(env.waterOffAt).toBeLessThan(8 * 86400);
    }
    const off = createEnv(new Rng(1), false);
    expect(gridPowered(off, 1e9)).toBe(true);
    expect(mainsWater(off, 1e9)).toBe(true);
    expect(outdoorTemperature(off, createClock(40, 3, 0))).toBe(18);
  });

  it('a fuelled generator powers its surroundings, burns fuel and makes noise', () => {
    const sim = living();
    const s = sim.state;
    s.env.powerOffAt = 0;
    placePlayer(sim, OUTSIDE.x, OUTSIDE.y);
    face(sim, OUTSIDE.x + 1, OUTSIDE.y);
    give(sim, 'Generator');
    give(sim, 'Gasoline', 2);
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'Generator' }] });
    const g = s.env.generators[0]!;
    expect(g).toBeDefined();
    expect(isPowered(s, g.x, g.y)).toBe(false);
    run(sim, 1, { interact: true });
    expect(g.fuel).toBe(50);
    run(sim, 1, { interact: true });
    run(sim, 1, { interact: true });
    expect(g.on).toBe(true);
    expect(isPowered(s, g.x + 5, g.y)).toBe(true);
    expect(isPowered(s, g.x + 30, g.y)).toBe(false);
    const sounds: string[] = [];
    sim.bus.on('SOUND_EMITTED', (e) => sounds.push(e.sourceType));
    run(sim, 60 * 10);
    expect(sounds).toContain('GENERATOR');
    expect(g.fuel).toBeLessThan(100);
  });

  it('powered fridges keep food fresh much longer', () => {
    const sim = living();
    const s = sim.state;
    s.env.powerOffAt = -1;
    const fridge = { id: 999, x: 17, y: 10, z: 0, name: 'Fridge', items: [{ itemId: 'Milk', count: 1, bornAt: 0 }], searched: true };
    const shelf = { id: 998, x: 17, y: 13, z: 0, name: 'Oven', items: [{ itemId: 'Milk', count: 1, bornAt: 0 }], searched: true };
    s.clock.totalSeconds = 20 * 3600;
    settleCold(s, fridge);
    settleCold(s, shelf);
    expect(freshness(fridge.items[0]!, s.clock.totalSeconds)).toBe('FRESH');
    expect(freshness(shelf.items[0]!, s.clock.totalSeconds)).toBe('STALE');
  });

  it('after the water shuts off a toilet tank holds two bottles; open water is tainted until boiled', () => {
    const sim = living();
    const s = sim.state;
    s.env.waterOffAt = 0;
    placeFurniture(s.world, 15, 21, 0, furnitureByKey('TOILET').id);
    placePlayer(sim, 14.5, 21.5);
    give(sim, 'EmptyBottle', 5);
    const water0 = countOf(s.player.inventory.items, 'WaterBottle');
    run(sim, 1, { commands: [{ type: 'FILL_BOTTLES' }] });
    expect(countOf(s.player.inventory.items, 'WaterBottle')).toBe(water0 + 2);
    run(sim, 1, { commands: [{ type: 'FILL_BOTTLES' }] });
    expect(countOf(s.player.inventory.items, 'WaterBottle')).toBe(water0 + 2);
    expect(countOf(s.player.inventory.items, 'EmptyBottle')).toBe(3);
  });

  it('campfires need a lighter and planks, cook and boil, and burn out', () => {
    const sim = living();
    const s = sim.state;
    placePlayer(sim, OUTSIDE.x, OUTSIDE.y);
    face(sim, OUTSIDE.x + 1, OUTSIDE.y);
    give(sim, 'WoodenPlank', 2);
    run(sim, 1, { commands: [{ type: 'CRAFT', recipe: 'CAMPFIRE' }] });
    expect(s.env.campfires).toHaveLength(0);
    give(sim, 'Lighter');
    give(sim, 'TaintedWater');
    run(sim, 1, { commands: [{ type: 'CRAFT', recipe: 'CAMPFIRE' }] });
    expect(s.env.campfires).toHaveLength(1);
    run(sim, 1, { commands: [{ type: 'COOK', itemId: 'TaintedWater' }] });
    run(sim, 60 * 6);
    expect(countOf(s.player.inventory.items, 'WaterBottle')).toBeGreaterThan(0);
    s.env.campfires[0]!.remaining = 30;
    run(sim, 120);
    expect(s.env.campfires).toHaveLength(0);
  });
});

describe('weather and temperature', () => {
  it('rain soaks you outdoors unless you wear a raincoat, and masks sound and sight', () => {
    const sim = living();
    const s = sim.state;
    placePlayer(sim, OUTSIDE.x, OUTSIDE.y);
    const z = addZombie(sim, OUTSIDE.x + 5, OUTSIDE.y);
    const snd = { origin: { x: OUTSIDE.x, y: OUTSIDE.y, z: 0 }, radius: 12, intensity: 0.5, sourceType: 'SPRINT_STEP' as const, sourceId: s.player.actor.id };
    const dryHear = effectiveHearing(s, z, snd);
    const drySight = zombieSightRange(s, z, s.player);
    s.env.weather.rain = s.env.weather.rainTarget = 1;
    expect(effectiveHearing(s, z, snd)).toBeLessThan(dryHear * 0.7);
    expect(zombieSightRange(s, z, s.player)).toBeLessThan(drySight);
    expect(weatherSightMult(s.env)).toBeCloseTo(0.7);
    run(sim, 60 * 30);
    expect(s.player.vitals.wetness).toBeGreaterThan(60);
    const dry = living();
    placePlayer(dry, OUTSIDE.x, OUTSIDE.y);
    dry.state.env.weather.rain = dry.state.env.weather.rainTarget = 1;
    give(dry, 'Raincoat');
    run(dry, 1, { commands: [{ type: 'WEAR', itemId: 'Raincoat' }] });
    run(dry, 60 * 30);
    expect(dry.state.player.vitals.wetness).toBe(0);
  });

  it('cold winter nights chill the underdressed; shelter, coats and fire warm', () => {
    const sim = living();
    const s = sim.state;
    s.clock = createClock(40, 2, 0);
    placePlayer(sim, OUTSIDE.x, OUTSIDE.y);
    const thin = feltTemperature(s, s.player);
    expect(thin).toBeLessThan(5);
    run(sim, 60 * 60);
    expect(s.player.vitals.cold).toBeGreaterThan(15);
    give(sim, 'WinterCoat');
    give(sim, 'WoolHat');
    run(sim, 1, { commands: [{ type: 'WEAR', itemId: 'WinterCoat' }, { type: 'WEAR', itemId: 'WoolHat' }] });
    expect(feltTemperature(s, s.player)).toBeGreaterThan(thin + 4);
    s.env.campfires.push({ x: Math.floor(OUTSIDE.x) + 1, y: Math.floor(OUTSIDE.y), z: 0, remaining: 3600 });
    expect(feltTemperature(s, s.player)).toBeGreaterThan(12);
    placePlayer(sim, 12.5, 12.5);
    s.env.campfires = [];
    expect(feltTemperature(s, s.player)).toBeGreaterThan(thin);
  });

  it('weather rolls over time when living, never when not', () => {
    const sim = quietSim({ livingWorld: true });
    sim.state.env.weather.nextChangeAt = 0;
    let rained = false;
    for (let h = 0; h < 24 && !rained; h++) {
      sim.state.env.weather.nextChangeAt = Math.min(sim.state.env.weather.nextChangeAt, sim.state.clock.totalSeconds);
      run(sim, 60);
      rained = sim.state.env.weather.rainTarget > 0;
    }
    expect(rained).toBe(true);
    const calm = quietSim({ livingWorld: false });
    run(calm, 60 * 60 * 2);
    expect(calm.state.env.weather.rain).toBe(0);
    expect(calm.state.env.weather.rainTotal).toBe(0);
  });
});
