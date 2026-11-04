import type { Simulation } from '../../sim/sim_loop';
import type { UiCommand } from '../../sim/intent';
import { ITEMS } from '../../data/items_registry';
import { addItem, removeItem, countOf, type ItemStack } from '../../sim/entities/inventory';
import { carriedWeight, carryCapacity } from '../../sim/entities/wearables';
import { waterSource } from '../../sim/entities/food';
import { canCook } from '../../sim/entities/utilities';
import { RECIPES, canCraft, type RecipeId } from '../../sim/entities/crafting';
import { RANGED_RECIPES } from '../../sim/entities/ranged_recipes';
import type { WearSlot } from '../../data/item_types';
import type { CompanionOrder } from '../../sim/game_state';
import { renderTrade } from './trade_view';
import { btn, rows, playerItemButtons, wornSection } from './item_rows';
import { skillLevel } from '../../sim/entities/skills_tracker';
import { containerInReach } from '../../sim/entities/ui_commands';
import { CRATE_PLANKS, CRATE_NAILS } from '../../sim/entities/carpentry';
import { placeWhatForItem, type PlaceWhat } from '../../sim/entities/placement';
import { structureShortfall } from '../../sim/entities/building';
import { STRUCTURES, type StructureId } from '../../data/structures_registry';
import { canTrade } from '../../sim/ai/npc_trade';
import { isVehicleUnlocked } from '../../sim/entities/vehicle';
import { renderVehicle } from './vehicle_view';
import { el, esc, setHtml, onAction } from './dom';

/** I: inventory + container looting; T: NPC barter window. */
export class InventoryUi {
  readonly root: HTMLElement;
  containerId: number | null = null;
  npcId: number | null = null;
  private vehicleId: number | null = null;
  private give: ItemStack[] = [];
  private take: ItemStack[] = [];

