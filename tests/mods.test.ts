import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateMod, applyMods, resetMods, activeStamps, modsFingerprint, modsMismatch, type ModManifest } from '../src/sim/mods';
import { ITEMS, itemDef } from '../src/data/items_registry';
import { ROOMS } from '../src/data/rooms_registry';
import { CAR_LOOT } from '../src/data/buildings_registry';
import { ZOMBIES } from '../src/data/zombies_registry';
import { RECIPES, modRecipes, canCraft } from '../src/sim/entities/crafting';
import { difficultyOf, DEFAULT_SETTINGS } from '../src/sim/settings';
import { rollLoot } from '../src/sim/world/furnisher';
import { Rng } from '../src/core/rng';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { emptyIntent } from '../src/sim/intent';
import { hashState, deserializeGameState, serializeGameState } from '../src/sim/save_load';
import { placeFurniture } from '../src/sim/world/world_builder';
import { furnitureByKey } from '../src/data/furniture_registry';
import { countOf } from '../src/sim/entities/inventory';
import { quietSim, run, give } from './helpers/sim_helpers';

const EXAMPLE = JSON.parse(readFileSync(join(__dirname, '..', 'mods', 'example_mod.json'), 'utf8')) as Record<string, unknown>;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const errorsOf = (json: unknown): string[] => validateMod(json).errors;

afterEach(() => resetMods());

describe('mod validation', () => {
  it('accepts the shipped example mod', () => {
    const v = validateMod(EXAMPLE);
    expect(v.errors).toEqual([]);
    expect(v.mod?.id).toBe('hardware-store-plus');
    expect(v.mod?.items).toHaveLength(3);
  });

  it('reports bad JSON and a missing header', () => {
    expect(errorsOf('{ nope')[0]).toMatch(/^\(root\): not valid JSON/);
    expect(errorsOf([])[0]).toMatch(/must be a JSON object/);
    const e = errorsOf({});
    expect(e).toContain('id: is required');
    expect(e).toContain('name: is required');
    expect(e).toContain('version: is required');
  });

  it('gives friendly path-prefixed errors with suggestions', () => {
    const bad = clone(EXAMPLE);
    bad.id = 'Bad Id!';
    bad.itmes = [];
    (bad.items as Record<string, unknown>[])[0]!.weapon = { kind: 'BLUNT', damage: 'lots', range: 1, arcDeg: 70, swingTime: 0.6, maxHits: 1, knockdown: 2, soundRadius: 8 };
    (bad.items as Record<string, unknown>[])[1]!.category = 'WEAPN';
    (bad.items as unknown[]).push({ id: 'HalfItem', name: 'Half' });
    (bad.loot as Record<string, unknown>[])[0]!.room = 'HARDWAR';
    (bad.loot as Record<string, unknown>[])[1]!.itemId = 'NoSuchThing';
    (bad.recipes as Record<string, unknown>[])[0]!.inputs = [];
    bad.zombies = { SHAMBLER: { speed: 99 }, GHOUL: { speed: 1 } };
    bad.tweaks = { lootMult: 50, gravity: 2 };
    const e = errorsOf(bad);
    const has = (re: RegExp): void => { expect(e.some((m) => re.test(m)), `${re} in\n${e.join('\n')}`).toBe(true); };
    has(/^id: "Bad Id!" must be lower-case/);
    has(/^itmes: unknown field \(did you mean "items"\?\)/);
    has(/^items\[0\]\.weapon\.damage: must be a number, got "lots"/);
    has(/^items\[0\]\.weapon\.knockdown: must be between 0 and 1, got 2/);
    has(/^items\[1\]\.category: must be one of .* \(did you mean "WEAPON"\?\)/);
    has(/^items\[3\]\.category: is required/);
    has(/^items\[3\]\.description: is required/);
    has(/^loot\[0\]\.room: .*\(did you mean "HARDWARE"\?\)/);
    has(/^loot\[1\]\.itemId: unknown item "NoSuchThing"/);
    has(/^recipes\[0\]\.inputs: needs at least 1 entry/);
    has(/^zombies\.SHAMBLER\.speed: must be between/);
    has(/^zombies\.GHOUL: unknown zombie type/);
    has(/^tweaks\.lootMult: must be between 0\.1 and 5/);
    has(/^tweaks\.gravity: unknown field/);
    expect(validateMod(bad).mod).toBeNull();
  });

  it('treats an existing id as a partial override and checks firearms need ammo', () => {
    expect(errorsOf({ id: 'o', name: 'O', version: '1', items: [{ id: 'BaseballBat', weight: 1.5, weapon: { damage: 1.4 } }] })).toEqual([]);
    const gun = { id: 'Gun', name: 'Gun', category: 'FIREARM', weight: 1, value: 1, stackable: false, description: 'x',
      weapon: { kind: 'FIREARM', damage: 1, range: 20, arcDeg: 0, swingTime: 0.4, maxHits: 1, knockdown: 0.1, soundRadius: 80 } };
    const e = errorsOf({ id: 'g', name: 'G', version: '1', items: [gun] });
    expect(e).toContain('items[0].weapon.ammoItem: is required for firearms');
  });
});

