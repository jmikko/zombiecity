import type { Vec3 } from '../../core/types';
import type { SimContext } from '../context';
import { message } from '../context';
import type { CompanionOrder, GameState, Human, NpcState } from '../game_state';
import { countOf, stacksValue, transferItem, type ItemStack } from '../entities/inventory';
import { canTrade } from './npc_trade';
import { dist } from '../../core/vec';

/** Recruitable companions and raider gangs that share sightings. */

export const RECRUIT_GIFT_VALUE = 25;
export const MAX_COMPANIONS = 2;
export const GANG_ALERT_RADIUS = 30;

export function companions(state: GameState): NpcState[] {
  return state.npcs.filter((n) => n.companion && !n.actor.dead);
}

export function canRecruit(state: GameState, n: NpcState): boolean {
  return n.archetype === 'CAUTIOUS_NEUTRAL' && !n.companion && !n.hostile && canTrade(state, n) &&
    companions(state).length < MAX_COMPANIONS;
}

/** A gift worth at least RECRUIT_GIFT_VALUE convinces a cautious survivor to join you. */
export function recruit(ctx: SimContext, npcId: number, gift: ItemStack[]): boolean {
  const s = ctx.state;
  const n = s.npcs.find((it) => it.actor.id === npcId);
  if (!n || !canRecruit(s, n)) {
    message(ctx, 'They are not interested in joining you.', 'warn');
    return false;
  }
  const owns = gift.every((g) => countOf(s.player.inventory.items, g.itemId) >= g.count);
  if (!owns || stacksValue(gift) < RECRUIT_GIFT_VALUE) {
    message(ctx, `${n.name}: "Show me you're worth it." (gift value ${stacksValue(gift).toFixed(0)} / ${RECRUIT_GIFT_VALUE})`, 'warn');
    return false;
  }
  for (const g of gift) transferItem(s.player.inventory.items, n.inventory.items, g.itemId, g.count);
  n.companion = true;
  n.order = 'FOLLOW';
  n.brain.mode = 'FOLLOW';
  n.brain.path = [];
  ctx.bus.emit('NPC_STATE', { npcId: n.actor.id, mode: 'FOLLOW' });
  message(ctx, `${n.name} joins you. "Lead the way."`, 'good');
  return true;
}

export function orderCompanion(ctx: SimContext, npcId: number, order: CompanionOrder): void {
  const n = ctx.state.npcs.find((it) => it.actor.id === npcId && it.companion);
  if (!n) return;
  n.order = order;
  if (order === 'STAY') n.home = { x: n.actor.pos.x, y: n.actor.pos.y, z: n.actor.level };
  message(ctx, `${n.name}: ${order === 'STAY' ? '"I\'ll hold here."' : '"Right behind you."'}`);
}

/** Humans a raider will attack: the player and their companions. */
export function raiderTargets(state: GameState): Human[] {
  const out: Human[] = [];
  if (!state.player.actor.dead) out.push(state.player);
  out.push(...companions(state));
  return out;
}

/** A raider who spots a target calls it out to its gang. */
export function alertGang(ctx: SimContext, n: NpcState, at: Vec3): void {
  if (n.groupId === 0) return;
  for (const m of ctx.state.npcs) {
    if (m === n || m.actor.dead || m.groupId !== n.groupId || m.brain.mode === 'HOSTILE') continue;
    if (dist(m.actor.pos.x, m.actor.pos.y, n.actor.pos.x, n.actor.pos.y) > GANG_ALERT_RADIUS) continue;
    m.alert = { ...at };
  }
}
