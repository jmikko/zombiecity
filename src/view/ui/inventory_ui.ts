import type { Simulation } from '../../sim/sim_loop';
import type { UiCommand } from '../../sim/intent';
import { addItem, removeItem, countOf, type ItemStack } from '../../sim/entities/inventory';
import { carriedWeight, carryCapacity } from '../../sim/entities/wearables';
import { waterSource } from '../../sim/entities/food';
import { canCook } from '../../sim/entities/utilities';
import { RECIPES, canCraft, modRecipes, type RecipeId } from '../../sim/entities/crafting';
import { furnitureByKey } from '../../data/furniture_registry';
import { RANGED_RECIPES } from '../../sim/entities/ranged_recipes';
import type { WearSlot } from '../../data/item_types';
import type { CompanionOrder } from '../../sim/game_state';
import { renderTrade } from './trade_view';
import { btn, rows, playerItemButtons, wornSection } from './item_rows';
import { skillLevel } from '../../sim/entities/skills_tracker';
import { containerInReach } from '../../sim/entities/ui_commands';
import type { ItemGroup } from '../../sim/entities/inventory_commands';
import { CRATE_PLANKS, CRATE_NAILS } from '../../sim/entities/carpentry';
import { placeWhatForItem, type PlaceWhat } from '../../sim/entities/placement';
import { structureShortfall } from '../../sim/entities/building';
import { STRUCTURES, type StructureId } from '../../data/structures_registry';
import { canTrade } from '../../sim/ai/npc_trade';
import { isVehicleUnlocked } from '../../sim/entities/vehicle';
import { renderVehicle } from './vehicle_view';
import { escapeButtons, escapeCommand } from './escape_view';
import { el, esc, setHtml, onAction } from './dom';
import { INV_SORT_KEYS, savePrefs, type InvSortKey, type Prefs } from '../prefs';
import { orderStacks, planDrop, primaryAction, hotbarSlotForKey, type DragPayload, type DropTarget } from './inv_sort';
import { attachInventoryDrag } from './inv_drag';
import { hotbarStrip, putAllBar, takeAllBar, toolbarHtml, weightBar } from './inv_parts';
import { t, dataText, itemName, structureName, onLocaleChange } from '../../i18n';

/** I: inventory + container looting; T: NPC barter window. Rows drag between lists. */
export class InventoryUi {
  readonly root: HTMLElement;
  containerId: number | null = null;
  npcId: number | null = null;
  private vehicleId: number | null = null;
  private give: ItemStack[] = [];
  private take: ItemStack[] = [];
  private readonly headEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private sim: Simulation | null = null;
  /** Container the player can actually reach right now (drop target for the right column). */
  private reachId: number | null = null;
  private dragging = false;
  private query = '';
  private localSort: InvSortKey = 'none';

