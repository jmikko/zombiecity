import type { BodyRegionId } from '../../core/types';
import type { Human } from '../game_state';
import { ITEMS } from '../../data/items_registry';
import { WEAR_SLOTS, type WearSlot } from '../../data/item_types';
import type { ItemStack } from './inventory';
import { freshness, BLADE_OPENERS, type Freshness } from './food';
import { conditionOf, maxConditionOf, WORN_WARNING } from './item_condition';
import { wearStats, wornCondition } from './wearables';
import { ALARM_DELAY, ALARM_DURATION, FIRECRACKER_DELAY, FIRE_DURATION } from './throwables';

/** Read-only item facts for the UI: spoilage clocks, condition, gear comparison, usage notes. */

export const LOW_CONDITION = WORN_WARNING;
export const CRITICAL_CONDITION = 0.15;
export const SPOIL_SOON_HOURS = 6;

export interface FreshInfo {
  state: Freshness;
  /** Game hours until the next stage (FRESH → STALE → ROTTEN); null once rotten. */
  hoursLeft: number | null;
}

export function freshnessInfo(stack: ItemStack, now: number): FreshInfo | null {
  const p = ITEMS.get(stack.itemId)?.perishable;
  const state = freshness(stack, now);
  if (!p || !state) return null;
  const age = (now - (stack.bornAt ?? 0)) / 3600;
  const hoursLeft = state === 'FRESH' ? p.freshHours - age : state === 'STALE' ? p.rotHours - age : null;
  return { state, hoursLeft };
}

/** Condition 0..1 for items that wear out (weapons, protective clothing); null otherwise. */
export function conditionFraction(stack: ItemStack): number | null {
  const max = maxConditionOf(stack.itemId);
  if (max !== undefined) return conditionOf(stack) / max;
  const ws = wearStats(stack.itemId);
  if (ws && ws.covers.length > 0) return wornCondition(stack) / ws.maxCondition;
  return null;
}

/** Block chances after condition scaling, exactly as the protection roll uses them. */
export function effectiveDefence(stack: ItemStack): { bite: number; scratch: number } | null {
  const ws = wearStats(stack.itemId);
  if (!ws || ws.covers.length === 0) return null;
  const k = 0.5 + 0.5 * (wornCondition(stack) / ws.maxCondition);
  return { bite: ws.bite * k, scratch: ws.scratch * k };
}

/** One number to rank gear in the same slot: bites weigh more, wider coverage counts. */
export function gearScore(stack: ItemStack): number {
  const ws = wearStats(stack.itemId);
  if (!ws) return 0;
  if (ws.capacity) return ws.capacity;
  const d = effectiveDefence(stack);
  return d ? ws.covers.length * (0.6 * d.bite + 0.4 * d.scratch) : 0;
}

export type GearCompare = 'BETTER' | 'WORSE' | 'SAME' | 'EMPTY_SLOT';

/** How an unworn piece compares with what `h` wears in that slot (null if not wearable). */
export function compareToWorn(h: Human, stack: ItemStack): GearCompare | null {
  const ws = wearStats(stack.itemId);
  if (!ws) return null;
  const cur = h.worn[ws.slot];
  if (!cur) return 'EMPTY_SLOT';
  const a = gearScore(stack);
  const b = gearScore(cur);
  return Math.abs(a - b) < 0.005 ? 'SAME' : a > b ? 'BETTER' : 'WORSE';
}

export interface Coverage { slot: WearSlot; stack: ItemStack; bite: number; scratch: number; condition: number; }

/** Worn pieces protecting a body region, in roll order. */
export function regionCoverage(h: Human, region: BodyRegionId): Coverage[] {
  const out: Coverage[] = [];
  for (const slot of WEAR_SLOTS) {
    const s = h.worn[slot];
    const ws = s ? wearStats(s.itemId) : undefined;
    const d = s ? effectiveDefence(s) : null;
    if (!s || !ws || !d || !ws.covers.includes(region)) continue;
    out.push({ slot, stack: s, ...d, condition: wornCondition(s) / ws.maxCondition });
  }
  return out;
}

export type NoteTone = 'info' | 'warn' | 'bad';
export interface ItemNote { text: string; tone: NoteTone; }

function hasOpener(h: Human): boolean {
  return h.inventory.items.some((s) => ITEMS.get(s.itemId)?.opener);
}

/** Short practical hints shown under an item's name. */
export function itemNotes(h: Human, stack: ItemStack): ItemNote[] {
  const d = ITEMS.get(stack.itemId);
  if (!d) return [];
  const notes: ItemNote[] = [];
  if (d.needsOpener && !hasOpener(h)) {
    const blade = h.inventory.items.some((s) => BLADE_OPENERS.includes(s.itemId));
    notes.push(blade ? { text: 'no can opener — a blade works, but may cut you', tone: 'warn' } : { text: 'needs a can opener', tone: 'bad' });
  }
  if (d.cookInto) notes.push({ text: 'raw — cook it on a stove first', tone: 'warn' });
  if (d.throwable) {
    const r = d.throwable.range;
    const what = d.throwable.kind === 'ALARM' ? `rings after ${ALARM_DELAY} s for ${ALARM_DURATION} s`
      : d.throwable.kind === 'FIRECRACKER' ? `bangs after ${FIRECRACKER_DELAY} s — pulls hordes`
        : `3×3 fire for ${FIRE_DURATION * Math.min(2, d.throwable.heat ?? 1)} s${(d.throwable.heat ?? 1) > 1 ? ' · white-hot, melts vehicles' : ''}`;
    notes.push({ text: `throw up to ${r} tiles · ${what}`, tone: 'info' });
  }
  if (d.repair) notes.push({ text: `repairs the held weapon +${Math.round(d.repair * 100)}%`, tone: 'info' });
  const ws = d.wear;
  if (ws) {
    const def = effectiveDefence(stack);
    notes.push({ text: `${ws.slot.toLowerCase()}${def ? ` · bite ${pct(def.bite)} / scratch ${pct(def.scratch)}` : ''}${ws.capacity ? ` · +${ws.capacity} kg` : ''}${ws.faceGuard ? ' · face guard' : ''}`, tone: 'info' });
  }
  const c = conditionFraction(stack);
  if (c !== null && c <= CRITICAL_CONDITION) notes.push({ text: 'about to break', tone: 'bad' });
  return notes;
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}
