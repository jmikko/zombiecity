import { ITEMS } from '../../data/items_registry';
import type { WearSlot } from '../../data/item_types';
import type { PlayerState } from '../../sim/game_state';
import type { UiCommand } from '../../sim/intent';
import type { ItemStack } from '../../sim/entities/inventory';
import { ITEM_GROUPS, itemGroup } from '../../sim/entities/inventory_commands';
import type { InvSortKey } from '../prefs';
import { itemName } from '../../i18n';

/**
 * PURE inventory-list logic for the I panel (no DOM): sorting, text filter,
 * the double-click / hotbar primary action and the drag-and-drop → command plan.
 */

export const SORT_LABELS: Record<InvSortKey, string> = {
  none: 'As picked up', name: 'Name', category: 'Category', weight: 'Weight', value: 'Value', freshness: 'Freshness',
};

const nameOf = (id: string): string => itemName(id);

/** Game hours until the stack rots (negative once rotten); Infinity when it never spoils. */
function hoursToRot(s: ItemStack, now: number): number {
  const p = ITEMS.get(s.itemId)?.perishable;
  return p ? p.rotHours - (now - (s.bornAt ?? 0)) / 3600 : Infinity;
}

/** A sorted copy (stable; ties keep their original order). */
export function sortStacks(items: readonly ItemStack[], key: InvSortKey, now: number): ItemStack[] {
  const out = items.slice();
  const byName = (a: ItemStack, b: ItemStack): number => nameOf(a.itemId).localeCompare(nameOf(b.itemId));
  const unit = (s: ItemStack, f: 'weight' | 'value'): number => (ITEMS.get(s.itemId)?.[f] ?? 0) * s.count;
  switch (key) {
    case 'name': return out.sort(byName);
    case 'category': return out.sort((a, b) => ITEM_GROUPS.indexOf(itemGroup(a.itemId)) - ITEM_GROUPS.indexOf(itemGroup(b.itemId)) || byName(a, b));
    case 'weight': return out.sort((a, b) => unit(b, 'weight') - unit(a, 'weight') || byName(a, b));
    case 'value': return out.sort((a, b) => unit(b, 'value') - unit(a, 'value') || byName(a, b));
    case 'freshness': return out.sort((a, b) => {
      const ha = hoursToRot(a, now);
      const hb = hoursToRot(b, now);
      return ha === hb ? byName(a, b) : ha === Infinity ? 1 : hb === Infinity ? -1 : ha - hb;
    });
    default: return out;
  }
}

/** Case-insensitive match on the item name, id or group ("food", "ammo" ...). */
export function filterStacks(items: readonly ItemStack[], query: string): ItemStack[] {
  const q = query.trim().toLowerCase();
  if (!q) return items.slice();
  return items.filter((s) => nameOf(s.itemId).toLowerCase().includes(q) || s.itemId.toLowerCase().includes(q)
    || itemGroup(s.itemId).toLowerCase().startsWith(q));
}

export function orderStacks(items: readonly ItemStack[], key: InvSortKey, query: string, now: number): ItemStack[] {
  return sortStacks(filterStacks(items, query), key, now);
}

/** Item ids whose "Use" button does something special (shared with the row buttons). */
export const USE_IDS: readonly string[] = ['Battery', 'Generator', 'EmergencyRadio', 'CopperWire', 'SolarPanel', 'PipeWrench', 'Trowel'];

export function isUsable(itemId: string): boolean {
  const d = ITEMS.get(itemId);
  return !!(d?.food || d?.medical === 'PAINKILLERS' || d?.drug || d?.comfort || d?.repair || d?.stressRelief || USE_IDS.includes(itemId));
}

export interface PanelAction { action: string; item: string; }

/** What double-clicking an inventory row (or pressing its hotbar key) does: equip / wear / read / eat / use. */
export function primaryAction(p: PlayerState, itemId: string): PanelAction | null {
  const d = ITEMS.get(itemId);
  if (!d) return null;
  if (d.weapon || d.throwable) return p.equipped === itemId ? { action: 'equip', item: '' } : { action: 'equip', item: itemId };
  if (d.wear) return { action: 'wear', item: itemId };
  if (d.reading) return { action: 'read', item: itemId };
  if (d.cookInto && !d.food) return { action: 'cook', item: itemId };
  if (isUsable(itemId)) return { action: 'use', item: itemId };
  return null;
}