  constructor(parent: HTMLElement, private send: (cmd: UiCommand) => void, private onPlace?: (w: PlaceWhat) => void) {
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

  /** Open on containers the player searches, and on the panel of a vehicle they inspect. */
  bind(sim: Simulation): void {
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

  private handle(action: string, item: string, count: number): void {
    const cid = this.containerId;
    switch (action) {
      case 'close': this.close(); return;
      case 'take': if (cid !== null) this.send({ type: 'TAKE', containerId: cid, itemId: item, count }); return;
      case 'put': if (cid !== null) this.send({ type: 'PUT', containerId: cid, itemId: item, count }); return;
      case 'equip': this.send({ type: 'EQUIP', itemId: item || null }); return;
      case 'use': { const w = placeWhatForItem(item); if (w && this.onPlace) this.onPlace(w); else this.send({ type: 'USE', itemId: item }); return; }
      case 'build': this.onPlace?.({ kind: 'STRUCTURE', id: item as StructureId }); return;
      case 'veh': if (this.vehicleId !== null) this.send(vehicleCommand(this.vehicleId, item)); if (item === 'BOARD') this.close(); return;
      case 'read': this.send({ type: 'READ', itemId: item }); return;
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
    if (!this.open) return;
    const s = sim.state;
    const p = s.player;
    const inv = p.inventory;
    const now = s.clock.totalSeconds;
    const str = skillLevel(p.skills, 'Strength');
    const head = `<div class="panel-head"><span>Inventory — ${carriedWeight(p).toFixed(1)} / ${carryCapacity(p, str).toFixed(1)} kg</span><button data-action="close">✕</button></div>`;
    if (this.npcId !== null) {
      const npc = s.npcs.find((n) => n.actor.id === this.npcId);
      if (!npc || !canTrade(s, npc)) { this.close(); return; }
      this.give = this.give.filter((g) => countOf(inv.items, g.itemId) >= g.count);
      this.take = this.take.filter((t) => countOf(npc.inventory.items, t.itemId) >= t.count);
      setHtml(this.root, renderTrade(s, npc, this.give, this.take, head));
      return;
    }
    const c = this.containerId !== null ? s.containers.find((it) => it.id === this.containerId) : undefined;
    const veh = c ? s.vehicles?.find((it) => it.trunkContainerId === c.id) : undefined;
    const nearVeh = !!veh && Math.round(veh.z) === Math.round(p.actor.pos.z) && Math.hypot(veh.x - p.actor.pos.x, veh.y - p.actor.pos.y) <= 3;
    this.vehicleId = nearVeh && veh ? veh.id : null;
    const reach = c ? (veh ? nearVeh && isVehicleUnlocked(p, veh) : containerInReach(p, c) && c.searched) : false;
    if (c && !reach && !nearVeh) this.containerId = null;
    const ictx = { reach, stove: canCook(s, p), toilet: !!waterSource(s, p) };
    const mine = rows(inv.items, now, p, (st) => playerItemButtons(p, st, ictx));
    const items = reach && c ? rows(c.items, now, p, (st) => btn('take', 'Take', st.itemId, st.count)) : '<div class="dim">Locked: you need the key or to hotwire it.</div>';
    const theirs = veh && nearVeh ? `<div class="col">${renderVehicle(veh, p)}<h4>Trunk</h4>${items}</div>`
      : reach && c ? `<div class="col"><h3>${esc(c.name)}</h3>${items}</div>` : '';
    const canCrate = countOf(inv.items, 'Hammer') > 0 && countOf(inv.items, 'WoodenPlank') >= CRATE_PLANKS && countOf(inv.items, 'Nails') >= CRATE_NAILS;
    const molotov = RECIPES.find((r) => r.id === 'MOLOTOV');
    const craft = `<h4>Craft</h4><div class="buttons">${btn('crate', `Build crate (Hammer, ${CRATE_PLANKS} planks, ${CRATE_NAILS} nails)`, '', 1, canCrate, 'Pick a spot to build it')}` +
      `${btn('molotov', 'Molotov (bottle + gasoline + rag)', '', 1, !!molotov && canCraft(p, molotov))}` +
      `${btn('campfire', 'Campfire (2 planks + lighter)', '', 1, countOf(inv.items, 'Lighter') > 0 && countOf(inv.items, 'WoodenPlank') >= 2, 'Pick a spot outdoors')}</div>` +
      `<div class="buttons">${RANGED_RECIPES.map((r) => btn('craft', esc(r.name), r.id, 1, canCraft(p, r), `${r.inputs.map((i) => `${i.count} ${ITEMS.get(i.itemId)?.name ?? i.itemId}`).join(' + ')}${r.bench ? ' · at a reloading bench' : ''}`)).join('')}</div>`;
    const holding = p.equipped ? ` <span class="dim">(holding ${esc(ITEMS.get(p.equipped)?.name ?? '')})</span>` : '';
    const build = `<h4>Build</h4><div class="buttons">${Object.values(STRUCTURES).map((d) => {
      const why = structureShortfall(p, d.id);
      const cost = d.materials.map((m) => `${m.count} ${ITEMS.get(m.itemId)?.name ?? m.itemId}`).join(', ');
      return btn('build', esc(d.name), d.id, 1, !why, `${d.requiresTool} · ${cost} · Carpentry ${d.skillLevel}${why ? ` — ${why}` : ''}`);
    }).join('')}</div>`;
    setHtml(this.root, `${head}<div class="cols"><div class="col"><h3>You${holding}</h3>${mine}${wornSection(p)}${craft}${build}</div>${theirs}</div>`);
  }
}

/** A vehicle panel button (`veh` action) as the sim command it stands for. */
function vehicleCommand(vehicleId: number, action: string): UiCommand {
  const [kind, part] = action.split(':');
  if (kind === 'BOARD') return { type: 'ENTER_VEHICLE', vehicleId };
  if (kind === 'HOTWIRE') return { type: 'HOTWIRE', vehicleId };
  if (kind === 'REFUEL') return { type: 'REFUEL_VEHICLE', vehicleId };
  if (kind === 'SIPHON') return { type: 'SIPHON_FUEL', vehicleId };
  if (kind === 'JUMP') return { type: 'JUMP_START', vehicleId };
  if (kind === 'ARMOR') return { type: 'INSTALL_ARMOR', vehicleId, part: part === 'front' ? 'front' : 'windows' };
  return { type: 'REPAIR_VEHICLE', vehicleId, part: part as 'engine' | 'tires' | 'body' | 'battery' };
}

