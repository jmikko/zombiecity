import { ITEMS, itemDef } from '../../data/items_registry';

/** Weight-based inventories and lootable world containers. */
export interface ItemStack { itemId: string; count: number; }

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

/** Movement multiplier from carried weight (1 until full, down to 0.5). */
export function encumbranceSpeedMult(inv: Inventory, strengthLevel = 0): number {
  const r = loadRatio(inv, strengthLevel);
  return r <= 1 ? 1 : Math.max(0.5, 1 - (r - 1));
}

export function countOf(items: readonly ItemStack[], itemId: string): number {
  let n = 0;
  for (const s of items) if (s.itemId === itemId) n += s.count;
  return n;
}

export function hasItem(items: readonly ItemStack[], itemId: string, count = 1): boolean {
  return countOf(items, itemId) >= count;
}

export function addItem(items: ItemStack[], itemId: string, count = 1): void {
  if (count <= 0) return;
  const def = itemDef(itemId);
  if (def.stackable) {
    const s = items.find((it) => it.itemId === itemId);
    if (s) {
      s.count += count;
      return;
    }
    items.push({ itemId, count });
    return;
  }
  for (let i = 0; i < count; i++) items.push({ itemId, count: 1 });
}

/** Remove `count` units; returns false (and changes nothing) if not enough. */
export function removeItem(items: ItemStack[], itemId: string, count = 1): boolean {
  if (countOf(items, itemId) < count) return false;
  let left = count;
  for (let i = items.length - 1; i >= 0 && left > 0; i--) {
    const s = items[i] as ItemStack;
    if (s.itemId !== itemId) continue;
    const take = Math.min(s.count, left);
    s.count -= take;
    left -= take;
    if (s.count <= 0) items.splice(i, 1);
  }
  return true;
}

export function transferItem(from: ItemStack[], to: ItemStack[], itemId: string, count = 1): boolean {
  if (!removeItem(from, itemId, count)) return false;
  addItem(to, itemId, count);
  return true;
}

/** Total barter value of a list of stacks. */
export function stacksValue(items: readonly ItemStack[]): number {
  let v = 0;
  for (const s of items) v += (ITEMS.get(s.itemId)?.value ?? 0) * s.count;
  return v;
}