/** Where a row can be dragged from / dropped onto. */
export type DragZone = 'inv' | 'cont' | 'ground' | 'worn' | 'hotbar' | 'offer' | 'want' | 'npc';

export interface DragPayload { from: DragZone; itemId: string; count: number; slot?: string; }
export interface DropTarget { zone: DragZone; slot?: string; }

/** Sim commands to send plus trade-list edits (view-local offer / want piles). */
export interface DropPlan { cmds: UiCommand[]; give?: number; take?: number; }

/** Turn one drag-and-drop into commands; an empty plan means "not a valid drop". */
export function planDrop(p: PlayerState, d: DragPayload, t: DropTarget, containerId: number | null): DropPlan {
  const none: DropPlan = { cmds: [] };
  const { itemId, count } = d;
  if (d.from === t.zone && (t.zone !== 'hotbar' || d.slot === t.slot)) return none;
  const bar = p.hotbar ?? [];
  if (d.from === 'hotbar') {
    const from = Number(d.slot);
    if (t.zone !== 'hotbar') return { cmds: [{ type: 'SET_HOTBAR', slot: from, itemId: null }] };
    const to = Number(t.slot);
    const there = bar[to] ?? null;
    const cmds: UiCommand[] = [];
    if (there) cmds.push({ type: 'SET_HOTBAR', slot: from, itemId: there });
    cmds.push({ type: 'SET_HOTBAR', slot: to, itemId });
    return { cmds };
  }
  const wearSlot = ITEMS.get(itemId)?.wear?.slot;
  const fitsWorn = t.zone === 'worn' && !!wearSlot && (!t.slot || t.slot === wearSlot);
  const cid = containerId;
  switch (d.from) {
    case 'inv':
      if (t.zone === 'cont' && cid !== null) return { cmds: [{ type: 'PUT', containerId: cid, itemId, count }] };
      if (t.zone === 'ground') return { cmds: [{ type: 'DROP', itemId, count }] };
      if (fitsWorn) return { cmds: [{ type: 'WEAR', itemId }] };
      if (t.zone === 'hotbar') return { cmds: [{ type: 'SET_HOTBAR', slot: Number(t.slot), itemId }] };
      if (t.zone === 'offer') return { cmds: [], give: count };
      return none;
    case 'cont':
      if (cid === null) return none;
      if (t.zone === 'inv') return { cmds: [{ type: 'TAKE', containerId: cid, itemId, count }] };
      if (fitsWorn) return { cmds: [{ type: 'TAKE', containerId: cid, itemId, count: 1 }, { type: 'WEAR', itemId }] };
      if (t.zone === 'hotbar') return { cmds: [{ type: 'TAKE', containerId: cid, itemId, count }, { type: 'SET_HOTBAR', slot: Number(t.slot), itemId }] };
      return none;
    case 'worn': {
      const slot = d.slot as WearSlot;
      if (t.zone === 'inv') return { cmds: [{ type: 'UNWEAR', slot }] };
      if (t.zone === 'cont' && cid !== null) return { cmds: [{ type: 'UNWEAR', slot }, { type: 'PUT', containerId: cid, itemId, count: 1 }] };
      if (t.zone === 'ground') return { cmds: [{ type: 'UNWEAR', slot }, { type: 'DROP', itemId, count: 1 }] };
      return none;
    }
    case 'npc': return t.zone === 'want' ? { cmds: [], take: count } : none;
    case 'offer': return t.zone === 'inv' ? { cmds: [], give: -count } : none;
    case 'want': return t.zone === 'npc' ? { cmds: [], take: -count } : none;
    default: return none;
  }
}

/** Short label for a hotbar slot ("Bandage", "Pistol ..."), at most `max` characters. */
export function shortName(itemId: string, max = 9): string {
  const n = nameOf(itemId);
  return n.length <= max ? n : `${n.slice(0, max - 1)}…`;
}

/** Hotbar slot index 0..8 for a key code ("Digit1" → 0), or -1. */
export function hotbarSlotForKey(code: string): number {
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  return m ? Number(m[1]) - 1 : -1;
}
