import type { SimContext } from '../context';
import { message, emitSound } from '../context';
import type { Human } from '../game_state';
import { addItem, countOf, removeItem, type ItemStack } from './inventory';
import { canCook } from './utilities';
import { grantXp } from './skills_tracker';

export type CookingRecipeId = 'HEARTY_STEW' | 'VEGETABLE_SOUP' | 'SKILLET_ROAST';

export interface CookingRecipe {
  id: CookingRecipeId;
  name: string;
  toolItem?: string;     // not consumed
  inputs: ItemStack[];
  outputs: ItemStack[];
  cookTime: number;       // seconds
  xp: number;
}

export const COOKING_RECIPES: readonly CookingRecipe[] = [
  {
    id: 'HEARTY_STEW', name: 'Hearty Meat & Vegetable Stew',
    toolItem: 'CookingPot',
    inputs: [
      { itemId: 'Potato', count: 1 },
      { itemId: 'Carrot', count: 1 },
      { itemId: 'WaterBottle', count: 1 },
    ],
    outputs: [
      { itemId: 'HeartyStew', count: 1 },
      { itemId: 'EmptyBottle', count: 1 },
    ],
    cookTime: 5,
    xp: 40,
  },
  {
    id: 'VEGETABLE_SOUP', name: 'Simmered Vegetable Broth',
    toolItem: 'CookingPot',
    inputs: [
      { itemId: 'Potato', count: 1 },
      { itemId: 'Carrot', count: 1 },
      { itemId: 'Cabbage', count: 1 },
      { itemId: 'WaterBottle', count: 1 },
    ],
    outputs: [
      { itemId: 'VegetableSoup', count: 1 },
      { itemId: 'EmptyBottle', count: 1 },
    ],
    cookTime: 4,
    xp: 35,
  },
  {
    id: 'SKILLET_ROAST', name: 'Pan-Seared Skillet Roast',
    inputs: [
      { itemId: 'Potato', count: 1 },
      { itemId: 'Carrot', count: 1 },
    ],
    outputs: [
      { itemId: 'MeatRoast', count: 1 },
    ],
    cookTime: 3,
    xp: 25,
  },
];

export function canCookRecipe(h: Human, r: CookingRecipe): { ok: boolean; reason?: string } {
  if (r.toolItem && countOf(h.inventory.items, r.toolItem) < 1 && h.equipped !== r.toolItem) {
    return { ok: false, reason: `Requires a ${r.toolItem}.` };
  }
  for (const inp of r.inputs) {
    if (countOf(h.inventory.items, inp.itemId) < inp.count) {
      return { ok: false, reason: `Missing ingredients: ${inp.count}x ${inp.itemId}.` };
    }
  }
  return { ok: true };
}

export function cookDish(ctx: SimContext, h: Human, recipeId: CookingRecipeId): boolean {
  const r = COOKING_RECIPES.find((it) => it.id === recipeId);
  if (!r) return false;

  if (!canCook(ctx.state, h)) {
    message(ctx, 'You need an active campfire or a powered stove to cook.', 'warn');
    return false;
  }

  const check = canCookRecipe(h, r);
  if (!check.ok) {
    message(ctx, check.reason!, 'warn');
    return false;
  }

  for (const inp of r.inputs) {
    removeItem(h.inventory.items, inp.itemId, inp.count);
  }
  for (const out of r.outputs) {
    addItem(h.inventory.items, out.itemId, out.count);
  }

  emitSound(ctx, h.actor.pos, 'FIRE', h.actor.id, 6);
  if ('skills' in h && (h as any).skills) {
    grantXp((h as any).skills, 'Farming', r.xp);
  }
  message(ctx, `Cooked a delicious batch of ${r.name}!`, 'good');
  return true;
}
