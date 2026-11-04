import type { BodyRegionId, WoundType } from '../../core/types';
import type { SimContext } from '../context';
import { message } from '../context';
import type { Human } from '../game_state';
import { ITEMS, type WearSlot } from '../../data/items_registry';
import { WEAR_SLOTS, type WearStats } from '../../data/item_types';
import { carryModOf } from './body_condition';
import { addItem, addStack, currentWeight, loadSpeedMult, maxCarryWeight, takeItem, type ItemStack } from './inventory';

/** Worn clothing, armour and bags: protection rolls, wear and tear, carry capacity. */

/** Worn gear weighs half as much as carried gear. */
export const WORN_WEIGHT_FACTOR = 0.5;

export function wearStats(itemId: string): WearStats | undefined {
  return ITEMS.get(itemId)?.wear;
}

export function wornCondition(stack: ItemStack): number {
  return stack.condition ?? wearStats(stack.itemId)?.maxCondition ?? 1;
}

/** Put on an item from the inventory; whatever was in that slot goes back to the inventory. */
export function wear(ctx: SimContext, h: Human, itemId: string): boolean {
  const ws = wearStats(itemId);
  if (!ws) return false;
  const taken = takeItem(h.inventory.items, itemId, 1);
  if (!taken) return false;
  const prev = h.worn[ws.slot];
  if (prev) addStack(h.inventory.items, prev);
  h.worn[ws.slot] = taken[0];
  if (h === ctx.state.player) message(ctx, `You put on the ${ITEMS.get(itemId)?.name.toLowerCase()}.`);
  return true;
}

export function unwear(ctx: SimContext, h: Human, slot: WearSlot): boolean {
  const s = h.worn[slot];
  if (!s) return false;
  delete h.worn[slot];
  addStack(h.inventory.items, s);
  if (h === ctx.state.player) message(ctx, `You take off the ${ITEMS.get(s.itemId)?.name.toLowerCase()}.`);
  return true;
}

/** Start someone off wearing a list of items (spawn kits). */
export function dress(h: Human, itemIds: string[]): void {
  for (const id of itemIds) {
    const ws = wearStats(id);
    if (ws) h.worn[ws.slot] = { itemId: id, count: 1 };
  }
}

function blockChance(ws: WearStats, type: WoundType): number {
  switch (type) {
    case 'BITE': return ws.bite;
    case 'SCRATCH':
    case 'LACERATION': return ws.scratch;
    case 'DEEP_WOUND': return ws.bite * 0.6;   // knives and bullets
    case 'FRACTURE': return 0;
  }
}

/**
 * Roll the worn gear covering a region against an incoming wound. Gear loses
 * condition whenever it stops something (more for bites) and falls apart at 0.
 * Returns the name of the item that blocked, or null.
 */
export function rollProtection(ctx: SimContext, h: Human, region: BodyRegionId, type: WoundType): string | null {
  for (const slot of WEAR_SLOTS) {
    const s = h.worn[slot];
    const ws = s ? wearStats(s.itemId) : undefined;
    if (!s || !ws || !ws.covers.includes(region)) continue;
    const cond = wornCondition(s) / ws.maxCondition;
    if (!ctx.state.rng.chance(blockChance(ws, type) * (0.5 + 0.5 * cond))) continue;
    s.condition = wornCondition(s) - ctx.state.rng.int(type === 'BITE' ? 6 : 3, type === 'BITE' ? 12 : 8);
    const name = ITEMS.get(s.itemId)?.name ?? s.itemId;
    if (s.condition <= 0) {
      delete h.worn[slot];
      if (h === ctx.state.player) message(ctx, `Your ${name.toLowerCase()} is torn to shreds!`, 'warn');
    }
    return name;
  }
  return null;
}

export function hasFaceGuard(h: Human): boolean {
  const head = h.worn.HEAD;
  return !!head && !!wearStats(head.itemId)?.faceGuard;
}

export function bagCapacity(h: Human): number {
  const bag = h.worn.BACK;
  return bag ? wearStats(bag.itemId)?.capacity ?? 0 : 0;
}

export function wornWeight(h: Human): number {
  let w = 0;
  for (const slot of WEAR_SLOTS) {
    const s = h.worn[slot];
    if (s) w += (ITEMS.get(s.itemId)?.weight ?? 0) * WORN_WEIGHT_FACTOR;
  }
  return w;
}

export function carriedWeight(h: Human): number {
  return currentWeight(h.inventory) + wornWeight(h);
}

export function carryCapacity(h: Human, strengthLevel: number): number {
  return maxCarryWeight(h.inventory, strengthLevel) + bagCapacity(h) + (h.carryBonus ?? 0) + carryModOf(h);
}

export function humanLoadRatio(h: Human, strengthLevel: number): number {
  return carriedWeight(h) / carryCapacity(h, strengthLevel);
}

/** Movement multiplier from load (1 until full, 0 at 2× capacity). */
export function humanEncumbranceMult(h: Human, strengthLevel: number): number {
  return loadSpeedMult(humanLoadRatio(h, strengthLevel));
}

/** Tear an unworn cloth item into 2-3 Ripped Sheets (dirty bandages). */
export function tearIntoRags(ctx: SimContext, h: Human, itemId: string): boolean {
  if (!wearStats(itemId)?.tearable || !takeItem(h.inventory.items, itemId, 1)) return false;
  const n = ctx.state.rng.int(2, 3);
  addItem(h.inventory.items, 'RippedSheet', n);
  message(ctx, `You tear it into ${n} strips of cloth.`, 'good');
  return true;
}