  constructor(parent: HTMLElement, private send: (cmd: UiCommand) => void, private onPlace?: (w: PlaceWhat) => void, private prefs?: Prefs) {
    this.root = el('div', 'panel inv-panel', parent);
    this.headEl = el('div', '', this.root);
    const tools = el('div', 'inv-tools', this.root);
    tools.innerHTML = toolbarHtml(this.sort);
    onLocaleChange(() => { tools.innerHTML = toolbarHtml(this.sort); (tools.querySelector('input') as HTMLInputElement).value = this.query; });
    this.bodyEl = el('div', '', this.root);
    onAction(this.root, (action, d) => {
      if (action === 'hotbar') this.useHotbar(Number(d.slot));
      else this.handle(action, d.item ?? '', Number(d.count ?? 1));
    });
    tools.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.name === 'inv-filter') this.query = t.value;
    });
    tools.addEventListener('change', (e) => {
      const t = e.target as HTMLSelectElement;
      if (t.name !== 'inv-sort' || !INV_SORT_KEYS.includes(t.value as InvSortKey)) return;
      this.sort = t.value as InvSortKey;
      t.blur();
    });
    tools.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLElement).blur(); });
    attachInventoryDrag(this.root, {
      setDragging: (on) => { this.dragging = on; },
      drop: (pl, t) => this.drop(pl, t),
      activate: (row) => this.activate(row),
    });
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  private get sort(): InvSortKey {
    return this.prefs?.invSort ?? this.localSort;
  }

  private set sort(k: InvSortKey) {
    this.localSort = k;
    if (this.prefs) { this.prefs.invSort = k; savePrefs(this.prefs); }
  }

  show(containerId: number | null = null): void {
    this.containerId = containerId;
    this.npcId = null;
    this.dragging = false;
    this.root.classList.add('open');
  }

  /** Open on containers the player searches, and on the panel of a vehicle they inspect. */
  bind(sim: Simulation): void {
    this.sim = sim;
    const me = (id: number): boolean => id === sim.state.player.actor.id;
    sim.bus.on('CONTAINER_SEARCHED', (e) => { if (me(e.actorId)) this.show(e.containerId); });
    sim.bus.on('VEHICLE_INSPECT', (e) => {
      const v = sim.state.vehicles?.find((it) => it.id === e.vehicleId);
      if (me(e.actorId) && v) this.show(v.trunkContainerId);
    });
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

  /** Number keys 1–9 use the hotbar item (panel open or not); false when the slot is empty. */
  hotkey(code: string): boolean {
    const slot = hotbarSlotForKey(code);
    if (slot < 0 || !this.sim?.state.player.hotbar?.[slot]) return false;
    this.useHotbar(slot);
    return true;
  }

  private useHotbar(slot: number): void {
    const p = this.sim?.state.player;
    const id = p?.hotbar?.[slot];
    if (!p || !id || countOf(p.inventory.items, id) < 1) return;
    const a = primaryAction(p, id);
    if (a) this.handle(a.action, a.item, 1);
  }

  /** Double-click: the row's natural action. */
  private activate(row: DragPayload): void {
    const p = this.sim?.state.player;
    if (!p) return;
    const { itemId, count } = row;
    switch (row.from) {
      case 'inv': {
        if (this.npcId !== null) { this.handle('offer', itemId, 1); return; }
        const a = primaryAction(p, itemId);
        if (a) this.handle(a.action, a.item, 1);
        return;
      }
      case 'cont': this.handle('take', itemId, count); return;
      case 'worn': this.handle('unwear', row.slot ?? '', 1); return;
      case 'hotbar': this.useHotbar(Number(row.slot)); return;
      case 'npc': this.handle('want', itemId, 1); return;
      case 'offer': this.handle('unoffer', itemId, 1); return;
      case 'want': this.handle('unwant', itemId, 1); return;
      default:
    }
  }

  private drop(pl: DragPayload, t: DropTarget): void {
    const s = this.sim?.state;
    if (!s) return;
    const plan = planDrop(s.player, pl, t, this.reachId);
    for (const cmd of plan.cmds) this.send(cmd);
    const npc = this.npcId !== null ? s.npcs.find((n) => n.actor.id === this.npcId) : undefined;
    if (plan.give) this.adjust(this.give, s.player.inventory.items, pl.itemId, plan.give);
    if (plan.take && npc) this.adjust(this.take, npc.inventory.items, pl.itemId, plan.take);
  }

  /** Add (or remove, n < 0) up to |n| units on a trade pile, never more than the owner has. */
  private adjust(pile: ItemStack[], owner: readonly ItemStack[], itemId: string, n: number): void {
    if (n < 0) { removeItem(pile, itemId, Math.min(-n, countOf(pile, itemId))); return; }
    const room = countOf(owner, itemId) - countOf(pile, itemId);
    if (room > 0) addItem(pile, itemId, Math.min(n, room));
  }

  private handle(action: string, item: string, count: number): void {
    const cid = this.containerId;
    switch (action) {
      case 'close': this.close(); return;
      case 'take': if (cid !== null) this.send({ type: 'TAKE', containerId: cid, itemId: item, count }); return;
      case 'put': if (cid !== null) this.send({ type: 'PUT', containerId: cid, itemId: item, count }); return;
      case 'takeall': if (cid !== null) this.send({ type: 'TAKE_ALL', containerId: cid, ...(item ? { group: item as ItemGroup } : {}) }); return;
      case 'putall': if (cid !== null) this.send({ type: 'PUT_ALL', containerId: cid, ...(item ? { group: item as ItemGroup } : {}) }); return;
      case 'equip': this.send({ type: 'EQUIP', itemId: item || null }); return;
      case 'use': { const w = placeWhatForItem(item); if (w && this.onPlace) this.onPlace(w); else this.send({ type: 'USE', itemId: item }); return; }
      case 'build': this.onPlace?.({ kind: 'STRUCTURE', id: item as StructureId }); return;
      case 'veh': if (this.vehicleId !== null) this.send(vehicleCommand(this.vehicleId, item)); if (item === 'BOARD') this.close(); return;
      case 'read': this.send({ type: 'READ', itemId: item }); return;
      case 'esc': this.send(escapeCommand(item)); return;
      case 'drop': this.send({ type: 'DROP', itemId: item, count }); return;
      case 'offer': addItem(this.give, item, 1); return;
      case 'want': addItem(this.take, item, 1); return;
      case 'unoffer': removeItem(this.give, item, 1); return;
      case 'unwant': removeItem(this.take, item, 1); return;
      case 'crate': if (this.onPlace) this.onPlace({ kind: 'CRATE' }); else this.send({ type: 'BUILD_CRATE' }); return;
      case 'wear': this.send({ type: 'WEAR', itemId: item }); return;
      case 'unwear': this.send({ type: 'UNWEAR', slot: item as WearSlot }); return;
      case 'tear': this.send({ type: 'TEAR', itemId: item }); return;
      case 'cook': this.send({ type: 'COOK', itemId: item }); return;
      case 'fill': this.send({ type: 'FILL_BOTTLES' }); return;
      case 'molotov': this.send({ type: 'CRAFT', recipe: 'MOLOTOV' }); return;
      case 'craft': this.send({ type: 'CRAFT', recipe: item as RecipeId }); return;
      case 'campfire': if (this.onPlace) this.onPlace({ kind: 'CAMPFIRE' }); else this.send({ type: 'CRAFT', recipe: 'CAMPFIRE' }); return;
      case 'fjob': if (this.npcId !== null) this.send({ type: 'FACTION_JOB', npcId: this.npcId }); return;
      case 'frest': this.send({ type: 'FACTION_REST' }); this.close(); return;
      case 'order': if (this.npcId !== null) this.send({ type: 'ORDER', npcId: this.npcId, order: item as CompanionOrder }); return;
      case 'recruit':
        if (this.npcId !== null) this.send({ type: 'RECRUIT', npcId: this.npcId, gift: this.give });
        this.give = [];
        return;
      case 'trade':
        if (this.npcId !== null) this.send({ type: 'TRADE', npcId: this.npcId, give: this.give, take: this.take });
        this.give = [];
        this.take = [];
    }
  }

  update(sim: Simulation): void {
    this.sim = sim;
    if (!this.open || this.dragging) return;
    const s = sim.state;
    const p = s.player;
    const inv = p.inventory;
    const now = s.clock.totalSeconds;
    const str = skillLevel(p.skills, 'Strength');
    const order = (items: readonly ItemStack[]): ItemStack[] => orderStacks(items, this.sort, this.query, now);
    const empty = this.query.trim() ? t('inv.noMatch') : t('inv.empty');
    setHtml(this.headEl, `<div class="panel-head"><span>${t('inv.title')} ${weightBar(carriedWeight(p), carryCapacity(p, str))}</span><button data-action="close">✕</button></div>`);
    if (this.npcId !== null) {
      const npc = s.npcs.find((n) => n.actor.id === this.npcId);
      if (!npc || !canTrade(s, npc)) { this.close(); return; }
      this.reachId = null;
      this.give = this.give.filter((g) => countOf(inv.items, g.itemId) >= g.count);
      this.take = this.take.filter((t) => countOf(npc.inventory.items, t.itemId) >= t.count);
      setHtml(this.bodyEl, renderTrade(s, npc, this.give, this.take, '', order));
      return;
    }
    const c = this.containerId !== null ? s.containers.find((it) => it.id === this.containerId) : undefined;
    const veh = c ? s.vehicles?.find((it) => it.trunkContainerId === c.id) : undefined;
    const nearVeh = !!veh && Math.round(veh.z) === Math.round(p.actor.pos.z) && Math.hypot(veh.x - p.actor.pos.x, veh.y - p.actor.pos.y) <= 3;
    this.vehicleId = nearVeh && veh ? veh.id : null;
    const reach = c ? (veh ? nearVeh && isVehicleUnlocked(p, veh) : containerInReach(p, c) && c.searched) : false;
    if (c && !reach && !nearVeh) this.containerId = null;
    this.reachId = reach && c ? c.id : null;
    const ictx = { reach, stove: canCook(s, p), toilet: !!waterSource(s, p) };
    const mine = rows(order(inv.items), now, p, (st) => playerItemButtons(p, st, ictx), 'inv', empty);
    const items = reach && c ? `${takeAllBar(c.items)}${putAllBar(p)}${rows(order(c.items), now, p, (st) => btn('take', t('inv.take'), st.itemId, st.count), 'cont', empty)}`
      : `<div class="dim">${t('inv.locked')}</div>`;
    const zone = reach ? ' data-drop="cont"' : '';
    const theirs = veh && nearVeh ? `<div class="col"${zone}>${renderVehicle(veh, p, s)}<h4>${t('inv.trunk')}</h4>${items}</div>`
      : reach && c ? `<div class="col"${zone}><h3>${esc(c.name)}</h3>${items}</div>`
      : `<div class="col drop-ground" data-drop="ground"><h3>${t('inv.ground')}</h3><div class="dim">${t('inv.groundHint')}</div></div>`;
    const canCrate = countOf(inv.items, 'Hammer') > 0 && countOf(inv.items, 'WoodenPlank') >= CRATE_PLANKS && countOf(inv.items, 'Nails') >= CRATE_NAILS;
    const molotov = RECIPES.find((r) => r.id === 'MOLOTOV');
    const craft = `<h4>${t('inv.craft')}</h4><div class="buttons">${btn('crate', t('inv.crate', { planks: CRATE_PLANKS, nails: CRATE_NAILS }), '', 1, canCrate, t('inv.pickSpot'))}` +
      `${btn('molotov', t('inv.molotov'), '', 1, !!molotov && canCraft(p, molotov))}` +
      `${btn('campfire', t('inv.campfire'), '', 1, countOf(inv.items, 'Lighter') > 0 && countOf(inv.items, 'WoodenPlank') >= 2, t('inv.pickOutdoors'))}</div>` +
      `<div class="buttons">${[...RANGED_RECIPES, ...modRecipes()].map((r) => btn('craft', esc(dataText('recipes', r.id, 'name', r.name)), r.id, 1, canCraft(p, r), `${r.inputs.map((i) => `${i.count} ${itemName(i.itemId)}`).join(' + ')}${r.bench ? ` · ${t('inv.atBench', { bench: furnitureByKey(r.bench).name.toLowerCase() })}` : ''}`)).join('')}</div>`;
    const holding = p.equipped ? ` <span class="dim">${t('inv.holding', { item: esc(itemName(p.equipped)) })}</span>` : '';
    const build = `<h4>${t('inv.build')}</h4><div class="buttons">${Object.values(STRUCTURES).map((d) => {
      const why = structureShortfall(p, d.id);
      const cost = d.materials.map((m) => `${m.count} ${itemName(m.itemId)}`).join(', ');
      return btn('build', esc(structureName(d.id)), d.id, 1, !why, `${itemName(d.requiresTool)} · ${cost} · ${t('inv.carpentryLevel', { n: d.skillLevel })}${why ? ` — ${why}` : ''}`);
    }).join('')}</div>`;
    setHtml(this.bodyEl, `<div class="cols"><div class="col" data-drop="inv"><h3>${t('inv.you')}${holding}</h3>${hotbarStrip(p)}${mine}${wornSection(p)}${craft}${escapeButtons(s, p)}${build}</div>${theirs}</div>`);
  }
}

/** A vehicle panel button (`veh` action) as the sim command it stands for. */
function vehicleCommand(vehicleId: number, action: string): UiCommand {
  const [kind, part] = action.split(':');
  if (kind === 'BOARD') return { type: 'ENTER_VEHICLE', vehicleId };
  if (kind === 'HOTWIRE') return { type: 'HOTWIRE', vehicleId };
  if (kind === 'SMASH') return { type: 'SMASH_CAR_WINDOW', vehicleId };
  if (kind === 'REFUEL') return { type: 'REFUEL_VEHICLE', vehicleId };
  if (kind === 'SIPHON') return { type: 'SIPHON_FUEL', vehicleId };
  if (kind === 'JUMP') return { type: 'JUMP_START', vehicleId };
  if (kind === 'HITCH') return { type: 'HITCH_TOW', vehicleId };
  if (kind === 'UNHITCH') return { type: 'DETACH_TOW', vehicleId };
  if (kind === 'ARMOR') return { type: 'INSTALL_ARMOR', vehicleId, part: part === 'front' ? 'front' : 'windows' };
  return { type: 'REPAIR_VEHICLE', vehicleId, part: part as 'engine' | 'tires' | 'body' | 'battery' };
}
