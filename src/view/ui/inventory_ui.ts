import type { Simulation } from '../../sim/sim_loop';
import type { UiCommand } from '../../sim/intent';
import { ITEMS } from '../../data/items_registry';
import { currentWeight, maxCarryWeight, stacksValue, addItem, removeItem, countOf, type ItemStack } from '../../sim/entities/inventory';
import { skillLevel } from '../../sim/entities/skills_tracker';
import { containerInReach } from '../../sim/entities/ui_commands';
import { CRATE_PLANKS, CRATE_NAILS } from '../../sim/entities/carpentry';
import { quoteTrade, canTrade } from '../../sim/ai/npc_trade';
import { el, esc, setHtml, onAction } from './dom';

/** I: inventory + container looting; T: NPC barter window. */
export class InventoryUi {
  readonly root: HTMLElement;
  containerId: number | null = null;
  npcId: number | null = null;
  private give: ItemStack[] = [];
  private take: ItemStack[] = [];

  constructor(parent: HTMLElement, private send: (cmd: UiCommand) => void) {
    this.root = el('div', 'panel inv-panel', parent);
    onAction(this.root, (action, d) => this.handle(action, d.item ?? '', Number(d.count ?? 1)));
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  show(containerId: number | null = null): void {
    this.containerId = containerId;
    this.npcId = null;
    this.root.classList.add('open');
  }

  showTrade(npcId: number): void {
    this.npcId = npcId;
    this.containerId = null;
    this.give = [];
    this.take = [];
    this.root.classList.add('open');
    this.send({ type: 'TALK', npcId });
  }

  close(): void {
    if (this.npcId !== null) this.send({ type: 'END_TRADE', npcId: this.npcId });
    this.npcId = null;
    this.containerId = null;
    this.root.classList.remove('open');
  }

  private handle(action: string, item: string, count: number): void {
    const cid = this.containerId;
    switch (action) {
      case 'close': this.close(); return;
      case 'take': if (cid !== null) this.send({ type: 'TAKE', containerId: cid, itemId: item, count }); return;
      case 'put': if (cid !== null) this.send({ type: 'PUT', containerId: cid, itemId: item, count }); return;
      case 'equip': this.send({ type: 'EQUIP', itemId: item || null }); return;
      case 'use': this.send({ type: 'USE', itemId: item }); return;
      case 'drop': this.send({ type: 'DROP', itemId: item, count }); return;
      case 'offer': addItem(this.give, item, 1); return;
      case 'want': addItem(this.take, item, 1); return;
      case 'unoffer': removeItem(this.give, item, 1); return;
      case 'unwant': removeItem(this.take, item, 1); return;
      case 'crate': this.send({ type: 'BUILD_CRATE' }); return;
      case 'trade':
        if (this.npcId !== null) this.send({ type: 'TRADE', npcId: this.npcId, give: this.give, take: this.take });
        this.give = [];
        this.take = [];
    }
  }

  private rows(items: readonly ItemStack[], buttons: (s: ItemStack) => string): string {
    if (items.length === 0) return '<div class="dim">Empty</div>';
    return items.map((s) => {
      const d = ITEMS.get(s.itemId);
      return `<div class="item"><span class="iname" title="${esc(d?.description ?? '')}">${esc(d?.name ?? s.itemId)}${s.count > 1 ? ` ×${s.count}` : ''}</span><span class="iw">${((d?.weight ?? 0) * s.count).toFixed(1)}</span><span class="ib">${buttons(s)}</span></div>`;
    }).join('');
  }

  update(sim: Simulation): void {
    if (!this.open) return;
    const s = sim.state;
    const p = s.player;
    const inv = p.inventory;
    const head = `<div class="panel-head"><span>Inventory — ${currentWeight(inv).toFixed(1)} / ${maxCarryWeight(inv, skillLevel(p.skills, 'Strength')).toFixed(1)} kg</span><button data-action="close">✕</button></div>`;
    const b = (action: string, label: string, item: string, count = 1): string => `<button data-action="${action}" data-item="${esc(item)}" data-count="${count}">${label}</button>`;
    if (this.npcId !== null) {
      const npc = s.npcs.find((n) => n.actor.id === this.npcId);
      if (!npc || !canTrade(s, npc)) { this.close(); return; }
      this.give = this.give.filter((g) => countOf(inv.items, g.itemId) >= g.count);
      this.take = this.take.filter((t) => countOf(npc.inventory.items, t.itemId) >= t.count);
      const q = quoteTrade(npc, this.give, this.take);
      setHtml(this.root, `${head}
        <div class="cols">
          <div class="col"><h3>You</h3>${this.rows(inv.items, (st) => b('offer', 'Offer', st.itemId))}</div>
          <div class="col"><h3>${esc(npc.name)}</h3>${this.rows(npc.inventory.items, (st) => b('want', 'Want', st.itemId))}</div>
        </div>
        <div class="cols trade">
          <div class="col"><h4>Your offer (value ${stacksValue(this.give).toFixed(0)})</h4>${this.rows(this.give, (st) => b('unoffer', '−', st.itemId))}</div>
          <div class="col"><h4>Their goods (value ${stacksValue(this.take).toFixed(0)}, asks ${q.required.toFixed(0)})</h4>${this.rows(this.take, (st) => b('unwant', '−', st.itemId))}</div>
        </div>
        <div class="buttons"><button data-action="trade" ${q.ok ? '' : 'disabled'}>Propose trade</button></div>`);
      return;
    }
    const c = this.containerId !== null ? s.containers.find((it) => it.id === this.containerId) : undefined;
    const reach = c ? containerInReach(p, c) && c.searched : false;
    if (c && !reach) this.containerId = null;
    const mine = this.rows(inv.items, (st) => {
      const d = ITEMS.get(st.itemId);
      const btns: string[] = [];
      if (d?.weapon) btns.push(p.equipped === st.itemId ? b('equip', 'Unequip', '') : b('equip', 'Equip', st.itemId));
      if (d?.food || d?.medical === 'PAINKILLERS' || st.itemId === 'Battery') btns.push(b('use', 'Use', st.itemId));
      if (reach && c) btns.push(b('put', 'Put', st.itemId, st.count));
      else btns.push(b('drop', 'Drop', st.itemId, st.count));
      return btns.join('');
    });
    const theirs = reach && c ? `<div class="col"><h3>${esc(c.name)}</h3>${this.rows(c.items, (st) => b('take', 'Take', st.itemId, st.count))}</div>` : '';
    const canCrate = countOf(inv.items, 'Hammer') > 0 && countOf(inv.items, 'WoodenPlank') >= CRATE_PLANKS && countOf(inv.items, 'Nails') >= CRATE_NAILS;
    const craft = `<div class="buttons"><button data-action="crate" ${canCrate ? '' : 'disabled'} title="Builds on the tile you face">Build crate (Hammer, ${CRATE_PLANKS} planks, ${CRATE_NAILS} nails)</button></div>`;
    setHtml(this.root, `${head}<div class="cols"><div class="col"><h3>You${p.equipped ? ` <span class="dim">(holding ${esc(ITEMS.get(p.equipped)?.name ?? '')})</span>` : ''}</h3>${mine}${craft}</div>${theirs}</div>`);
  }
}