describe('applying mods', () => {
  it('registers items, loot, recipes, zombie stats and tweaks', () => {
    const vanilla = { size: ITEMS.size, hammer: itemDef('Hammer').value, sprinter: ZOMBIES.SPRINTER.speed, loot: difficultyOf(DEFAULT_SETTINGS).lootMult };
    const r = applyMods([EXAMPLE]);
    expect(r.rejected).toEqual([]);
    expect(ITEMS.size).toBe(vanilla.size + 2);
    expect(itemDef('FramingHammer').weapon?.kind).toBe('BLUNT');
    expect(itemDef('Hammer').value).toBe(18);
    expect(itemDef('Hammer').weapon?.damage).toBe(0.8);       // untouched fields survive an override
    expect(ROOMS.HARDWARE.loot.entries.some((l) => l.itemId === 'FramingHammer')).toBe(true);
    expect(CAR_LOOT.entries.at(-1)?.itemId).toBe('DuctTape');
    expect(modRecipes().map((x) => x.id)).toEqual(['hardware-store-plus:REBAR_CLUB']);
    expect(ZOMBIES.SPRINTER.speed).toBe(3.9);
    expect(difficultyOf(DEFAULT_SETTINGS).lootMult).toBeCloseTo(vanilla.loot * 1.1);
    expect(vanilla.sprinter).toBe(4.2);
  });

  it('makes every modded item obtainable: loot rolls it and the recipe crafts it', () => {
    applyMods([EXAMPLE]);
    const rng = new Rng(9);
    let found = 0;
    for (let i = 0; i < 400; i++) found += countOf(rollLoot(rng, ROOMS.HARDWARE.loot), 'FramingHammer');
    expect(found).toBeGreaterThan(0);

    const sim = quietSim();
    const p = sim.state.player;
    give(sim, 'ScrapMetal', 2);
    give(sim, 'DuctTape', 1);
    const recipe = RECIPES.find((x) => x.id === 'hardware-store-plus:REBAR_CLUB')!;
    expect(canCraft(p, recipe)).toBe(true);
    run(sim, 1, { commands: [{ type: 'CRAFT', recipe: recipe.id }] });
    expect(countOf(p.inventory.items, 'RebarClub')).toBe(0);    // no workbench nearby yet
    const a = p.actor.pos;
    placeFurniture(sim.state.world, Math.floor(a.x) + 1, Math.floor(a.y), 0, furnitureByKey('WORKBENCH').id);
    run(sim, 1, { commands: [{ type: 'CRAFT', recipe: recipe.id }] });
    expect(countOf(p.inventory.items, 'RebarClub')).toBe(1);
    expect(countOf(p.inventory.items, 'ScrapMetal')).toBe(0);
    expect(p.skills.xp.Carpentry).toBeGreaterThanOrEqual(10);
  });

  it('skips a broken mod but still applies the others; duplicate ids keep the first', () => {
    const r = applyMods([{ id: 'broken', name: 'B', version: '1', loot: [{ room: 'KITCHEN', itemId: 'Nope', weight: 1 }] }, EXAMPLE, EXAMPLE]);
    expect(r.applied.map((m) => m.id)).toEqual(['hardware-store-plus']);
    expect(r.rejected.map((x) => x.id)).toEqual(['broken', 'hardware-store-plus']);
    expect(ITEMS.has('FramingHammer')).toBe(true);
  });

  it('lets a later mod use an earlier mod\'s items', () => {
    const addon = { id: 'addon', name: 'Addon', version: '0.1', loot: [{ room: 'KITCHEN', itemId: 'RebarClub', weight: 1 }] };
    expect(applyMods([EXAMPLE, addon]).rejected).toEqual([]);
    expect(applyMods([addon, EXAMPLE]).rejected.map((x) => x.id)).toEqual(['addon']);
  });

  it('scales every zombie with zombie tweaks', () => {
    const base = ZOMBIES.SHAMBLER.speed;
    applyMods([{ id: 't', name: 'T', version: '1', tweaks: { zombieSpeedMult: 1.5, damageTakenMult: 2 } }]);
    expect(ZOMBIES.SHAMBLER.speed).toBeCloseTo(base * 1.5);
    expect(difficultyOf(DEFAULT_SETTINGS).damageTakenMult).toBe(2);
  });

  it('resetMods restores vanilla exactly', () => {
    const before = {
      items: [...ITEMS.keys()].join(), hammer: itemDef('Hammer'), recipes: RECIPES.length, hardware: ROOMS.HARDWARE.loot.entries.length,
      car: CAR_LOOT.entries.length, zombies: JSON.stringify(ZOMBIES), diff: JSON.stringify(difficultyOf(DEFAULT_SETTINGS)),
    };
    applyMods([EXAMPLE, { id: 't', name: 'T', version: '1', tweaks: { zombieHpMult: 2, hungerMult: 3 } }]);
    expect(activeStamps()).toHaveLength(2);
    resetMods();
    expect([...ITEMS.keys()].join()).toBe(before.items);
    expect(itemDef('Hammer')).toBe(before.hammer);
    expect(ITEMS.has('FramingHammer')).toBe(false);
    expect(RECIPES.length).toBe(before.recipes);
    expect(modRecipes()).toEqual([]);
    expect(ROOMS.HARDWARE.loot.entries.length).toBe(before.hardware);
    expect(CAR_LOOT.entries.length).toBe(before.car);
    expect(JSON.stringify(ZOMBIES)).toBe(before.zombies);
    expect(JSON.stringify(difficultyOf(DEFAULT_SETTINGS))).toBe(before.diff);
    expect(activeStamps()).toEqual([]);
  });
});

