import type { GameState, NpcState } from '../../sim/game_state';
import { stacksValue, type ItemStack } from '../../sim/entities/inventory';
import { quoteTrade } from '../../sim/ai/npc_trade';
import { canRecruit, RECRUIT_GIFT_VALUE } from '../../sim/ai/npc_companion';
import { esc } from './dom';
import { btn, rows } from './item_rows';

/** Barter / recruitment / companion-orders view (HTML string). */
export function renderTrade(state: GameState, npc: NpcState, give: ItemStack[], take: ItemStack[], head: string): string {
  const p = state.player;
  const now = state.clock.totalSeconds;
  const q = quoteTrade(npc, give, take);
  const recruitable = canRecruit(state, npc);
  const title = npc.companion ? `${esc(npc.name)} <span class="good">(companion)</span>` : esc(npc.name);
  const extra: string[] = [];
  if (recruitable) {
    const gift = stacksValue(give);
    extra.push(btn('recruit', `Recruit (gift value ${gift.toFixed(0)} / ${RECRUIT_GIFT_VALUE})`, '', 1, gift >= RECRUIT_GIFT_VALUE && take.length === 0,
      'Offer gifts (food, medicine, weapons) and ask them to join you'));
  }
  if (npc.companion) {
    extra.push(btn('order', npc.order === 'FOLLOW' ? '<b>Following</b>' : 'Follow me', 'FOLLOW'));
    extra.push(btn('order', npc.order === 'STAY' ? '<b>Holding</b>' : 'Hold this spot', 'STAY'));
  }
  const tradeLabel = npc.companion ? 'Swap items' : 'Propose trade';
  return `${head}
    <div class="cols">
      <div class="col"><h3>You</h3>${rows(p.inventory.items, now, p, (st) => btn('offer', 'Offer', st.itemId))}</div>
      <div class="col"><h3>${title}</h3>${rows(npc.inventory.items, now, p, (st) => btn('want', 'Want', st.itemId))}</div>
    </div>
    <div class="cols trade">
      <div class="col"><h4>Your offer (value ${stacksValue(give).toFixed(0)})</h4>${rows(give, now, p, (st) => btn('unoffer', '−', st.itemId))}</div>
      <div class="col"><h4>Their goods (value ${stacksValue(take).toFixed(0)}, asks ${q.required.toFixed(0)})</h4>${rows(take, now, p, (st) => btn('unwant', '−', st.itemId))}</div>
    </div>
    <div class="buttons">${btn('trade', tradeLabel, '', 1, q.ok)}${extra.join('')}</div>`;
}
