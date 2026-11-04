import { ITEMS, itemDef } from '../../data/items_registry';

/** Weight-based inventories and lootable world containers. */
/**
 * A pile of identical items. Non-stackable items are always count 1 and may
 * carry their own `condition` (durability); perishables carry `bornAt`
 * (game second they were produced; merged stacks keep the oldest).
 */
export interface ItemStack { itemId: string; count: number; condition?: number; bornAt?: number; jammed?: boolean; seed?: number; /* story items: text / stash seed */ }

export interface Inventory {
  items: ItemStack[];
  baseCarryWeight: number;
}

export interface Container {
  id: number;
  x: number;
  y: number;
  z: number;
  name: string;
  items: ItemStack[];
  searched: boolean;
  /** Game second up to which fridge / freezer cooling has been applied. */
  coldAt?: number;
}

export const BASE_CARRY_WEIGHT = 15;
export const STRENGTH_CARRY_PER_LEVEL = 1.5;
export const SCAVENGE_TIME = 2.0;          // sim seconds
export const SCAVENGE_SOUND_RADIUS = 4;

export function createInventory(items: ItemStack[] = [], baseCarryWeight = BASE_CARRY_WEIGHT): Inventory {
  return { items: items.map((s) => ({ ...s })), baseCarryWeight };
}

export function stacksWeight(items: readonly ItemStack[]): number {
  let w = 0;
  for (const s of items) w += (ITEMS.get(s.itemId)?.weight ?? 0) * s.count;
  return w;
}

export function currentWeight(inv: Inventory): number {
  return stacksWeight(inv.items);
}

export function maxCarryWeight(inv: Inventory, strengthLevel = 0): number {
  return inv.baseCarryWeight + strengthLevel * STRENGTH_CARRY_PER_LEVEL;
}

/** Fraction of capacity used (can exceed 1 when overloaded). */
export function loadRatio(inv: Inventory, strengthLevel = 0): number {
  return currentWeight(inv) / maxCarryWeight(inv, strengthLevel);
}

/** Load ratio at which the carrier can no longer move at all. */
export const IMMOBILE_LOAD_RATIO = 2;

/** Movement multiplier for a load ratio: 1 until full, then linearly to 0 at 2× capacity. */
export function loadSpeedMult(r: number): number {
  if (r <= 1) return 1;
  return Math.max(0, 1 - (r - 1) / (IMMOBILE_LOAD_RATIO - 1));
}

/** Movement multiplier from carried weight (1 until full, 0 at 2× capacity). */
export function encumbranceSpeedMult(inv: Inventory, strengthLevel = 0): number {
  return loadSpeedMult(loadRatio(inv, strengthLevel));
}

export function countOf(items: readonly ItemStack[], itemId: string): number {
  let n = 0;
  for (const s of items) if (s.itemId === itemId) n += s.count;
  return n;
}

/** Add a stack (with its condition / age) to a list, merging stackables. */
export function addStack(items: ItemStack[], stack: ItemStack): void {
  if (stack.count <= 0) return;
  const def = itemDef(stack.itemId);
  if (def.stackable) {
    const s = items.find((it) => it.itemId === stack.itemId);
    if (s) {
      s.count += stack.count;
      if (stack.bornAt !== undefined || s.bornAt !== undefined) s.bornAt = Math.min(s.bornAt ?? 0, stack.bornAt ?? 0);
      return;
    }
    items.push({ ...stack });
    return;
  }
  for (let i = 0; i < stack.count; i++) items.push({ ...stack, count: 1 });
}

export function addItem(items: ItemStack[], itemId: string, count = 1, bornAt?: number): void {
  addStack(items, bornAt === undefined ? { itemId, count } : { itemId, count, bornAt });
}

/** Remove `count` units and return them (with their metadata), or null if not enough. */
export function takeItem(items: ItemStack[], itemId: string, count = 1): ItemStack[] | null {
  if (countOf(items, itemId) < count) return null;
  const out: ItemStack[] = [];
  let left = count;
  for (let i = items.length - 1; i >= 0 && left > 0; i--) {
    const s = items[i] as ItemStack;
    if (s.itemId !== itemId) continue;
    const take = Math.min(s.count, left);
    out.push({ ...s, count: take });
    s.count -= take;
    left -= take;
    if (s.count <= 0) items.splice(i, 1);
  }
  return out;
}

/** Remove `count` units; returns false (and changes nothing) if not enough. */
export function removeItem(items: ItemStack[], itemId: string, count = 1): boolean {
  return takeItem(items, itemId, count) !== null;
}

export function transferItem(from: ItemStack[], to: ItemStack[], itemId: string, count = 1): boolean {
  const taken = takeItem(from, itemId, count);
  if (!taken) return false;
  for (const st of taken) addStack(to, st);
  return true;
}

/** Total barter value of a list of stacks. */
export function stacksValue(items: readonly ItemStack[]): number {
  let v = 0;
  for (const s of items) v += (ITEMS.get(s.itemId)?.value ?? 0) * s.count;
  return v;
}