describe('mod fingerprints and saves', () => {
  const mod = (): ModManifest => validateMod(EXAMPLE).mod!;

  it('is stable across key order and validation, and changes with content', () => {
    const fp = modsFingerprint([mod()]);
    expect(fp).toMatch(/^hardware-store-plus@1\.0\.0#[0-9a-f]{16}$/);
    const reordered = Object.fromEntries(Object.entries(clone(EXAMPLE)).reverse());
    expect(modsFingerprint([validateMod(reordered).mod!])).toBe(fp);
    expect(modsFingerprint([validateMod(mod()).mod!])).toBe(fp);
    const tweaked = clone(EXAMPLE);
    (tweaked.tweaks as Record<string, number>).lootMult = 1.2;
    expect(modsFingerprint([validateMod(tweaked).mod!])).not.toBe(fp);
    expect(modsFingerprint([])).toBe('');
  });

  it('records the active mods at new game; vanilla games carry none', () => {
    expect(createGameState({ seed: 3, map: 'test' }).mods).toBeUndefined();
    applyMods([EXAMPLE]);
    const s = createGameState({ seed: 3, map: 'test' });
    expect(s.mods).toEqual(activeStamps());
    expect(deserializeGameState(serializeGameState(s)).mods).toEqual(s.mods);
  });

  it('a modded new game is deterministic', () => {
    const runOnce = (): string => {
      applyMods([EXAMPLE]);
      const sim = new Simulation(createGameState({ seed: 11, map: 'neighborhood' }));
      for (let t = 0; t < 240; t++) sim.step(emptyIntent());
      return hashState(sim.state);
    };
    const a = runOnce();
    resetMods();
    expect(runOnce()).toBe(a);
    resetMods();
    const vanilla = new Simulation(createGameState({ seed: 11, map: 'neighborhood' }));
    for (let t = 0; t < 240; t++) vanilla.step(emptyIntent());
    expect(hashState(vanilla.state)).not.toBe(a);   // the mod really changed the world (loot rolls, stats)
  });

  it('vanilla saves still load with mods active, with a mismatch warning', () => {
    const json = readFileSync(join(__dirname, 'fixtures', 'saves', 'v19_test.json'), 'utf8');
    const vanilla = deserializeGameState(json);
    expect(modsMismatch(vanilla.mods, activeStamps())).toBeNull();
    applyMods([EXAMPLE]);
    const state = deserializeGameState(json);
    const sim = new Simulation(state);
    for (let t = 0; t < 120; t++) sim.step(emptyIntent());
    expect(Number.isFinite(sim.state.player.actor.pos.x)).toBe(true);
    expect(modsMismatch(state.mods, activeStamps())).toMatch(/hardware-store-plus 1\.0\.0 is active but the save did not use it/);
    expect(modsMismatch(activeStamps(), [])).toMatch(/saved with hardware-store-plus 1\.0\.0, which is not active now/);
  });

  it('items from a mod that is no longer active become inert placeholders instead of crashing', () => {
    applyMods([EXAMPLE]);
    const sim = quietSim();
    give(sim, 'FramingHammer');
    resetMods();
    expect(itemDef('FramingHammer').name).toBe('Missing item (FramingHammer)');
    const inv = sim.state.player.inventory.items;
    expect(() => run(sim, 30)).not.toThrow();
    expect(countOf(inv, 'FramingHammer')).toBe(1);
  });
});
