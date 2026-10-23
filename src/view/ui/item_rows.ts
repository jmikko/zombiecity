import { ITEMS } from '../../data/items_registry';
import { WEAR_SLOTS } from '../../data/item_types';
import type { PlayerState } from '../../sim/game_state';
import type { ItemStack } from '../../sim/entities/inventory';
import { freshness } from '../../sim/entities/food';
import { conditionOf, maxConditionOf } from '../../sim/entities/item_condition';
import { wearStats, wornCondition } from '../../sim/entities/wearables';
import { esc } from './dom';

/** Shared item-row rendering for the inventory, container and trade views. */

export function btn(action: string, label: string, item = '', count = 1, enabled = true, title = ''): string {
  return `<button data-action="${action}" data-item="${esc(item)}" data-count="${count}" ${enabled ? '' : 'disabled'}${title ? ` title="${esc(title)}"` : ''}>${label}</button>`;
}

/** "Name ×3  72%  (stale)" with tooltips. */
export function itemLabel(s: ItemStack, now: number): string {
  const d = ITEMS.get(s.itemId);
  let tag = '';
  const max = maxConditionOf(s.itemId);
  if (max !== undefined) tag += ` <span class="dim">${Math.round((conditionOf(s) / max) * 100)}%</span>`;
  const f = freshness(s, now);
  if (f === 'STALE') tag += ' <span class="warnc">(stale)</span>';
  if (f === 'ROTTEN') tag += ' <span class="bad">(rotten)</span>';
  return `<span class="iname" title="${esc(d?.description ?? '')}">${esc(d?.name ?? s.itemId)}${s.count > 1 ? ` ×${s.count}` : ''}${tag}</span>`;
}

export function rows(items: readonly ItemStack[], now: number, buttons: (s: ItemStack) => string): string {
  if (items.length === 0) return '<div class="dim">Empty</div>';
  return items.map((s) => {
    const d = ITEMS.get(s.itemId);
    return `<div class="item">${itemLabel(s, now)}<span class="iw">${((d?.weight ?? 0) * s.count).toFixed(1)}</span><span class="ib">${buttons(s)}</span></div>`;
  }).join('');
}

export interface ItemContext { reach: boolean; stove: boolean; toilet: boolean; }

/** Buttons for an item in the player's own inventory. */
export function playerItemButtons(p: PlayerState, st: ItemStack, c: ItemContext): string {
  const d = ITEMS.get(st.itemId);
  const out: string[] = [];
  if (d?.weapon || d?.throwable) out.push(p.equipped === st.itemId ? btn('equip', 'Unequip') : btn('equip', d.throwable ? 'Ready' : 'Equip', st.itemId));
  if (d?.wear) out.push(btn('wear', 'Wear', st.itemId));
  if (d?.cookInto) out.push(btn('cook', 'Cook', st.itemId, 1, c.stove, c.stove ? '' : 'Stand by a stove'));
  if (d?.food || d?.medical === 'PAINKILLERS' || st.itemId === 'Battery' || d?.repair) out.push(btn('use', d?.repair ? 'Repair held' : 'Use', st.itemId));
  if (st.itemId === 'EmptyBottle') out.push(btn('fill', 'Fill', st.itemId, 1, c.toilet, c.toilet ? '' : 'Stand by a toilet'));
  if (d?.wear?.tearable) out.push(btn('tear', 'Tear', st.itemId));
  out.push(c.reach ? btn('put', 'Put', st.itemId, st.count) : btn('drop', 'Drop', st.itemId, st.count));
  return out.join('');
}

/** Worn gear with condition and protection summary. */
export function wornSection(p: PlayerState): string {
  const parts: string[] = [];
  for (const slot of WEAR_SLOTS) {
    const s = p.worn[slot];
    if (!s) continue;
    const ws = wearStats(s.itemId);
    const pct = ws ? Math.round((wornCondition(s) / ws.maxCondition) * 100) : 100;
    const def = ws && ws.covers.length ? ` · bite ${Math.round(ws.bite * 100)}% / scratch ${Math.round(ws.scratch * 100)}%` : ws?.capacity ? ` · +${ws.capacity} kg` : '';
    parts.push(`<div class="item"><span class="iname"><span class="dim">${slot.toLowerCase()}</span> ${esc(ITEMS.get(s.itemId)?.name ?? s.itemId)} <span class="dim">${pct}%${def}</span></span><span class="ib">${btn('unwear', 'Take off', slot)}</span></div>`);
  }
  return `<h4>Wearing</h4>${parts.length ? parts.join('') : '<div class="dim">Nothing</div>'}`;
}
