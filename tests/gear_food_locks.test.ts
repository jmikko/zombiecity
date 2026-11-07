import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { ITEMS } from '../src/data/items_registry';
import { ROOMS } from '../src/data/rooms_registry';
import { BUILDINGS, CAR_LOOT } from '../src/data/buildings_registry';
import { OCCUPATIONS } from '../src/data/skills_registry';
import { RECIPES } from '../src/sim/entities/crafting';
import { COOKING_RECIPES } from '../src/sim/entities/cooking';
import { rollProtection, carryCapacity, wornCondition } from '../src/sim/entities/wearables';
import { freshness } from '../src/sim/entities/food';
import { conditionOf } from '../src/sim/entities/item_condition';
import { countOf } from '../src/sim/entities/inventory';
import { BodyRegionId } from '../src/core/types';
import { isLocked } from '../src/sim/world/tile_flags';
import { toggleOpening } from '../src/sim/world/construction';
import { findPath, HUMAN_PATH } from '../src/sim/ai/pathfinder';
import { placeFurniture } from '../src/sim/world/world_builder';
import { furnitureByKey } from '../src/data/furniture_registry';
import type { SoundEvent } from '../src/sim/events';

describe('item catalogue', () => {
  it('has 50+ items, every loot entry is real and every item can be obtained', () => {
    expect(ITEMS.size).toBeGreaterThanOrEqual(50);
    // Starting kit, plus water drawn from rivers, lakes and rain barrels.
    const sources = new Set<string>([
      'Flashlight', 'Chips', 'Hoodie', 'Jeans', 'Sneakers', 'TaintedWater',
      'RawFish', 'RawVenison', 'RawRabbit', 'AnimalHide', 'TreeBranch', 'SharpStone',
      'WildBerries', 'WildMushrooms', 'PoisonousMushrooms',
      'HouseKey', // in the pockets of zombies you put down (world/house_keys.ts)
    ]);
    for (const r of Object.values(ROOMS)) for (const e of r.loot.entries) { expect(ITEMS.has(e.itemId)).toBe(true); sources.add(e.itemId); }
    for (const e of CAR_LOOT.entries) sources.add(e.itemId);
    for (const b of Object.values(BUILDINGS)) for (const g of b.guaranteed) for (const i of g.items) sources.add(i.itemId);
    for (const o of OCCUPATIONS) for (const i of o.startItems) sources.add(i.itemId);
    for (const r of RECIPES) sources.add(r.output.itemId);
    for (const r of COOKING_RECIPES) for (const o of r.outputs) sources.add(o.itemId);
    for (const d of ITEMS.values()) { if (d.cookInto) sources.add(d.cookInto); if (d.emptyInto) sources.add(d.emptyInto); }
    expect([...ITEMS.keys()].filter((id) => !sources.has(id))).toEqual([]);
  });
});

describe('clothing, armour and bags', () => {
  it('starts dressed; wearing swaps the slot and returns the old item', () => {
    const sim = quietSim();
    const p = sim.state.player;
    expect(p.worn.TORSO?.itemId).toBe('Hoodie');
    give(sim, 'LeatherJacket');
    run(sim, 1, { commands: [{ type: 'WEAR', itemId: 'LeatherJacket' }] });
    expect(p.worn.TORSO?.itemId).toBe('LeatherJacket');
    expect(countOf(p.inventory.items, 'Hoodie')).toBe(1);
    run(sim, 1, { commands: [{ type: 'TEAR', itemId: 'Hoodie' }] });
    expect(countOf(p.inventory.items, 'RippedSheet')).toBeGreaterThanOrEqual(2);
  });

  it('a police vest stops ~70% of torso bites and wears out', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.worn = {};
    let blocked = 0;
    for (let i = 0; i < 1000; i++) {
      p.worn.TORSO = { itemId: 'PoliceVest', count: 1 };
      if (rollProtection(sim, p, BodyRegionId.TorsoUpper, 'BITE')) blocked++;
    }
    expect(blocked / 1000).toBeGreaterThan(0.62);
    expect(blocked / 1000).toBeLessThan(0.78);
    p.worn.TORSO = { itemId: 'PoliceVest', count: 1, condition: 1 };
    for (let i = 0; i < 50 && p.worn.TORSO; i++) rollProtection(sim, p, BodyRegionId.TorsoUpper, 'BITE');
    expect(p.worn.TORSO).toBeUndefined();
    p.worn.HEAD = { itemId: 'RiotHelmet', count: 1 };
    expect(rollProtection(sim, p, BodyRegionId.FootLeft, 'BITE')).toBeNull();     // not covered
    expect(wornCondition(p.worn.HEAD)).toBe(150);
  });

  it('bags add carry capacity', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const base = carryCapacity(p, 0);
    p.worn.BACK = { itemId: 'HikingBag', count: 1 };
    expect(carryCapacity(p, 0)).toBe(base + 15);
  });
});

