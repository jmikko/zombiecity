import type { ItemDef } from '../../data/item_types';
import type { SkillId } from '../../data/skills_registry';
import type { ZombieTunable, ZombieType } from '../../data/zombies_registry';
import type { ModTweaks } from './tweaks';

/**
 * The mod format: a JSON manifest of plain data that is merged into the
 * registries before a game is created (see mods/README.md).
 */

/** A new item (every required ItemDef field) or a partial override of an existing one. */
export type ModItem = Partial<ItemDef> & { id: string };

export interface ModStack { itemId: string; count: number; }

export interface ModRecipe {
  id: string;            // registered as `<modId>:<id>`
  name: string;
  inputs: ModStack[];
  output: ModStack;
  bench?: string;        // furniture key the crafter must stand next to
  skill?: { id: SkillId; level: number };
  xp?: number;
}

/** One weighted entry appended to a room's loot table (`room: "CAR"` = car trunks / glove boxes). */
export interface ModLoot { room: string; itemId: string; weight: number; min: number; max: number; }

export type ModZombieStats = Partial<Record<ZombieTunable, number>>;

export interface ModManifest {
  id: string;
  name: string;
  version: string;
  author?: string;
  description?: string;
  items: ModItem[];
  zombies: Partial<Record<ZombieType, ModZombieStats>>;
  recipes: ModRecipe[];
  loot: ModLoot[];
  tweaks: ModTweaks;
}

/** What a game records about each mod that was active when it was created. */
export interface ModStamp { id: string; version: string; hash: string; }

export interface ModValidation {
  /** The cleaned manifest, or null when there were errors. */
  mod: ModManifest | null;
  /** Friendly messages, each prefixed with the JSON path ("items[1].weapon.damage: ..."). */
  errors: string[];
}
