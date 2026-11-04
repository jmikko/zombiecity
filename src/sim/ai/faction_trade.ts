import type { SimContext } from '../context';
import type { GameState, NpcState } from '../game_state';
import { addItem, countOf, type ItemStack } from '../entities/inventory';
import { ITEMS } from '../../data/items_registry';
import { factionById, TRADE_STANCE, type FactionKind, type FactionState } from './factions';

/**
 * Faction traders: what each faction stocks, how often it restocks (every 2 game
 * days, partially, food drawn from the faction's food stock) and how its prices
 * react to your standing with it.
 */

export const RESTOCK_INTERVAL = 2 * 86400;
const RESTOCK_SHARE = 0.5;

/** Target stock per trader (restocks fill part of the gap). */
export const FACTION_SUPPLY: Record<FactionKind, ItemStack[]> = {
  COMMUNE: [
    { itemId: 'Bread', count: 4 }, { itemId: 'Apple', count: 4 }, { itemId: 'Potato', count: 4 }, { itemId: 'Carrot', count: 4 },
    { itemId: 'WaterBottle', count: 4 }, { itemId: 'SeedsPotato', count: 3 }, { itemId: 'SeedsCarrot', count: 3 },
    { itemId: 'Bandage', count: 3 }, { itemId: 'Twine', count: 2 },
  ],
  MILITIA: [
    { itemId: 'Ammo9mm', count: 30 }, { itemId: 'ShotgunShells', count: 12 }, { itemId: 'CannedBeans', count: 4 },
    { itemId: 'Bandage', count: 4 }, { itemId: 'Disinfectant', count: 2 }, { itemId: 'Painkillers', count: 2 },
    { itemId: 'Battery', count: 3 }, { itemId: 'TowStrap', count: 1 }, { itemId: 'Gasoline', count: 2 },
  ],
  RAIDERS: [{ itemId: 'Cigarettes', count: 4 }, { itemId: 'Ammo9mm', count: 12 }, { itemId: 'Chips', count: 4 }],
};

const isFood = (id: string): boolean => {
  const c = ITEMS.get(id)?.category;
  return c === 'FOOD' || c === 'DRINK';
};

/** Fill `share` of the gap between the trader's stock and the faction's target list. */
export function restockTrader(n: NpcState, f: FactionState, share = RESTOCK_SHARE): number {
  let added = 0;
  for (const s of FACTION_SUPPLY[f.kind]) {
    if (!ITEMS.has(s.itemId)) continue;
    const gap = s.count - countOf(n.inventory.items, s.itemId);
    if (gap <= 0) continue;
    let k = Math.ceil(gap * share);
    if (isFood(s.itemId)) {
      k = Math.min(k, Math.floor(f.foodStock * 2));
      if (k <= 0) continue;
      f.foodStock = Math.max(0, f.foodStock - k / 2);
    }
    addItem(n.inventory.items, s.itemId, k);
    added += k;
  }
  return added;
}

/** Every 2 game days each living faction trader restocks from its faction's supply. */
export function restockFactionTraders(ctx: SimContext): void {
  const s = ctx.state;
  if (!s.factions) return;
  const now = s.clock.totalSeconds;
  for (const f of s.factions) {
    if (!f.garrisoned || !f.base || f.restockAt === undefined || now < f.restockAt) continue;
    f.restockAt = now + RESTOCK_INTERVAL;
    const parked = s.stream ? Object.values(s.stream.frozen).flatMap((c) => c.npcs) : [];
    for (const n of [...s.npcs, ...parked]) {
      if (n.factionId === f.id && n.archetype === 'FRIENDLY_TRADER' && !n.actor.dead && !n.companion) restockTrader(n, f);
    }
  }
}

/** Price multiplier from stance: allies get discounts, the barely tolerated pay extra. */
export function stancePriceFactor(stance: number): number {
  return Math.max(0.7, Math.min(1.6, 1 - stance / 200));
}

/** Stance of the NPC's faction toward the player (undefined for loners). */
export function npcStance(state: GameState, npc: NpcState): number | undefined {
  return factionById(state, npc.factionId)?.stance;
}

/** Faction members only deal with you once you are on neutral terms or better. */
export function factionAllowsTrade(state: GameState, npc: NpcState): boolean {
  const st = npcStance(state, npc);
  return st === undefined || st >= TRADE_STANCE;
}
