import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, NpcArchetype, NpcState } from '../game_state';
import { countOf, stacksValue, transferItem, type ItemStack } from '../entities/inventory';
import { viewLevel } from '../entities/actor';
import { dist } from '../../core/vec';
import { factionAllowsTrade, npcStance, stancePriceFactor } from './faction_trade';
import { adjustFactionStance } from './factions';

/** Value-based barter with non-hostile survivors. */

export const TALK_REACH = 2.5;

/** NPC demands this multiple of the value it gives away. */
export const TRADE_MARKUP: Record<NpcArchetype, number> = {
  FRIENDLY_TRADER: 1.15,
  CAUTIOUS_NEUTRAL: 1.5,
  HOSTILE_RAIDER: Number.POSITIVE_INFINITY,
};

export function canTrade(state: GameState, npc: NpcState): boolean {
  const p = state.player.actor;
  return !npc.actor.dead && !npc.hostile && npc.archetype !== 'HOSTILE_RAIDER' &&
    viewLevel(npc.actor) === viewLevel(p) && dist(p.pos.x, p.pos.y, npc.actor.pos.x, npc.actor.pos.y) <= TALK_REACH &&
    factionAllowsTrade(state, npc);
}

export function nearestTalkableNpc(state: GameState): NpcState | null {
  let best: NpcState | null = null;
  let bestD = Infinity;
  for (const n of state.npcs) {
    if (!canTrade(state, n)) continue;
    const d = dist(state.player.actor.pos.x, state.player.actor.pos.y, n.actor.pos.x, n.actor.pos.y);
    if (d < bestD) { best = n; bestD = d; }
  }
  return best;
}

export function beginTrade(ctx: SimContext, npcId: number): boolean {
  const npc = ctx.state.npcs.find((n) => n.actor.id === npcId);
  if (!npc || !canTrade(ctx.state, npc)) return false;
  npc.brain.mode = 'TRADE';
  npc.brain.timer = 0;
  npc.brain.path = [];
  ctx.bus.emit('NPC_STATE', { npcId, mode: 'TRADE' });
  return true;
}

export function endTrade(ctx: SimContext, npcId: number): void {
  const npc = ctx.state.npcs.find((n) => n.actor.id === npcId);
  if (npc && npc.brain.mode === 'TRADE') {
    npc.brain.mode = 'GUARD';
    ctx.bus.emit('NPC_STATE', { npcId, mode: 'GUARD' });
  }
}

export interface TradeQuote { ok: boolean; giveValue: number; takeValue: number; required: number; }

/** `stance`: the NPC's faction stance toward you (faction traders discount allies, gouge the barely tolerated). */
export function quoteTrade(npc: NpcState, give: ItemStack[], take: ItemStack[], stance?: number): TradeQuote {
  const giveValue = stacksValue(give);
  const takeValue = stacksValue(take);
  const markup = TRADE_MARKUP[npc.archetype] * (stance === undefined ? 1 : stancePriceFactor(stance));
  const required = npc.companion ? 0 : takeValue * markup;
  return { ok: take.length + give.length > 0 && giveValue >= required, giveValue, takeValue, required };
}

function owns(items: readonly ItemStack[], wanted: readonly ItemStack[]): boolean {
  const need = new Map<string, number>();
  for (const s of wanted) need.set(s.itemId, (need.get(s.itemId) ?? 0) + s.count);
  for (const [id, n] of need) if (countOf(items, id) < n) return false;
  return true;
}

/** Swap items if the NPC accepts the offer. */
export function executeTrade(ctx: SimContext, npcId: number, give: ItemStack[], take: ItemStack[]): boolean {
  const npc = ctx.state.npcs.find((n) => n.actor.id === npcId);
  const p = ctx.state.player;
  if (!npc || !canTrade(ctx.state, npc)) return false;
  if (!owns(p.inventory.items, give) || !owns(npc.inventory.items, take)) {
    message(ctx, 'Trade failed: items are missing.', 'warn');
    return false;
  }
  if (give.some((s) => s.itemId === p.equipped)) {
    if (countOf(p.inventory.items, p.equipped as string) <= 1) p.equipped = null;
  }
  const q = quoteTrade(npc, give, take, npcStance(ctx.state, npc));
  if (!q.ok) {
    message(ctx, `${npc.name}: "That's not worth it to me." (offer ${q.giveValue.toFixed(0)}, want ${q.required.toFixed(0)})`, 'warn');
    return false;
  }
  for (const s of give) transferItem(p.inventory.items, npc.inventory.items, s.itemId, s.count);
  for (const s of take) transferItem(npc.inventory.items, p.inventory.items, s.itemId, s.count);
  message(ctx, `${npc.name}: "Pleasure doing business."`, 'good');
  // Fair dealing earns a faction's goodwill (+1 per 20 value given, max +5).
  if (npc.factionId && !npc.companion && q.giveValue >= 20) adjustFactionStance(ctx, npc.factionId, Math.min(5, Math.floor(q.giveValue / 20)), 'Traded fairly.');
  return true;
}
