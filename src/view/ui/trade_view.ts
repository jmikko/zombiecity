import type { CompanionOrder, GameState, NpcState } from '../../sim/game_state';
import { stacksValue, type ItemStack } from '../../sim/entities/inventory';
import { quoteTrade } from '../../sim/ai/npc_trade';
import { npcStance } from '../../sim/ai/faction_trade';
import { factionButtons } from './faction_view';
import { canRecruit, RECRUIT_GIFT_VALUE } from '../../sim/ai/npc_companion';
import { esc } from './dom';
import { btn, rows } from './item_rows';
import { t } from '../../i18n';

const ORDERS: CompanionOrder[] = ['FOLLOW', 'STAY', 'GUARD_AREA', 'WATCH', 'CARRY', 'LOOT_BUILDING'];

/** Barter / recruitment / companion-orders view (HTML string). */
export function renderTrade(state: GameState, npc: NpcState, give: ItemStack[], take: ItemStack[], head: string,
  order: (items: readonly ItemStack[]) => ItemStack[] = (items) => items.slice()): string {
  const p = state.player;
  const now = state.clock.totalSeconds;
  const q = quoteTrade(npc, give, take, npcStance(state, npc));
  const recruitable = canRecruit(state, npc);
  const title = npc.companion ? `${esc(npc.name)} <span class="good">${t('trade.companion')}</span>` : esc(npc.name);
  const extra: string[] = factionButtons(state, npc);
  if (recruitable) {
    const gift = stacksValue(give);
    extra.push(btn('recruit', t('trade.recruit', { gift: gift.toFixed(0), need: RECRUIT_GIFT_VALUE }), '', 1, gift >= RECRUIT_GIFT_VALUE && take.length === 0,
      t('trade.recruitTip')));
  }
  if (npc.companion) {
    for (const order of ORDERS) {
      const label = t(`trade.order.${order}`);
      extra.push(btn('order', npc.order === order ? `<b>${label}</b>` : label, order, 1, true, t(`trade.orderTip.${order}`)));
    }
  }
  const tradeLabel = npc.companion ? t('trade.swap') : t('trade.propose');
  return `${head}
    <div class="cols">
      <div class="col" data-drop="inv"><h3>${t('inv.you')}</h3>${rows(order(p.inventory.items), now, p, (st) => btn('offer', t('trade.offer'), st.itemId), 'inv')}</div>
      <div class="col" data-drop="npc"><h3>${title}</h3>${rows(order(npc.inventory.items), now, p, (st) => btn('want', t('trade.want'), st.itemId), 'npc')}</div>
    </div>
    <div class="cols trade">
      <div class="col" data-drop="offer"><h4>${t('trade.yourOffer', { value: stacksValue(give).toFixed(0) })}</h4>${rows(give, now, p, (st) => btn('unoffer', '−', st.itemId), 'offer', t('trade.dragYours'))}</div>
      <div class="col" data-drop="want"><h4>${t('trade.theirGoods', { value: stacksValue(take).toFixed(0), asks: q.required.toFixed(0) })}</h4>${rows(take, now, p, (st) => btn('unwant', '−', st.itemId), 'want', t('trade.dragTheirs'))}</div>
    </div>
    <div class="buttons">${btn('trade', tradeLabel, '', 1, q.ok)}${extra.join('')}</div>`;
}
