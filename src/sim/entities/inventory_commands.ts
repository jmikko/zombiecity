import type { SimContext } from '../context';
import { message } from '../context';
import type { PlayerState } from '../game_state';
import { allocId } from '../game_state';
import type { UiCommand } from '../intent';
import { ITEMS } from '../../data/items_registry';
import type { ItemCategory } from '../../data/item_types';
import { addItem, addStack, countOf, transferItem, type Container, type ItemStack } from './inventory';
import { viewLevel } from './actor';
import { dist } from '../../core/vec';
import { settleCold } from './utilities';
import { carriedWeight, carryCapacity } from './wearables';
import { skillLevel } from './skills_tracker';

/** Inventory ↔ container commands: take / put / drop, take-all / put-all, hotbar slots. */

export const CONTAINER_REACH = 2.2;
export const HOTBAR_SLOTS = 9;

/** Coarse item groups for "put all of type here" (and the view's category sort). */
export type ItemGroup = 'FOOD' | 'MEDICAL' | 'AMMO' | 'WEAPON' | 'MATERIAL' | 'CLOTHING' | 'LITERATURE' | 'MISC';
export const ITEM_GROUPS: readonly ItemGroup[] = ['FOOD', 'MEDICAL', 'AMMO', 'WEAPON', 'MATERIAL', 'CLOTHING', 'LITERATURE', 'MISC'];

const GROUP_OF: Record<ItemCategory, ItemGroup> = {
  FOOD: 'FOOD', DRINK: 'FOOD', MEDICAL: 'MEDICAL', AMMO: 'AMMO', WEAPON: 'WEAPON', FIREARM: 'WEAPON', THROWABLE: 'WEAPON',
  MATERIAL: 'MATERIAL', TOOL: 'MATERIAL', CLOTHING: 'CLOTHING', BAG: 'CLOTHING', LITERATURE: 'LITERATURE', MISC: 'MISC',
};

export function itemGroup(itemId: string): ItemGroup {
  const d = ITEMS.get(itemId);
  return d ? GROUP_OF[d.category] : 'MISC';
}

export function containerInReach(p: PlayerState, c: Container): boolean {
  return c.z === viewLevel(p.actor) && dist(p.actor.pos.x, p.actor.pos.y, c.x + 0.5, c.y + 0.5) <= CONTAINER_REACH;
}

/** Unload a firearm's magazine back into the inventory before switching. */
export function unloadFirearm(p: PlayerState): void {
  const ammo = p.equipped ? ITEMS.get(p.equipped)?.weapon?.ammoItem : undefined;
  if (ammo && p.loadedAmmo > 0) addItem(p.inventory.items, ammo, p.loadedAmmo);
  p.loadedAmmo = 0;
}

function groundPile(ctx: SimContext, p: PlayerState): Container {
  const tx = Math.floor(p.actor.pos.x);
  const ty = Math.floor(p.actor.pos.y);
  const z = viewLevel(p.actor);
  let pile = ctx.state.containers.find((c) => c.x === tx && c.y === ty && c.z === z && c.name === 'Ground');
  if (!pile) {
    pile = { id: allocId(ctx.state), x: tx, y: ty, z, name: 'Ground', items: [], searched: true };
    ctx.state.containers.push(pile);
  }
  return pile;
}

/** Drop the held item when the last unit of it leaves the inventory. */
function releaseEquipped(p: PlayerState, itemId: string, count: number): void {
  if (itemId === p.equipped && countOf(p.inventory.items, itemId) <= count) {
    unloadFirearm(p);
    p.equipped = null;
  }
}

function openContainer(ctx: SimContext, p: PlayerState, id: number): Container | null {
  const c = ctx.state.containers.find((it) => it.id === id);
  if (!c || !c.searched || !containerInReach(p, c)) return null;
  settleCold(ctx.state, c);
  return c;
}

/** Items Put-all keeps on the player: the held item and anything on the hotbar. */
export function keptByPlayer(p: PlayerState, itemId: string): boolean {
  return itemId === p.equipped || (p.hotbar ?? []).includes(itemId);
}

