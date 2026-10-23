import type { SimContext } from '../context';
import { message } from '../context';
import type { Human } from '../game_state';
import { ITEMS } from '../../data/items_registry';
import { countOf, removeItem, type ItemStack } from './inventory';

/** Melee weapon durability: wear on hits, breakage, and repair with tape/glue. */

/** Condition fraction at which the player is warned that the held weapon is wearing out. */
export const WORN_WARNING = 0.25;

export function maxConditionOf(itemId: string): number | undefined {
  return ITEMS.get(itemId)?.maxCondition;
}

export function conditionOf(stack: ItemStack): number {
  return stack.condition ?? maxConditionOf(stack.itemId) ?? 1;
}

/** The inventory stack that is the held weapon (the first one of that item). */
export function equippedStack(h: Human): ItemStack | undefined {
  return h.equipped ? h.inventory.items.find((s) => s.itemId === h.equipped) : undefined;
}

/** A successful melee swing wears the held weapon down by one point. */
export function wearWeapon(ctx: SimContext, h: Human): void {
  const s = equippedStack(h);
  if (!s || maxConditionOf(s.itemId) === undefined) return;
  const max = maxConditionOf(s.itemId) as number;
  const before = conditionOf(s);
  s.condition = before - 1;
  const name = ITEMS.get(s.itemId)?.name ?? s.itemId;
  if (s.condition > 0) {
    if (h === ctx.state.player && before / max > WORN_WARNING && s.condition / max <= WORN_WARNING) {
      message(ctx, `Your ${name.toLowerCase()} is badly worn. Repair it with duct tape or wood glue.`, 'warn');
    }
    return;
  }
  h.inventory.items.splice(h.inventory.items.indexOf(s), 1);
  if (countOf(h.inventory.items, s.itemId) === 0) h.equipped = null;
  if (h === ctx.state.player) message(ctx, `Your ${name.toLowerCase()} breaks!`, 'danger');
}

/** Use Duct Tape / Wood Glue on the held weapon. */
export function repairWeapon(ctx: SimContext, h: Human, repairItemId: string): boolean {
  const fix = ITEMS.get(repairItemId)?.repair;
  const s = equippedStack(h);
  const max = s ? maxConditionOf(s.itemId) : undefined;
  if (!fix || !s || max === undefined) {
    message(ctx, 'Hold the melee weapon you want to repair.', 'warn');
    return false;
  }
  if (conditionOf(s) >= max) {
    message(ctx, 'It is already in perfect shape.', 'info');
    return false;
  }
  if (!removeItem(h.inventory.items, repairItemId, 1)) return false;
  s.condition = Math.min(max, conditionOf(s) + Math.round(max * fix));
  message(ctx, `Repaired: ${Math.round((s.condition / max) * 100)}% condition.`, 'good');
  return true;
}
