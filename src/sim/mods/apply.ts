import { ITEMS, registerItem, resetItems } from '../../data/items_registry';
import { ROOMS, type LootTable } from '../../data/rooms_registry';
import { CAR_LOOT } from '../../data/buildings_registry';
import { ZOMBIES, ZOMBIE_TYPES, resetZombies, tuneZombie, type ZombieType } from '../../data/zombies_registry';
import { registerRecipe, resetRecipes, type ModRecipeId } from '../entities/crafting';
import type { ModManifest, ModStamp } from './mod_types';
import { validateMod, CAR_ROOM } from './validate';
import { mergeItem } from './validate_items';
import { modStamp } from './fingerprint';
import { DIFFICULTY_MULTS, DIFFICULTY_TWEAKS, resetTweaks, type ModTweaks } from './tweaks';

/**
 * Registers mods into the (otherwise static) registries. Call before creating
 * or loading a game: the registries are module state, so a running game sees
 * whatever was applied last. Everything here is plain data in list order —
 * applying the same mods always yields the same registries (deterministic).
 */

export interface ModApplyResult {
  applied: ModManifest[];
  /** Mods that were skipped entirely, with their validation errors. */
  rejected: { id: string; errors: string[] }[];
}

/** Vanilla length of every loot table mods may append to (mods only ever append). */
const LOOT_BASE = new Map<LootTable, number>([...Object.values(ROOMS).map((r) => r.loot), CAR_LOOT].map((t) => [t, t.entries.length]));
let active: ModManifest[] = [];

const tableFor = (room: string): LootTable => (room === CAR_ROOM ? CAR_LOOT : ROOMS[room as keyof typeof ROOMS].loot);

/** Restore vanilla registries (items, recipes, loot, zombies, tweaks). */
export function resetMods(): void {
  resetItems();
  resetRecipes();
  resetZombies();
  resetTweaks();
  for (const [t, n] of LOOT_BASE) t.entries.length = n;
  active = [];
}

function applyOne(m: ModManifest): void {
  for (const patch of m.items) registerItem(mergeItem(ITEMS.get(patch.id), patch));
  for (const t of ZOMBIE_TYPES) { const z = m.zombies[t]; if (z) tuneZombie(t, z); }
  for (const r of m.recipes) {
    registerRecipe({ id: `${m.id}:${r.id}` as ModRecipeId, name: r.name, inputs: r.inputs.map((i) => ({ ...i })), output: { ...r.output },
      ...(r.bench ? { bench: r.bench } : {}), ...(r.skill ? { skill: { ...r.skill } } : {}), ...(r.xp !== undefined ? { xp: r.xp } : {}) });
  }
  for (const l of m.loot) tableFor(l.room).entries.push({ itemId: l.itemId, weight: l.weight, min: l.min, max: l.max });
  applyTweaks(m.tweaks);
}

function applyTweaks(t: ModTweaks): void {
  for (const k of DIFFICULTY_TWEAKS) { const v = t[k]; if (v !== undefined) DIFFICULTY_MULTS[k] *= v; }
  const speed = t.zombieSpeedMult ?? 1;
  const hp = t.zombieHpMult ?? 1;
  const hearing = t.zombieHearingMult ?? 1;
  const sight = t.zombieSightMult ?? 1;
  if (speed === 1 && hp === 1 && hearing === 1 && sight === 1) return;
  for (const type of ZOMBIE_TYPES) {
    const z = ZOMBIES[type as ZombieType];
    tuneZombie(type, { speed: z.speed * speed, wanderSpeed: z.wanderSpeed * speed, hp: z.hp * hp, hearing: z.hearing * hearing, sightRange: z.sightRange * sight });
  }
}

/**
 * Reset to vanilla, then validate and register each mod in order. A mod with
 * any error is skipped as a whole (later mods are still applied); duplicate
 * ids keep the first. Accepts raw parsed JSON, JSON text or validated manifests.
 */
export function applyMods(mods: readonly unknown[]): ModApplyResult {
  resetMods();
  const result: ModApplyResult = { applied: [], rejected: [] };
  for (const raw of mods) {
    const { mod, errors } = validateMod(raw);
    const id = mod?.id ?? (typeof raw === 'object' && raw && typeof (raw as { id?: unknown }).id === 'string' ? (raw as { id: string }).id : '?');
    if (!mod) { result.rejected.push({ id, errors }); continue; }
    if (active.some((a) => a.id === mod.id)) { result.rejected.push({ id, errors: [`id: another enabled mod already uses the id "${id}"`] }); continue; }
    applyOne(mod);
    active.push(mod);
    result.applied.push(mod);
  }
  return result;
}

/** The mods currently registered, in load order. */
export const activeMods = (): readonly ModManifest[] => active;

/** Stamps of the active mods, recorded in new games (empty = vanilla). */
export const activeStamps = (): ModStamp[] => active.map(modStamp);
