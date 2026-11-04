import { BodyRegionId } from '../../core/types';
import type { ItemDef } from '../../data/item_types';
import { WEAR_SLOTS } from '../../data/item_types';
import { SKILL_IDS } from '../../data/skills_registry';
import { ITEMS } from '../../data/items_registry';
import type { ModItem } from './mod_types';
import { checkObject, fail, isObj, join, type CheckCtx, type ObjSpec } from './mod_schema';

/** Item schema for mods: the ItemDef contract with sane ranges (see data/item_types.ts). */

export const ITEM_ID = /^[A-Za-z][A-Za-z0-9_]{0,47}$/;
const n = (min: number, max: number, req = false) => ({ t: 'num', min, max, req } as const);
const int = (min: number, max: number, req = false) => ({ t: 'num', min, max, req, int: true } as const);
const e = (values: readonly string[], req = false) => ({ t: 'enum', values, req } as const);
const b = { t: 'bool' } as const;
const item = { t: 'item' } as const;

const WEAPON: ObjSpec = {
  kind: e(['BLUNT', 'BLADE', 'FIREARM', 'UNARMED'], true), damage: n(0, 50, true), range: n(0.3, 60, true), arcDeg: n(0, 360, true),
  swingTime: n(0.05, 10, true), maxHits: int(1, 10, true), knockdown: n(0, 1, true), soundRadius: n(0, 200, true),
  ammoItem: item, magazine: int(1, 200), spreadDeg: n(0, 45), pellets: int(1, 20), auto: b,
};
const WEAR: ObjSpec = {
  slot: e(WEAR_SLOTS, true), covers: { t: 'list', of: e(Object.values(BodyRegionId)), max: 12, req: true },
  bite: n(0, 1, true), scratch: n(0, 1, true), maxCondition: int(1, 10000, true), capacity: n(0, 60),
  tearable: b, faceGuard: b, insulation: n(0, 1), waterproof: b,
};
export const ITEM_SPEC: ObjSpec = {
  id: { t: 'str', max: 48, re: ITEM_ID, hint: 'must start with a letter and use only letters, digits and _', req: true },
  name: { t: 'str', max: 60, req: true },
  category: e(['WEAPON', 'FIREARM', 'AMMO', 'FOOD', 'DRINK', 'MEDICAL', 'MATERIAL', 'TOOL', 'CLOTHING', 'BAG', 'THROWABLE', 'LITERATURE', 'MISC'], true),
  weight: n(0, 100, true), value: n(0, 10000, true), stackable: { t: 'bool', req: true },
  description: { t: 'str', max: 300, req: true },
  weapon: { t: 'obj', spec: WEAPON }, maxCondition: int(1, 10000),
  food: { t: 'obj', spec: { hunger: n(-200, 200, true), thirst: n(-200, 200, true) } },
  perishable: { t: 'obj', spec: { freshHours: n(1, 100000, true), rotHours: n(1, 100000, true) } },
  needsOpener: b, cookInto: item, emptyInto: item, opener: b,
  medical: e(['BANDAGE', 'DIRTY_BANDAGE', 'DISINFECTANT', 'SUTURE', 'SPLINT', 'PAINKILLERS']),
  wear: { t: 'obj', spec: WEAR },
  throwable: { t: 'obj', spec: { kind: e(['ALARM', 'FIRECRACKER', 'MOLOTOV'], true), range: n(1, 40, true), heat: n(0, 3) } },
  repair: n(0, 1),
  reading: { t: 'obj', spec: { minutes: n(1, 1440, true), boredom: n(0, 100, true), skill: e(SKILL_IDS), minLevel: int(0, 10), maxLevel: int(0, 10) } },
  stressRelief: n(0, 100), boredomRelief: n(0, 100), calories: n(0, 5000),
  drug: e(['ANTIBIOTICS', 'SLEEPING_PILLS', 'VITAMINS', 'BETA_BLOCKERS']),
  comfort: { t: 'obj', spec: { joy: n(0, 100, true), boredom: n(0, 100, true), cooldownHours: n(0, 240, true), passive: n(0, 10) } },
};
/** Nested objects that an override merges field by field instead of replacing. */
const NESTED = ['weapon', 'wear', 'food', 'perishable', 'throwable', 'reading', 'comfort'] as const;

/** Merge a partial override onto an existing definition (nested stat blocks merge one level deep). */
export function mergeItem(base: ItemDef | undefined, patch: ModItem): ItemDef {
  const out: Record<string, unknown> = { ...(base ?? {}), ...patch };
  for (const k of NESTED) {
    const p = (patch as Record<string, unknown>)[k];
    const o = (base as Record<string, unknown> | undefined)?.[k];
    if (isObj(p) && isObj(o)) out[k] = { ...o, ...p };
  }
  return out as unknown as ItemDef;
}

/** For an override: nothing is required except inside stat blocks the base item lacks. */
function relaxed(spec: ObjSpec, base: Record<string, unknown> | undefined): ObjSpec {
  if (!base) return spec;
  const out: ObjSpec = {};
  for (const [k, f] of Object.entries(spec)) {
    const sub = base[k];
    out[k] = f.t === 'obj' && isObj(sub) ? { ...f, req: false, spec: relaxed(f.spec, sub) } : { ...f, req: false };
  }
  return out;
}

/**
 * Validate the mod's `items` list. Ids already in the registry (vanilla or an
 * earlier mod) are partial overrides; new ids need every required field.
 * Returns the validated entries (as written, merged at apply time).
 */
export function checkItems(c: CheckCtx, raw: unknown, path: string, known: Set<string>): ModItem[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) { fail(c, path, 'must be a list of items'); return []; }
  if (raw.length > 500) { fail(c, path, 'has too many entries (max 500)'); return []; }
  const out: ModItem[] = [];
  // Ids first, so items may reference each other (ammo, cookInto) in any order.
  for (const it of raw) if (isObj(it) && typeof it.id === 'string' && ITEM_ID.test(it.id)) known.add(it.id);
  const seen = new Set<string>();
  raw.forEach((it, i) => {
    const p = join(path, i);
    if (!isObj(it)) { fail(c, p, 'must be an object'); return; }
    if (typeof it.id !== 'string' || !ITEM_ID.test(it.id)) {
      fail(c, join(p, 'id'), 'is required: letters, digits and _ only, starting with a letter');
      return;
    }
    if (seen.has(it.id)) { fail(c, join(p, 'id'), `"${it.id}" appears twice in this mod`); return; }
    seen.add(it.id);
    const base = ITEMS.get(it.id);
    const merged = mergeItem(base, it as ModItem);
    const before = c.errors.length;
    checkObject(c, it, relaxed(ITEM_SPEC, base as unknown as Record<string, unknown> | undefined), p);
    if (merged.perishable && merged.perishable.rotHours < merged.perishable.freshHours) {
      fail(c, join(join(p, 'perishable'), 'rotHours'), 'must be at least freshHours');
    }
    if (merged.weapon?.kind === 'FIREARM') {
      for (const k of ['ammoItem', 'magazine'] as const) if (merged.weapon[k] === undefined) fail(c, join(join(p, 'weapon'), k), 'is required for firearms');
    }
    if (c.errors.length === before) out.push(JSON.parse(JSON.stringify(it)) as ModItem);
  });
  return out;
}
