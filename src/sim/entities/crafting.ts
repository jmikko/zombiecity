import type { SimContext } from '../context';
import { message } from '../context';
import type { Human } from '../game_state';
import { addItem, countOf, removeItem, type ItemStack } from './inventory';
import { ITEMS } from '../../data/items_registry';

/** Simple instant recipes (crates and barricades have their own timed actions). */
export interface Recipe { id: 'MOLOTOV'; name: string; inputs: ItemStack[]; output: ItemStack; }

export const RECIPES: readonly Recipe[] = [
  {
    id: 'MOLOTOV', name: 'Molotov Cocktail',
    inputs: [{ itemId: 'EmptyBottle', count: 1 }, { itemId: 'Gasoline', count: 1 }, { itemId: 'RippedSheet', count: 1 }],
    output: { itemId: 'Molotov', count: 1 },
  },
];

export function canCraft(h: Human, r: Recipe): boolean {
  return r.inputs.every((i) => countOf(h.inventory.items, i.itemId) >= i.count);
}

export function craft(ctx: SimContext, h: Human, id: Recipe['id']): boolean {
  const r = RECIPES.find((it) => it.id === id);
  if (!r) return false;
  if (!canCraft(h, r)) {
    message(ctx, `Missing ingredients: ${r.inputs.map((i) => `${i.count} ${ITEMS.get(i.itemId)?.name}`).join(', ')}.`, 'warn');
    return false;
  }
  for (const i of r.inputs) removeItem(h.inventory.items, i.itemId, i.count);
  addItem(h.inventory.items, r.output.itemId, r.output.count);
  message(ctx, `Crafted: ${r.name}.`, 'good');
  return true;
}
