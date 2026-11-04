import type { GameState, PlayerState } from '../../sim/game_state';
import type { UiCommand } from '../../sim/intent';
import { countOf } from '../../sim/entities/inventory';
import { hasRopeKit, ropeSpot, climbableInReach, ROPE_SHEETS, ROPE_NAILS } from '../../sim/entities/climbing';
import { gutsMasked } from '../../sim/entities/guts';
import { btn } from './item_rows';
import { t } from '../../i18n';

/** Inventory "Escape" row: sheet rope, ladder, washing off guts. Buttons send `esc` actions. */
export function escapeButtons(s: GameState, p: PlayerState): string {
  const b: string[] = [];
  const spot = ropeSpot(s, p);
  const kit = hasRopeKit(p);
  b.push(btn('esc', t('esc.rope', { sheets: ROPE_SHEETS, nails: ROPE_NAILS }), 'TIE', 1, kit && spot.ok,
    !kit ? t('esc.ropeNeeds') : spot.ok ? t('esc.ropeTip') : spot.why));
  if (countOf(p.inventory.items, 'Ladder') > 0) b.push(btn('esc', t('esc.ladder'), 'LADDER', 1, true, t('esc.ladderTip')));
  const near = climbableInReach(s, p);
  if (near?.c.kind === 'LADDER') b.push(btn('esc', t('esc.takeLadder'), 'TAKE_LADDER'));
  if (gutsMasked(p)) b.push(btn('esc', t('esc.wash'), 'WASH', 1, true, t('esc.washTip')));
  return `<h4>${t('esc.title')}</h4><div class="buttons">${b.join('')}</div>`;
}

/** An `esc` button as the sim command it stands for. */
export function escapeCommand(item: string): UiCommand {
  if (item === 'LADDER') return { type: 'PLACE_LADDER' };
  if (item === 'TAKE_LADDER') return { type: 'TAKE_LADDER' };
  if (item === 'WASH') return { type: 'WASH_GUTS' };
  return { type: 'TIE_SHEET_ROPE' };
}