describe('weapon durability', () => {
  it('weapons wear per hit, break at zero, and duct tape repairs them', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    const p = sim.state.player;
    p.inventory.items.push({ itemId: 'BaseballBat', count: 1, condition: 2 });
    p.equipped = 'BaseballBat';
    addZombie(sim, 6.4, 5.5, 0, 'BRUTE');
    run(sim, 1, { attack: true, aimAt: { x: 20, y: 5.5 } });
    run(sim, 60, { aimAt: { x: 20, y: 5.5 } });
    expect(conditionOf(p.inventory.items.find((s) => s.itemId === 'BaseballBat')!)).toBe(1);
    give(sim, 'DuctTape');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'DuctTape' }] });
    expect(conditionOf(p.inventory.items.find((s) => s.itemId === 'BaseballBat')!)).toBe(1 + Math.round(45 * 0.4));
    p.inventory.items.find((s) => s.itemId === 'BaseballBat')!.condition = 1;
    run(sim, 1, { attack: true, aimAt: { x: 20, y: 5.5 } });
    run(sim, 60, { aimAt: { x: 20, y: 5.5 } });
    expect(countOf(p.inventory.items, 'BaseballBat')).toBe(0);
    expect(p.equipped).toBeNull();
  });
});

describe('food', () => {
  it('perishables go stale then rotten; rotten food makes you sick', () => {
    expect(freshness({ itemId: 'Milk', count: 1, bornAt: 0 }, 3600)).toBe('FRESH');
    expect(freshness({ itemId: 'Milk', count: 1, bornAt: 0 }, 20 * 3600)).toBe('STALE');
    expect(freshness({ itemId: 'Milk', count: 1, bornAt: 0 }, 40 * 3600)).toBe('ROTTEN');
    expect(freshness({ itemId: 'Crackers', count: 1 }, 1e9)).toBeNull();
    const sim = quietSim();
    sim.state.clock.totalSeconds = 400 * 3600;
    give(sim, 'Bread');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'Bread' }] });
    expect(sim.state.player.vitals.sickness).toBeGreaterThan(30);
  });

  it('cans need an opener; water leaves an empty bottle that refills at a toilet', () => {
    const sim = quietSim();
    const p = sim.state.player;
    give(sim, 'CannedSoup');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'CannedSoup' }] });
    expect(countOf(p.inventory.items, 'CannedSoup')).toBe(1);
    give(sim, 'CanOpener');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'CannedSoup' }] });
    expect(countOf(p.inventory.items, 'CannedSoup')).toBe(0);
    const water = countOf(p.inventory.items, 'WaterBottle');
    run(sim, 1, { commands: [{ type: 'USE', itemId: 'WaterBottle' }] });
    expect(countOf(p.inventory.items, 'EmptyBottle')).toBe(1);
    expect(countOf(p.inventory.items, 'WaterBottle')).toBe(water - 1);
    placePlayer(sim, 5.5, 5.5);
    placeFurniture(sim.state.world, 6, 5, 0, furnitureByKey('TOILET').id);
    run(sim, 1, { commands: [{ type: 'FILL_BOTTLES' }] });
    expect(countOf(p.inventory.items, 'WaterBottle')).toBe(water);
  });

  it('raw meat cooks on a stove', () => {
    const sim = quietSim();
    placePlayer(sim, 17.5, 12.4);                         // test house kitchen, stove at (17,13)
    give(sim, 'RawMeat');
    run(sim, 1, { commands: [{ type: 'COOK', itemId: 'RawMeat' }] });
    run(sim, 6 * 60);
    expect(countOf(sim.state.player.inventory.items, 'CookedMeat')).toBe(1);
  });
});

describe('locked doors', () => {
  it('L locks from inside; locked doors stop hands and human pathing; a crowbar pries them open', () => {
    const sim = quietSim();
    const w = sim.state.world;
    placePlayer(sim, 14.5, 17.4);                         // inside, facing the front door
    run(sim, 1, { lock: true, aimAt: { x: 14.5, y: 30 } });
    expect(isLocked(w, 14, 18, 0, 'N')).toBe(true);
    expect(toggleOpening(w, { x: 14, y: 18, z: 0, edge: 'N' })).toBeNull();
    expect(findPath(w, 14, 21, 0, 14, 16, 0, { ...HUMAN_PATH, allowPartial: false })).toBeNull();   // only door is locked
    placePlayer(sim, 14.5, 18.6);                         // outside now
    run(sim, 1, { lock: true, aimAt: { x: 14.5, y: 0 } });
    expect(isLocked(w, 14, 18, 0, 'N')).toBe(true);       // cannot unlock from outside
    give(sim, 'Crowbar');
    const sounds: SoundEvent[] = [];
    sim.bus.on('SOUND_EMITTED', (s) => sounds.push(s));
    run(sim, 1, { interact: true, aimAt: { x: 14.5, y: 0 } });
    expect(sim.state.player.action?.kind).toBe('PRY');
    run(sim, 5 * 60, { aimAt: { x: 14.5, y: 0 } });
    expect(isLocked(w, 14, 18, 0, 'N')).toBe(false);
    expect(sounds.some((s) => s.sourceType === 'PRY')).toBe(true);
  });
});
