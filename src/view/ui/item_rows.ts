import { ITEMS } from '../../data/items_registry';
import { WEAR_SLOTS } from '../../data/item_types';
import type { Human, PlayerState } from '../../sim/game_state';
import type { ItemStack } from '../../sim/entities/inventory';
import { wearStats } from '../../sim/entities/wearables';
import {
  freshnessInfo, conditionFraction, compareToWorn, effectiveDefence, itemNotes,
  LOW_CONDITION, SPOIL_SOON_HOURS, type FreshInfo,
} from '../../sim/entities/item_info';
import { esc } from './dom';
import { isUsable, type DragZone } from './inv_sort';

/** Shared item-row rendering for the inventory, container and trade views. */

export function btn(action: string, label: string, item = '', count = 1, enabled = true, title = ''): string {
  return `<button data-action="${action}" data-item="${esc(item)}" data-count="${count}" ${enabled ? '' : 'disabled'}${title ? ` title="${esc(title)}"` : ''}>${label}</button>`;
}

/** Game hours as "40m", "5h" or "3d". */
export function hoursText(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
  return h < 48 ? `${Math.round(h)}h` : `${Math.round(h / 24)}d`;
}

function freshTag(f: FreshInfo): string {
  const left = f.hoursLeft ?? 0;
  if (f.state === 'FRESH') {
    return left <= SPOIL_SOON_HOURS ? `<span class="warnc">stale in ${hoursText(left)}</span>` : `<span class="good">fresh · ${hoursText(left)}</span>`;
  }
  if (f.state === 'STALE') return `<span class="warnc">stale · rots in ${hoursText(left)}</span>`;
  return '<span class="bad">rotten</span>';
}

/** Small coloured bar + percentage for anything that wears out. */
export function conditionBar(frac: number): string {
  const pct = Math.max(0, Math.min(100, Math.round(frac * 100)));
  const cls = frac > 0.6 ? 'good' : frac > LOW_CONDITION ? 'warnc' : 'bad';
  const col = frac > 0.6 ? 'var(--cond-good, #7ac070)' : frac > LOW_CONDITION ? 'var(--cond-warn, #d0a040)' : 'var(--cond-bad, #d05040)';
  return `<span class="cbar"><span class="${cls}" style="width:${pct}%;background-color:${col}"></span></span><span class="${cls} small">${pct}%</span>`;
}

const COMPARE: Record<string, string> = {
  BETTER: '<span class="good" title="Better than what you wear">▲</span>',
  WORSE: '<span class="bad" title="Worse than what you wear">▼</span>',
  SAME: '<span class="dim" title="Same as what you wear">=</span>',
  EMPTY_SLOT: '<span class="good" title="Nothing worn in that slot">▲</span>',
};

/** "Name ×3  [bar] 72%  fresh · 9h" plus a note line, from the viewpoint of `who`. */
export function itemLabel(s: ItemStack, now: number, who: Human): string {
  const d = ITEMS.get(s.itemId);
  const tags: string[] = [];
  const cmp = compareToWorn(who, s);
  if (cmp) tags.push(COMPARE[cmp] as string);
  const cond = conditionFraction(s);
  if (cond !== null) tags.push(conditionBar(cond));
  const f = freshnessInfo(s, now);
  if (f) tags.push(freshTag(f));
  else if (d?.food) tags.push('<span class="dim small">keeps</span>');
  const notes = itemNotes(who, s).map((n) => `<span class="${n.tone === 'bad' ? 'bad' : n.tone === 'warn' ? 'warnc' : 'dim'}">${esc(n.text)}</span>`);
  const name = `${esc(d?.name ?? s.itemId)}${s.count > 1 ? ` ×${s.count}` : ''}`;
  return `<span class="iname" title="${esc(d?.description ?? '')}"><span class="itop">${name} ${tags.join(' ')}</span>${notes.length ? `<span class="inote">${notes.join(' · ')}</span>` : ''}</span>`;
}

/** Item rows; with a drag `zone` each row can be dragged (and double-clicked) from that zone. */
export function rows(items: readonly ItemStack[], now: number, who: Human, buttons: (s: ItemStack) => string, zone?: DragZone, empty = 'Empty'): string {
  if (items.length === 0) return `<div class="dim">${empty}</div>`;
  return items.map((s) => {
    const d = ITEMS.get(s.itemId);
    const drag = zone ? ` draggable="true" data-drag="${zone}" data-item="${esc(s.itemId)}" data-count="${s.count}"` : '';
    return `<div class="item"${drag}>${itemLabel(s, now, who)}<span class="iw" title="Weight (kg)">${((d?.weight ?? 0) * s.count).toFixed(1)}</span><span class="ib">${buttons(s)}</span></div>`;
  }).join('');
}

export interface ItemContext { reach: boolean; stove: boolean; toilet: boolean; }

/** Buttons for an item in the player's own inventory. */
export function playerItemButtons(p: PlayerState, st: ItemStack, c: ItemContext): string {
  const d = ITEMS.get(st.itemId);
  const out: string[] = [];
  if (d?.weapon || d?.throwable) out.push(p.equipped === st.itemId ? btn('equip', 'Unequip') : btn('equip', d.throwable ? 'Ready' : 'Equip', st.itemId));
  if (d?.wear) out.push(btn('wear', 'Wear', st.itemId));
  if (d?.cookInto) out.push(btn('cook', st.itemId === 'TaintedWater' ? 'Boil' : 'Cook', st.itemId, 1, c.stove, c.stove ? '' : 'Stand by a powered stove or a lit campfire'));
  if (d?.reading) out.push(btn('read', 'Read', st.itemId));
  if (isUsable(st.itemId)) {
    const lbl = d?.repair ? 'Repair held' : d?.stressRelief ? 'Smoke' : st.itemId === 'Generator' ? 'Set down'
      : st.itemId === 'EmergencyRadio' ? 'Listen' : st.itemId === 'CopperWire' ? 'Lay wire'
      : st.itemId === 'SolarPanel' ? 'Install solar' : st.itemId === 'PipeWrench' ? 'Plumb sink'
      : st.itemId === 'Trowel' ? 'Till soil' : d?.drug || d?.medical ? 'Take' : 'Use';
    out.push(btn('use', lbl, st.itemId));
  }
  if (st.itemId === 'EmptyBottle') out.push(btn('fill', 'Fill', st.itemId, 1, c.toilet, c.toilet ? '' : 'Stand by a sink, toilet, rain barrel or open water'));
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
    const d = effectiveDefence(s);
    const cond = conditionFraction(s);
    const stats = d ? `bite ${Math.round(d.bite * 100)}% / scratch ${Math.round(d.scratch * 100)}%` : ws?.capacity ? `+${ws.capacity} kg` : '';
    parts.push(`<div class="item" draggable="true" data-drag="worn" data-item="${esc(s.itemId)}" data-slot="${slot}" data-count="1"><span class="iname"><span class="itop"><span class="dim">${slot.toLowerCase()}</span> ${esc(ITEMS.get(s.itemId)?.name ?? s.itemId)} ${cond !== null ? conditionBar(cond) : ''}</span>` +
      `${stats ? `<span class="inote dim">${stats}${ws?.faceGuard ? ' · face guard' : ''}</span>` : ''}</span><span class="ib">${btn('unwear', 'Take off', slot)}</span></div>`);
  }
  const body = parts.length ? parts.join('') : '<div class="dim small">Drag clothing here to wear it.</div>';
  return `<div class="worn-box" data-drop="worn"><div class="worn-title">Worn gear</div>${body}</div>`;
}
