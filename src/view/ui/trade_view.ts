import type { CompanionOrder, GameState, NpcState } from '../../sim/game_state';
import { stacksValue, type ItemStack } from '../../sim/entities/inventory';
import { quoteTrade } from '../../sim/ai/npc_trade';
import { npcStance } from '../../sim/ai/faction_trade';
import { factionButtons } from './faction_view';
import { canRecruit, RECRUIT_GIFT_VALUE } from '../../sim/ai/npc_companion';
import { esc } from './dom';
import { btn, rows } from './item_rows';

const ORDERS: [CompanionOrder, string, string][] = [
  ['FOLLOW', 'Follow me', 'Stays close and fights zombies near you'],
  ['STAY', 'Hold this spot', 'Waits where they stand now'],
  ['GUARD_AREA', 'Guard here', 'Guards the spot where you stand: fights anything within 6 tiles and comes back'],
  ['WATCH', 'Keep watch', 'Stays put and shakes you awake when zombies come within 12 tiles while you sleep'],
  ['CARRY', 'Carry packs', 'Follows you and carries the heavy gear: +15 kg carry capacity for you'],
  ['LOOT_BUILDING', 'Stash in crate', 'Walks to the nearest crate and empties their pack into it (give them items with Swap)'],
];

/** Barter / recruitment / companion-orders view (HTML string). */
export function renderTrade(state: GameState, npc: NpcState, give: ItemStack[], take: ItemStack[], head: string,
  order: (items: readonly ItemStack[]) => ItemStack[] = (items) => items.slice()): string {
  const p = state.player;
  const now = state.clock.totalSeconds;
  const q = quoteTrade(npc, give, take, npcStance(state, npc));
  const recruitable = canRecruit(state, npc);
  const title = npc.companion ? `${esc(npc.name)} <span class="good">(companion)</span>` : esc(npc.name);
  const extra: string[] = factionButtons(state, npc);
  if (recruitable) {
    const gift = stacksValue(give);
    extra.push(btn('recruit', `Recruit (gift value ${gift.toFixed(0)} / ${RECRUIT_GIFT_VALUE})`, '', 1, gift >= RECRUIT_GIFT_VALUE && take.length === 0,
      'Offer gifts (food, medicine, weapons) and ask them to join you'));
  }
  if (npc.companion) {
    for (const [order, label, title] of ORDERS) {
      extra.push(btn('order', npc.order === order ? `<b>${label}</b>` : label, order, 1, true, title));
    }
  }
  const tradeLabel = npc.companion ? 'Swap items' : 'Propose trade';
  return `${head}
    <div class="cols">
      <div class="col" data-drop="inv"><h3>You</h3>${rows(order(p.inventory.items), now, p, (st) => btn('offer', 'Offer', st.itemId), 'inv')}</div>
      <div class="col" data-drop="npc"><h3>${title}</h3>${rows(order(npc.inventory.items), now, p, (st) => btn('want', 'Want', st.itemId), 'npc')}</div>
    </div>
    <div class="cols trade">
      <div class="col" data-drop="offer"><h4>Your offer (value ${stacksValue(give).toFixed(0)})</h4>${rows(give, now, p, (st) => btn('unoffer', '−', st.itemId), 'offer', 'Drag your items here')}</div>
      <div class="col" data-drop="want"><h4>Their goods (value ${stacksValue(take).toFixed(0)}, asks ${q.required.toFixed(0)})</h4>${rows(take, now, p, (st) => btn('unwant', '−', st.itemId), 'want', 'Drag their items here')}</div>
    </div>
    <div class="buttons">${btn('trade', tradeLabel, '', 1, q.ok)}${extra.join('')}</div>`;
}
