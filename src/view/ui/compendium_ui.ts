import { ZOMBIE_TYPES, type ZombieType } from '../../data/zombies_registry';
import { ITEMS } from '../../data/items_registry';
import type { ItemDef } from '../../data/item_types';
import { el, esc, setHtml, onAction } from './dom';
import { t, itemName, itemDesc, zombieName } from '../../i18n';
import {
  getZombieGuide, searchItems, ITEM_FILTER_LABELS, type ItemFilterGroup,
} from './compendium_data';

export type CompendiumTab = 'ZOMBIES' | 'ITEMS' | 'SURVIVAL';

/** One "Label: value" box of the guide's stat grids (`value` is trusted HTML). */
const stat = (key: string, value: string, cls = ''): string => `<div class="comp-stat-box${cls}"><span class="dim">${t(key)}:</span> <b>${value}</b></div>`;

export class CompendiumUi {
  readonly root: HTMLElement;
  activeTab: CompendiumTab = 'ZOMBIES';
  selectedZombie: ZombieType = 'SHAMBLER';
  selectedItemId: string = 'BaseballBat';
  itemGroup: ItemFilterGroup = 'ALL';
  searchQuery = '';

  constructor(parent: HTMLElement) {
    this.root = el('div', 'panel compendium-panel', parent);
    onAction(this.root, (action, data) => {
      if (action === 'set-tab') this.activeTab = data.tab as CompendiumTab;
      if (action === 'select-zombie') this.selectedZombie = data.zombie as ZombieType;
      if (action === 'select-item') this.selectedItemId = data.item as string;
      if (action === 'set-group') this.itemGroup = data.group as ItemFilterGroup;
      if (action === 'close') this.toggle(false);
      this.render();
    });

    this.root.addEventListener('input', (e) => {
      const target = e.target as HTMLInputElement;
      if (target?.classList.contains('comp-search-input')) {
        this.searchQuery = target.value;
        this.render();
        const input = this.root.querySelector('.comp-search-input') as HTMLInputElement | null;
        if (input) {
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
        }
      }
    });
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  toggle(force?: boolean): void {
    const next = force ?? !this.open;
    this.root.classList.toggle('open', next);
    if (next) this.render();
  }

  render(): void {
    if (!this.open) return;

    const nav = `
      <div class="comp-nav">
        <button data-action="set-tab" data-tab="ZOMBIES" class="comp-tab-btn ${this.activeTab === 'ZOMBIES' ? 'active' : ''}">🧟 ${t('guide.tab.zombies', { n: ZOMBIE_TYPES.length })}</button>
        <button data-action="set-tab" data-tab="ITEMS" class="comp-tab-btn ${this.activeTab === 'ITEMS' ? 'active' : ''}">🎒 ${t('guide.tab.items', { n: ITEMS.size })}</button>
        <button data-action="set-tab" data-tab="SURVIVAL" class="comp-tab-btn ${this.activeTab === 'SURVIVAL' ? 'active' : ''}">📖 ${t('guide.tab.survival')}</button>
      </div>`;

    let body = '';
    if (this.activeTab === 'ZOMBIES') body = this.renderZombies();
    else if (this.activeTab === 'ITEMS') body = this.renderItems();
    else body = this.renderSurvival();

    setHtml(this.root, `
      <div class="panel-head comp-head">
        <div class="comp-title">
          <span>📖 ${t('guide.title')}</span>
        </div>
        <button data-action="close" class="close-btn" title="${t('guide.closeTip')}">✕</button>
      </div>
      ${nav}
      <div class="comp-body">${body}</div>`);
  }

  private renderZombies(): string {
    const list = ZOMBIE_TYPES.map((type) => {
      const g = getZombieGuide(type);
      const sel = type === this.selectedZombie ? 'active' : '';
      const stars = '★'.repeat(g.threatRating) + '☆'.repeat(5 - g.threatRating);
      return `
        <div class="comp-item-row ${sel}" data-action="select-zombie" data-zombie="${type}">
          <span class="comp-row-icon">${g.icon}</span>
          <div class="comp-row-meta">
            <div class="comp-row-name">${esc(zombieName(type))}</div>
            <div class="comp-row-sub dim">${stars} · ${esc(g.threatLabel)}</div>
          </div>
        </div>`;
    }).join('');

    const cur = getZombieGuide(this.selectedZombie);
    const z = cur.def;
    const stars = '★'.repeat(cur.threatRating) + '☆'.repeat(5 - cur.threatRating);
    const speedRating = z.speed > 3 ? `<span class="bad">${t('guide.speed.lethal')}</span>` : z.speed > 2 ? `<span class="warnc">${t('guide.speed.fast')}</span>` : t('guide.speed.standard');
    const armorText = z.armor ? Object.entries(z.armor).map(([k, v]) => t('guide.armorBlock', { kind: t(`guide.kind.${k}`), pct: Math.round((1 - (v as number)) * 100) })).join(', ') : t('body.none');

    const detail = `
      <div class="comp-detail-card">
        <div class="comp-detail-header">
          <div class="comp-detail-title">
            <span class="comp-big-icon">${cur.icon}</span>
            <div>
              <h2>${esc(zombieName(this.selectedZombie))}</h2>
              <div class="comp-stars">${stars} <span class="badge ${cur.threatRating >= 4 ? 'bad' : cur.threatRating === 3 ? 'warn' : 'good'}">${esc(cur.threatLabel)}</span></div>
            </div>
          </div>
          <div class="comp-role-tag dim">${esc(cur.tacticalRole)}</div>
        </div>

        <div class="comp-stats-grid">
          ${stat('guide.z.health', `${z.hp.toFixed(1)} HP`)}
          ${stat('guide.z.speed', `${z.speed.toFixed(1)} t/s</b> (${speedRating})<b>`)}
          ${stat('guide.z.hearing', `×${z.hearing.toFixed(2)}`)}
          ${stat('guide.z.sight', t('guide.z.sightValue', { range: z.sightRange, cone: z.sightConeDeg }))}
          ${stat('guide.z.attack', `${z.attackInterval.toFixed(1)}s`)}
          ${stat('guide.z.knockdown', z.shovesToKnockdown === 2 ? t('guide.z.twoShoves') : t('guide.z.oneShove'))}
          ${stat('guide.z.barricade', `×${z.barricadeMult.toFixed(1)}`)}
          ${stat('guide.z.armor', armorText)}
        </div>

        <div class="comp-section-box">
          <div class="comp-sec-label">${t('guide.primaryThreat')}</div>
          <div class="comp-sec-body">${esc(cur.primaryThreat)}</div>
        </div>

        <div class="comp-section-box tactic">
          <div class="comp-sec-label good">${t('guide.tactics')}</div>
          <div class="comp-sec-body">${esc(cur.fieldAdvice)}</div>
        </div>
      </div>`;

    return `<div class="comp-split"><div class="comp-list-col">${list}</div><div class="comp-detail-col">${detail}</div></div>`;
  }

  private renderItems(): string {
    const items = searchItems(this.searchQuery, this.itemGroup);
    if (!items.some((i) => i.id === this.selectedItemId) && items.length > 0) {
      this.selectedItemId = (items[0] as ItemDef).id;
    }

    const groups = (Object.keys(ITEM_FILTER_LABELS) as ItemFilterGroup[]).map((g) => {
      const active = g === this.itemGroup ? 'active' : '';
      return `<button data-action="set-group" data-group="${g}" class="comp-chip ${active}">${esc(t(`guide.filter.${g}`))}</button>`;
    }).join('');

    const list = items.map((it) => {
      const sel = it.id === this.selectedItemId ? 'active' : '';
      return `
        <div class="comp-item-row ${sel}" data-action="select-item" data-item="${it.id}">
          <div class="comp-row-meta">
            <div class="comp-row-name">${esc(itemName(it.id))}</div>
            <div class="comp-row-sub dim">${esc(t(`guide.cat.${it.category}`))} · ${it.weight} kg</div>
          </div>
        </div>`;
    }).join('');

    const cur = ITEMS.get(this.selectedItemId) ?? items[0];
    const detail = cur ? this.renderItemDetail(cur) : `<div class="dim">${t('guide.noItem')}</div>`;

    return `
      <div class="comp-items-wrap">
        <div class="comp-filter-bar">
          <input type="text" class="comp-search-input" placeholder="${t('guide.search')}" value="${esc(this.searchQuery)}" />
          <div class="comp-chips">${groups}</div>
        </div>
        <div class="comp-split">
          <div class="comp-list-col">${list || `<div class="dim padding">${t('guide.noMatch')}</div>`}</div>
          <div class="comp-detail-col">${detail}</div>
        </div>
      </div>`;
  }

  private renderItemDetail(item: ItemDef): string {
    const stats: string[] = [stat('guide.i.category', esc(t(`guide.cat.${item.category}`))), stat('guide.i.weight', `${item.weight} kg`), stat('guide.i.value', `$${item.value}`)];
    if (item.weapon) {
      const w = item.weapon;
      stats.push(stat('guide.i.kind', t(`guide.kind.${w.kind}`)), stat('guide.i.damage', w.damage.toFixed(2)), stat('guide.i.range', t('guide.tiles', { n: w.range.toFixed(1) })),
        stat('guide.i.swing', `${w.swingTime.toFixed(2)}s`), stat('guide.i.knockdown', `${Math.round(w.knockdown * 100)}%`), stat('guide.i.sound', t('guide.tiles', { n: w.soundRadius })));
      if (w.magazine) stats.push(stat('guide.i.magazine', t('guide.i.rounds', { n: w.magazine, ammo: esc(itemName(w.ammoItem ?? '')) })));
      if (item.maxCondition) stats.push(stat('guide.i.durability', t('guide.i.hits', { n: item.maxCondition })));
    }
    if (item.wear) {
      const ws = item.wear;
      stats.push(stat('guide.i.slot', t(`slotName.${ws.slot}`)), stat('guide.i.bite', `${Math.round(ws.bite * 100)}%`), stat('guide.i.scratch', `${Math.round(ws.scratch * 100)}%`),
        stat('guide.i.covers', ws.covers.map((r) => t(`body.region.${r}.name`)).join(', ')));
      if (ws.capacity) stats.push(stat('guide.i.capacity', `+${ws.capacity} kg`));
      if (ws.insulation) stats.push(stat('guide.i.insulation', `+${ws.insulation.toFixed(1)}`));
      if (ws.waterproof) stats.push(stat('guide.i.waterproof', t('guide.yes')));
    }
    if (item.food) {
      const f = item.food;
      stats.push(stat('guide.i.hunger', String(Math.abs(f.hunger))), stat('guide.i.thirst', f.thirst < 0 ? String(Math.abs(f.thirst)) : t('guide.i.drying', { n: f.thirst })));
      if (item.perishable) stats.push(stat('guide.i.spoilage', t('guide.i.spoilValue', { fresh: item.perishable.freshHours, rot: item.perishable.rotHours })));
      if (item.needsOpener) stats.push(stat('guide.i.opener', t('guide.i.openerValue'), ' warnc'));
    }
    if (item.medical) stats.push(stat('guide.i.medical', esc(t(`guide.med.${item.medical}`)), ' good'));

    return `
      <div class="comp-detail-card">
        <div class="comp-detail-header">
          <h2>${esc(itemName(item.id))}</h2>
          <div class="dim small">${esc(item.id)}</div>
        </div>
        <div class="comp-description">${esc(itemDesc(item.id))}</div>
        <div class="comp-stats-grid">${stats.join('')}</div>
      </div>`;
  }

  private renderSurvival(): string {
    const card = (k: string, icon: string): string => `<div class="protocol-card"><h3>${icon} ${t(`guide.proto.${k}.title`)}</h3>${t(`guide.proto.${k}.body`)}</div>`;
    return `<div class="comp-protocols">${card('combat', '⚔️')}${card('medicine', '🩹')}${card('stealth', '👣')}</div>`;
  }
}
