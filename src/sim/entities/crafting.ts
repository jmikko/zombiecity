import type { SimContext } from '../context';
import { message } from '../context';
import type { Human } from '../game_state';
import { addItem, countOf, removeItem, type ItemStack } from './inventory';
import { ITEMS } from '../../data/items_registry';
import type { SkillId } from '../../data/skills_registry';
import { RANGED_RECIPES, recipeBlocker, recipeCrafted, type RangedRecipeId } from './ranged_recipes';

/** Recipes added by mods are namespaced `<modId>:<recipeId>`. */
export type ModRecipeId = `${string}:${string}`;
export type RecipeId = 'MOLOTOV' | 'TRIPWIRE' | 'SPIKES' | 'LURE_POST' | 'SUPPRESSED_PISTOL' | 'SPIKED_BAT' | 'FLASHLIGHT_SHOTGUN' | RangedRecipeId | ModRecipeId;

/** Simple instant recipes (crates and barricades have their own timed actions). */
export interface Recipe {
  id: RecipeId; name: string; inputs: ItemStack[]; output: ItemStack;
  bench?: string; skill?: { id: SkillId; level: number }; xp?: number; // workstation, skill gate, XP
}

const RECIPE_LIST: Recipe[] = [
  {
    id: 'MOLOTOV', name: 'Molotov Cocktail',
    inputs: [{ itemId: 'EmptyBottle', count: 1 }, { itemId: 'Gasoline', count: 1 }, { itemId: 'RippedSheet', count: 1 }],
    output: { itemId: 'Molotov', count: 1 },
  },
  {
    id: 'TRIPWIRE', name: 'Tripwire Alarm',
    inputs: [{ itemId: 'EmptyCan', count: 2 }, { itemId: 'Twine', count: 1 }],
    output: { itemId: 'TrapTripwire', count: 1 },
  },
  {
    id: 'SPIKES', name: 'Spike Strip',
    inputs: [{ itemId: 'WoodenPlank', count: 2 }, { itemId: 'Nails', count: 6 }],
    output: { itemId: 'TrapSpikes', count: 1 },
  },
  {
    id: 'LURE_POST', name: 'Noise Lure Post',
    inputs: [{ itemId: 'AlarmClock', count: 1 }, { itemId: 'WoodenPlank', count: 1 }],
    output: { itemId: 'TrapLurePost', count: 1 },
  },
  {
    id: 'SUPPRESSED_PISTOL', name: 'Suppressed 9mm Pistol',
    inputs: [{ itemId: 'Pistol9mm', count: 1 }, { itemId: 'OilFilter', count: 1 }, { itemId: 'DuctTape', count: 1 }],
    output: { itemId: 'SuppressedPistol', count: 1 },
  },
  {
    id: 'SPIKED_BAT', name: 'Spiked Baseball Bat',
    inputs: [{ itemId: 'BaseballBat', count: 1 }, { itemId: 'Nails', count: 8 }],
    output: { itemId: 'SpikedBat', count: 1 },
  },
  {
    id: 'FLASHLIGHT_SHOTGUN', name: 'Tactical Shotgun (Mounted Light)',
    inputs: [{ itemId: 'Shotgun', count: 1 }, { itemId: 'Flashlight', count: 1 }, { itemId: 'DuctTape', count: 1 }],
    output: { itemId: 'FlashlightShotgun', count: 1 },
  },
  ...RANGED_RECIPES,
];
const VANILLA_RECIPES = RECIPE_LIST.length;

/** Every craftable recipe (vanilla first, then mod recipes in load order). */
export const RECIPES: readonly Recipe[] = RECIPE_LIST;

/** Mod-added recipes only (shown in their own inventory row). */
export const modRecipes = (): readonly Recipe[] => RECIPE_LIST.slice(VANILLA_RECIPES);

/** Add or replace a recipe by id (mod loader only). */
export function registerRecipe(r: Recipe): void {
  const i = RECIPE_LIST.findIndex((it) => it.id === r.id);
  if (i >= 0) RECIPE_LIST[i] = r;
  else RECIPE_LIST.push(r);
}

/** Drop every mod recipe. */
export function resetRecipes(): void {
  RECIPE_LIST.length = VANILLA_RECIPES;
}

export function canCraft(h: Human, r: Recipe): boolean {
  return r.inputs.every((i) => countOf(h.inventory.items, i.itemId) >= i.count);
}

export function craft(ctx: SimContext, h: Human, id: RecipeId): boolean {
  const r = RECIPES.find((it) => it.id === id);
  if (!r) return false;
  if (!canCraft(h, r)) {
    message(ctx, `Missing ingredients: ${r.inputs.map((i) => `${i.count} ${ITEMS.get(i.itemId)?.name}`).join(', ')}.`, 'warn');
    return false;
  }
  const why = recipeBlocker(ctx, h, r);
  if (why) { message(ctx, why, 'warn'); return false; }
  for (const i of r.inputs) removeItem(h.inventory.items, i.itemId, i.count);
  addItem(h.inventory.items, r.output.itemId, r.output.count);
  recipeCrafted(h, r);
  message(ctx, `Crafted: ${r.name}.`, 'good');
  return true;
}
