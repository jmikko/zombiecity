import { ZOMBIE_TYPES, type ZombieType } from '../../data/zombies_registry';
import { ITEMS } from '../../data/items_registry';
import type { ItemDef } from '../../data/item_types';
import { el, esc, setHtml, onAction } from './dom';
import {
  getZombieGuide, searchItems, ITEM_FILTER_LABELS, type ItemFilterGroup,
} from './compendium_data';

export type CompendiumTab = 'ZOMBIES' | 'ITEMS' | 'SURVIVAL';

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
        <button data-action="set-tab" data-tab="ZOMBIES" class="comp-tab-btn ${this.activeTab === 'ZOMBIES' ? 'active' : ''}">🧟 Bestiary (${ZOMBIE_TYPES.length})</button>
        <button data-action="set-tab" data-tab="ITEMS" class="comp-tab-btn ${this.activeTab === 'ITEMS' ? 'active' : ''}">🎒 Item Almanac (${ITEMS.size})</button>
        <button data-action="set-tab" data-tab="SURVIVAL" class="comp-tab-btn ${this.activeTab === 'SURVIVAL' ? 'active' : ''}">📖 Survival Protocols</button>
      </div>`;

    let body = '';
    if (this.activeTab === 'ZOMBIES') body = this.renderZombies();
    else if (this.activeTab === 'ITEMS') body = this.renderItems();
    else body = this.renderSurvival();

    setHtml(this.root, `
      <div class="panel-head comp-head">
        <div class="comp-title">
          <span>📖 Survivor's Field Manual & Almanac</span>
        </div>
        <button data-action="close" class="close-btn" title="Close (U / Esc)">✕</button>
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
            <div class="comp-row-name">${esc(g.def.name)}</div>
            <div class="comp-row-sub dim">${stars} · ${esc(g.threatLabel)}</div>
          </div>
        </div>`;
    }).join('');

    const cur = getZombieGuide(this.selectedZombie);
    const z = cur.def;
    const stars = '★'.repeat(cur.threatRating) + '☆'.repeat(5 - cur.threatRating);
    const speedRating = z.speed > 3 ? '<span class="bad">Lethal (Faster than walk!)</span>' : z.speed > 2 ? '<span class="warnc">Fast Pace</span>' : 'Standard Stride';
    const armorText = z.armor ? Object.entries(z.armor).map(([k, v]) => `${k}: ${Math.round((1 - (v as number)) * 100)}% block`).join(', ') : 'None';

    const detail = `
      <div class="comp-detail-card">
        <div class="comp-detail-header">
          <div class="comp-detail-title">
            <span class="comp-big-icon">${cur.icon}</span>
            <div>
              <h2>${esc(z.name)}</h2>
              <div class="comp-stars">${stars} <span class="badge ${cur.threatRating >= 4 ? 'bad' : cur.threatRating === 3 ? 'warn' : 'good'}">${esc(cur.threatLabel)}</span></div>
            </div>
          </div>
          <div class="comp-role-tag dim">${esc(cur.tacticalRole)}</div>
        </div>

        <div class="comp-stats-grid">
          <div class="comp-stat-box"><span class="dim">Health:</span> <b>${z.hp.toFixed(1)} HP</b></div>
          <div class="comp-stat-box"><span class="dim">Pursuit Speed:</span> <b>${z.speed.toFixed(1)} t/s</b> (${speedRating})</div>
          <div class="comp-stat-box"><span class="dim">Hearing:</span> <b>×${z.hearing.toFixed(2)}</b></div>
          <div class="comp-stat-box"><span class="dim">Day Sight:</span> <b>${z.sightRange} tiles (${z.sightConeDeg}°)</b></div>
          <div class="comp-stat-box"><span class="dim">Attack Interval:</span> <b>${z.attackInterval.toFixed(1)}s</b></div>
          <div class="comp-stat-box"><span class="dim">Knockdown:</span> <b>${z.shovesToKnockdown === 2 ? '⚠️ 2 Shoves Needed' : '1 Shove'}</b></div>
          <div class="comp-stat-box"><span class="dim">Barricade Damage:</span> <b>×${z.barricadeMult.toFixed(1)}</b></div>
          <div class="comp-stat-box"><span class="dim">Natural Armor:</span> <b>${armorText}</b></div>
        </div>

        <div class="comp-section-box">
          <div class="comp-sec-label">PRIMARY THREAT</div>
          <div class="comp-sec-body">${esc(cur.primaryThreat)}</div>
        </div>

        <div class="comp-section-box tactic">
          <div class="comp-sec-label good">SURVIVAL TACTICS</div>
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
      return `<button data-action="set-group" data-group="${g}" class="comp-chip ${active}">${esc(ITEM_FILTER_LABELS[g])}</button>`;
    }).join('');

    const list = items.map((it) => {
      const sel = it.id === this.selectedItemId ? 'active' : '';
      return `
        <div class="comp-item-row ${sel}" data-action="select-item" data-item="${it.id}">
          <div class="comp-row-meta">
            <div class="comp-row-name">${esc(it.name)}</div>
            <div class="comp-row-sub dim">${esc(it.category)} · ${it.weight} kg</div>
          </div>
        </div>`;
    }).join('');

    const cur = ITEMS.get(this.selectedItemId) ?? items[0];
    const detail = cur ? this.renderItemDetail(cur) : '<div class="dim">No matching item found.</div>';

    return `
      <div class="comp-items-wrap">
        <div class="comp-filter-bar">
          <input type="text" class="comp-search-input" placeholder="Search items by name or description..." value="${esc(this.searchQuery)}" />
          <div class="comp-chips">${groups}</div>
        </div>
        <div class="comp-split">
          <div class="comp-list-col">${list || '<div class="dim padding">No items match your search.</div>'}</div>
          <div class="comp-detail-col">${detail}</div>
        </div>
      </div>`;
  }

  private renderItemDetail(item: ItemDef): string {
    const stats: string[] = [];
    stats.push(`<div class="comp-stat-box"><span class="dim">Category:</span> <b>${esc(item.category)}</b></div>`);
    stats.push(`<div class="comp-stat-box"><span class="dim">Weight:</span> <b>${item.weight} kg</b></div>`);
    stats.push(`<div class="comp-stat-box"><span class="dim">Barter Value:</span> <b>$${item.value}</b></div>`);

    if (item.weapon) {
      const w = item.weapon;
      stats.push(`<div class="comp-stat-box"><span class="dim">Weapon Kind:</span> <b>${w.kind}</b></div>`);
      stats.push(`<div class="comp-stat-box"><span class="dim">Base Damage:</span> <b>${w.damage.toFixed(2)}</b></div>`);
      stats.push(`<div class="comp-stat-box"><span class="dim">Reach / Range:</span> <b>${w.range.toFixed(1)} tiles</b></div>`);
      stats.push(`<div class="comp-stat-box"><span class="dim">Swing Time:</span> <b>${w.swingTime.toFixed(2)}s</b></div>`);
      stats.push(`<div class="comp-stat-box"><span class="dim">Knockdown:</span> <b>${Math.round(w.knockdown * 100)}%</b></div>`);
      stats.push(`<div class="comp-stat-box"><span class="dim">Sound Radius:</span> <b>${w.soundRadius} tiles</b></div>`);
      if (w.magazine) stats.push(`<div class="comp-stat-box"><span class="dim">Magazine:</span> <b>${w.magazine} rounds (${w.ammoItem})</b></div>`);
      if (item.maxCondition) stats.push(`<div class="comp-stat-box"><span class="dim">Durability:</span> <b>${item.maxCondition} hits</b></div>`);
    }

    if (item.wear) {
      const ws = item.wear;
      stats.push(`<div class="comp-stat-box"><span class="dim">Worn Slot:</span> <b>${ws.slot}</b></div>`);
      stats.push(`<div class="comp-stat-box"><span class="dim">Bite Defense:</span> <b>${Math.round(ws.bite * 100)}%</b></div>`);
      stats.push(`<div class="comp-stat-box"><span class="dim">Scratch Defense:</span> <b>${Math.round(ws.scratch * 100)}%</b></div>`);
      stats.push(`<div class="comp-stat-box"><span class="dim">Covers:</span> <b>${ws.covers.join(', ')}</b></div>`);
      if (ws.capacity) stats.push(`<div class="comp-stat-box"><span class="dim">Capacity Bonus:</span> <b>+${ws.capacity} kg</b></div>`);
      if (ws.insulation) stats.push(`<div class="comp-stat-box"><span class="dim">Insulation:</span> <b>+${ws.insulation.toFixed(1)}</b></div>`);
      if (ws.waterproof) stats.push(`<div class="comp-stat-box"><span class="dim">Waterproof:</span> <b>Yes</b></div>`);
    }

    if (item.food) {
      const f = item.food;
      stats.push(`<div class="comp-stat-box"><span class="dim">Hunger Relief:</span> <b>${Math.abs(f.hunger)}</b></div>`);
      stats.push(`<div class="comp-stat-box"><span class="dim">Thirst Relief:</span> <b>${f.thirst < 0 ? Math.abs(f.thirst) : `+${f.thirst} (Drying)`}</b></div>`);
      if (item.perishable) stats.push(`<div class="comp-stat-box"><span class="dim">Spoilage:</span> <b>Fresh for ${item.perishable.freshHours}h · Rots in ${item.perishable.rotHours}h</b></div>`);
      if (item.needsOpener) stats.push(`<div class="comp-stat-box warnc"><span class="dim">Opener:</span> <b>Can Opener or Knife Required</b></div>`);
    }

    if (item.medical) stats.push(`<div class="comp-stat-box good"><span class="dim">Medical Role:</span> <b>${esc(item.medical)}</b></div>`);

    return `
      <div class="comp-detail-card">
        <div class="comp-detail-header">
          <h2>${esc(item.name)}</h2>
          <div class="dim small">${esc(item.id)}</div>
        </div>
        <div class="comp-description">${esc(item.description)}</div>
        <div class="comp-stats-grid">${stats.join('')}</div>
      </div>`;
  }

  private renderSurvival(): string {
    return `
      <div class="comp-protocols">
        <div class="protocol-card">
          <h3>⚔️ Tactical Combat & Defense</h3>
          <p><b>Melee:</b> Right Mouse Button enters aim stance (slows pace, narrows view, settles strikes). Left-Click swings. Attacks cost endurance (heavier weapons exhaust faster).</p>
          <p><b>Knockdown & Ground Stomp:</b> Press <kbd>Space</kbd> within 1.25 tiles to shove zombies. When prone, press <kbd>Space</kbd> over their head for a lethal 3.0× Head Stomp.</p>
          <p><b>Gunfire Acoustics:</b> 9mm shots carry 80 tiles; Shotguns carry 120 tiles. Gunfire pulls off-screen hordes to the nearest street within 30 seconds.</p>
        </div>

        <div class="protocol-card">
          <h3>🩹 Field Medicine & Anatomical Trauma</h3>
          <p><b>Neck Bleeds:</b> Neck lacerations drain blood at 1.75 HP/s and bleed out in under 60 seconds without immediate bandaging in the <kbd>H</kbd> menu.</p>
          <p><b>Deep Wounds & Fractures:</b> Deep wounds require a <code>Suture Needle</code> to halt deep hemorrhage. Bone fractures require a <code>Splint</code> to allow sprinting and restore speed.</p>
          <p><b>Bandage Hygiene:</b> Bandages turn dirty after 2 game hours, doubling bleed and slowing recovery. Remove and disinfect to prevent sepsis.</p>
        </div>

        <div class="protocol-card">
          <h3>👣 Acoustics, Stealth & Fortification</h3>
          <p><b>Sound Radii:</b> Sneak: 2 tiles · Walk: 5 tiles · Sprint: 12 tiles · Window Smash: 25 tiles · Barricade Hammering: 18 tiles.</p>
          <p><b>Barricades (<kbd>B</kbd>):</b> Hammer + 2 Nails + 1 Plank adds 25 HP per board (up to 4 boards / 100 HP). 2+ boards block zombie vision into the safehouse.</p>
          <p><b>Vehicles:</b> Cars provide mobile shelter, storage, and ramming power. Maintain battery charge and refuel with gasoline cans.</p>
        </div>
      </div>`;
  }
}
