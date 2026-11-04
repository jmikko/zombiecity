import type { PlayerState } from '../../sim/game_state';
import { countOf, type ItemStack } from '../../sim/entities/inventory';
import { HOTBAR_SLOTS, ITEM_GROUPS, itemGroup, keptByPlayer, type ItemGroup } from '../../sim/entities/inventory_commands';
import { INV_SORT_KEYS, type InvSortKey } from '../prefs';
import { SORT_LABELS, shortName } from './inv_sort';
import { btn } from './item_rows';
import { esc } from './dom';

/** HTML fragments for the inventory panel: weight bar, hotbar strip, take/put-all bar, sort/search toolbar. */

const GROUP_LABEL: Record<ItemGroup, string> = {
  FOOD: 'Food', MEDICAL: 'Medical', AMMO: 'Ammo', WEAPON: 'Weapons', MATERIAL: 'Materials',
  CLOTHING: 'Clothing', LITERATURE: 'Books', MISC: 'Misc',
};

/** Carried weight vs capacity; turns yellow near full and red once overloaded (slower movement). */
export function weightBar(weight: number, cap: number): string {
  const r = cap > 0 ? weight / cap : 0;
  const col = r > 1 ? '#d05040' : r > 0.8 ? '#d0a040' : '#7ac070';
  const pct = Math.min(100, Math.round(r * 100));
  const tip = r > 1 ? 'Overloaded: you move slower (immobile at twice your capacity)' : 'Carried weight / capacity';
  return `<span class="wbar" title="${tip}"><span class="wbar-track"><span style="width:${pct}%;background:${col}"></span></span>` +
    `<span class="${r > 1 ? 'bad' : 'dim'} small">${weight.toFixed(1)} / ${cap.toFixed(1)} kg</span></span>`;
}

/** Slots 1–9: drop targets, draggable, click (or the number key) for the item's primary action. */
export function hotbarStrip(p: PlayerState): string {
  const bar = p.hotbar ?? [];
  const cells: string[] = [];
  for (let i = 0; i < HOTBAR_SLOTS; i++) {
    const id = bar[i] ?? null;
    const n = id ? countOf(p.inventory.items, id) : 0;
    const body = id ? `<span class="hb-name${n ? '' : ' dim'}">${esc(shortName(id))}</span>${n > 1 ? `<span class="hb-n">×${n}</span>` : ''}` : '';
    const drag = id ? ` draggable="true" data-drag="hotbar" data-item="${esc(id)}"` : '';
    const held = id && p.equipped === id ? ' held' : '';
    cells.push(`<div class="hb-slot${held}" data-drop="hotbar" data-slot="${i}"${drag} data-action="hotbar" title="${id ? 'Click or press ' + (i + 1) + ' to use · drag out to clear' : 'Drag an item here'}"><span class="hb-key">${i + 1}</span>${body}</div>`);
  }
  return `<div class="hotbar">${cells.join('')}</div>`;
}

function groupsIn(items: readonly ItemStack[], skip: (id: string) => boolean): ItemGroup[] {
  const present = new Set(items.filter((s) => !skip(s.itemId)).map((s) => itemGroup(s.itemId)));
  return ITEM_GROUPS.filter((g) => present.has(g));
}

/** "Take all" + per-group chips for a container's contents. */
export function takeAllBar(items: readonly ItemStack[]): string {
  if (items.length === 0) return '';
  const chips = groupsIn(items, () => false).map((g) => btn('takeall', GROUP_LABEL[g], g, 1, true, `Take all ${GROUP_LABEL[g].toLowerCase()}`));
  return `<div class="buttons xfer">${btn('takeall', '<b>Take all</b>', '', 1, true, 'Take everything that fits under your carry capacity')}${chips.length > 1 ? chips.join('') : ''}</div>`;
}

/** "Put all" + per-group chips; the held item and hotbar items always stay with you. */
export function putAllBar(p: PlayerState): string {
  const groups = groupsIn(p.inventory.items, (id) => keptByPlayer(p, id));
  if (groups.length === 0) return '';
  const chips = groups.map((g) => btn('putall', GROUP_LABEL[g], g, 1, true, `Put all ${GROUP_LABEL[g].toLowerCase()} here`));
  return `<div class="buttons xfer">${btn('putall', '<b>Put all</b>', '', 1, true, 'Store everything except your held item and hotbar items')}${chips.length > 1 ? chips.join('') : ''}</div>`;
}

/** Static toolbar (rendered once, so typing in the search box keeps focus). */
export function toolbarHtml(sort: InvSortKey): string {
  const opts = INV_SORT_KEYS.map((k) => `<option value="${k}"${k === sort ? ' selected' : ''}>${SORT_LABELS[k]}</option>`).join('');
  return `<label class="small dim">Sort <select name="inv-sort">${opts}</select></label>` +
    '<input type="search" name="inv-filter" placeholder="Search items…" autocomplete="off">' +
    '<span class="small dim inv-tip">Drag rows between lists · Shift-drag: choose amount · Ctrl-drag: one · double-click: use</span>';
}