/**
 * Take everything (optionally one group) that fits under the carry capacity, in
 * container order; stacks are split when only part fits. Returns units left behind
 * for weight.
 */
export function takeAll(ctx: SimContext, p: PlayerState, c: Container, group?: ItemGroup): number {
  const cap = carryCapacity(p, skillLevel(p.skills, 'Strength'));
  let load = carriedWeight(p);
  let left = 0;
  for (let i = 0; i < c.items.length; i++) {
    const s = c.items[i] as ItemStack;
    if (group && itemGroup(s.itemId) !== group) continue;
    const unit = ITEMS.get(s.itemId)?.weight ?? 0;
    const fit = unit <= 0 ? s.count : Math.max(0, Math.floor((cap - load) / unit + 1e-9));
    const n = Math.min(s.count, fit);
    if (n <= 0) { left += s.count; continue; }
    addStack(p.inventory.items, { ...s, count: n });
    load += unit * n;
    left += s.count - n;
    s.count -= n;
    if (s.count <= 0) { c.items.splice(i, 1); i--; }
  }
  if (left > 0) message(ctx, `Too heavy to carry: left ${left} item${left === 1 ? '' : 's'} behind.`, 'warn');
  return left;
}

/** Put every inventory stack (optionally one group) into the container, except held / hotbar items. */
export function putAll(p: PlayerState, c: Container, group?: ItemGroup): number {
  let moved = 0;
  const inv = p.inventory.items;
  for (let i = 0; i < inv.length; i++) {
    const s = inv[i] as ItemStack;
    if (keptByPlayer(p, s.itemId) || (group && itemGroup(s.itemId) !== group)) continue;
    addStack(c.items, s);
    moved += s.count;
    inv.splice(i, 1);
    i--;
  }
  return moved;
}

/** Put an item id on hotbar slot 0..8 (null clears it); an id lives in one slot only. */
export function setHotbar(p: PlayerState, slot: number, itemId: string | null): void {
  if (!Number.isInteger(slot) || slot < 0 || slot >= HOTBAR_SLOTS) return;
  if (itemId !== null && !ITEMS.has(itemId)) return;
  const bar = p.hotbar ?? [];
  while (bar.length < HOTBAR_SLOTS) bar.push(null);
  if (itemId !== null) for (let i = 0; i < bar.length; i++) if (bar[i] === itemId) bar[i] = null;
  bar[slot] = itemId;
  p.hotbar = bar;
}

/** Handle the inventory command family; false when `cmd` belongs elsewhere. */
export function applyInventoryCommand(ctx: SimContext, p: PlayerState, cmd: UiCommand): boolean {
  switch (cmd.type) {
    case 'TAKE':
    case 'PUT': {
      const c = openContainer(ctx, p, cmd.containerId);
      if (!c) return true;
      if (cmd.type === 'PUT') releaseEquipped(p, cmd.itemId, cmd.count);
      if (cmd.type === 'TAKE') transferItem(c.items, p.inventory.items, cmd.itemId, cmd.count);
      else transferItem(p.inventory.items, c.items, cmd.itemId, cmd.count);
      return true;
    }
    case 'TAKE_ALL': {
      const c = openContainer(ctx, p, cmd.containerId);
      if (c) takeAll(ctx, p, c, cmd.group);
      return true;
    }
    case 'PUT_ALL': {
      const c = openContainer(ctx, p, cmd.containerId);
      if (c) putAll(p, c, cmd.group);
      return true;
    }
    case 'DROP': {
      if (countOf(p.inventory.items, cmd.itemId) < cmd.count) return true;
      releaseEquipped(p, cmd.itemId, cmd.count);
      transferItem(p.inventory.items, groundPile(ctx, p).items, cmd.itemId, cmd.count);
      return true;
    }
    case 'SET_HOTBAR':
      setHotbar(p, cmd.slot, cmd.itemId);
      return true;
    default:
      return false;
  }
}
