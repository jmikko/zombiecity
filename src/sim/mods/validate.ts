import { ITEMS } from '../../data/items_registry';
import { ROOMS } from '../../data/rooms_registry';
import { FURNITURE } from '../../data/furniture_registry';
import { SKILL_IDS } from '../../data/skills_registry';
import { ZOMBIE_TUNABLES, ZOMBIE_TYPES, type ZombieType } from '../../data/zombies_registry';
import type { ModLoot, ModManifest, ModRecipe, ModValidation, ModZombieStats } from './mod_types';
import { checkField, checkObject, fail, isObj, join, suggest, type CheckCtx, type ObjSpec } from './mod_schema';
import { checkItems } from './validate_items';
import { DIFFICULTY_TWEAKS, TWEAK_RANGES, ZOMBIE_TWEAKS, type ModTweaks } from './tweaks';

/** Strict validation of a parsed mod manifest (see mods/README.md for the format). */

export const MOD_ID = /^[a-z0-9][a-z0-9_.-]{0,39}$/;
const VERSION = /^\d+(\.\d+){0,3}([-+][0-9A-Za-z.-]+)?$/;
/** Pseudo-room for car trunk / glove box loot. */
export const CAR_ROOM = 'CAR';

const HEADER: ObjSpec = {
  $schema: { t: 'str', max: 300 },
  id: { t: 'str', max: 40, re: MOD_ID, hint: 'must be lower-case letters, digits, "_", "-" or "." (max 40)', req: true },
  name: { t: 'str', max: 60, req: true },
  version: { t: 'str', max: 24, re: VERSION, hint: 'must look like 1.0 or 1.2.3', req: true },
  author: { t: 'str', max: 60 },
  description: { t: 'str', max: 500 },
  items: { t: 'any' },                                  // checked by checkItems
  zombies: { t: 'any' },                                // the sections below are checked one by one
  recipes: { t: 'list', of: { t: 'any' }, max: 200 },
  loot: { t: 'list', of: { t: 'any' }, max: 1000 },
  tweaks: { t: 'any' },
};
const STACK: ObjSpec = { itemId: { t: 'item', req: true }, count: { t: 'num', min: 1, max: 999, int: true, req: true } };
const RECIPE: ObjSpec = {
  id: { t: 'str', max: 40, re: /^[A-Za-z0-9_]+$/, hint: 'must use only letters, digits and _', req: true },
  name: { t: 'str', max: 60, req: true },
  inputs: { t: 'list', of: { t: 'obj', spec: STACK }, min: 1, max: 8, req: true },
  output: { t: 'obj', spec: STACK, req: true },
  bench: { t: 'enum', values: [...new Set([...FURNITURE.values()].map((f) => f.key))] },
  skill: { t: 'obj', spec: { id: { t: 'enum', values: SKILL_IDS, req: true }, level: { t: 'num', min: 0, max: 10, int: true, req: true } } },
  xp: { t: 'num', min: 0, max: 1000 },
};
const LOOT: ObjSpec = {
  room: { t: 'enum', values: [...Object.keys(ROOMS), CAR_ROOM], req: true },
  itemId: { t: 'item', req: true },
  weight: { t: 'num', min: 0.01, max: 100, req: true },
  min: { t: 'num', min: 1, max: 999, int: true },
  max: { t: 'num', min: 1, max: 999, int: true },
};
const ZOMBIE_RANGES: Record<string, [number, number]> = {
  speed: [0.1, 8], wanderSpeed: [0, 8], hp: [0.1, 100], hearing: [0, 5], sightRange: [0, 60], sightConeDeg: [10, 360],
  attackInterval: [0.1, 10], damageMult: [0, 10], barricadeMult: [0, 10],
};
const ZOMBIE: ObjSpec = Object.fromEntries(ZOMBIE_TUNABLES.map((k) => [k, { t: 'num', min: ZOMBIE_RANGES[k]![0], max: ZOMBIE_RANGES[k]![1] }]));
const TWEAKS: ObjSpec = Object.fromEntries([...DIFFICULTY_TWEAKS, ...ZOMBIE_TWEAKS].map((k) => [k, { t: 'num', min: TWEAK_RANGES[k][0], max: TWEAK_RANGES[k][1] }]));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * Validate a parsed mod (or its JSON text). Item references are checked against
 * the registry as it is right now (vanilla plus mods already applied) and the
 * mod's own items. Nothing is registered here.
 */
export function validateMod(json: unknown): ModValidation {
  const known = new Set<string>();
  const c: CheckCtx = { errors: [], knownItem: (id) => known.has(id) || ITEMS.has(id) };
  let raw = json;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch (err) { return { mod: null, errors: [`(root): not valid JSON — ${(err as Error).message}`] }; }
  }
  if (!isObj(raw)) return { mod: null, errors: ['(root): a mod must be a JSON object like { "id": ..., "name": ..., "version": ... }'] };
  checkObject(c, raw, HEADER, '');
  const items = checkItems(c, raw.items, 'items', known);
  const zombies: Partial<Record<ZombieType, ModZombieStats>> = {};
  if (raw.zombies !== undefined && !isObj(raw.zombies)) fail(c, 'zombies', 'must be an object keyed by zombie type, e.g. { "SPRINTER": { "speed": 4.6 } }');
  if (isObj(raw.zombies)) {
    for (const [type, stats] of Object.entries(raw.zombies)) {
      const p = join('zombies', type);
      if (!(ZOMBIE_TYPES as readonly string[]).includes(type)) {
        fail(c, p, `unknown zombie type${suggest(type, ZOMBIE_TYPES)} — mods can tune ${ZOMBIE_TYPES.join(', ')} (new types need art and are not supported)`);
        continue;
      }
      if (checkObject(c, stats, ZOMBIE, p)) zombies[type as ZombieType] = clone(stats) as ModZombieStats;
    }
  }
  const list = (key: 'recipes' | 'loot', spec: ObjSpec): Record<string, unknown>[] =>
    Array.isArray(raw[key]) ? (raw[key] as unknown[]).filter((it, i) => { const before = c.errors.length; checkField(c, it, { t: 'obj', spec }, join(key, i)); return c.errors.length === before; }) as Record<string, unknown>[] : [];
  const recipes = list('recipes', RECIPE) as unknown as ModRecipe[];
  const ids = new Set<string>();
  recipes.forEach((r, i) => { if (ids.has(r.id)) fail(c, join(join('recipes', i), 'id'), `"${r.id}" appears twice in this mod`); ids.add(r.id); });
  const loot = list('loot', LOOT).map((l): ModLoot => {
    const min = (l.min as number | undefined) ?? 1;
    return { room: l.room as string, itemId: l.itemId as string, weight: l.weight as number, min, max: (l.max as number | undefined) ?? min };
  });
  loot.forEach((l, i) => { if (l.max < l.min) fail(c, join(join('loot', i), 'max'), `must be at least min (${l.min})`); });
  const tweaks: ModTweaks = {};
  if (raw.tweaks !== undefined && checkObject(c, raw.tweaks, TWEAKS, 'tweaks')) Object.assign(tweaks, raw.tweaks);
  if (c.errors.length) return { mod: null, errors: c.errors };
  const mod: ModManifest = {
    id: raw.id as string, name: (raw.name as string).trim(), version: raw.version as string,
    items: clone(items), zombies, recipes: clone(recipes), loot, tweaks,
  };
  if (typeof raw.author === 'string') mod.author = raw.author;
  if (typeof raw.description === 'string') mod.description = raw.description;
  return { mod, errors: [] };
}
