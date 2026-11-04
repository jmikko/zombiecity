import type { GameState, PlayerState } from '../../sim/game_state';
import type { UiCommand } from '../../sim/intent';
import { countOf } from '../../sim/entities/inventory';
import { hasRopeKit, ropeSpot, climbableInReach, ROPE_SHEETS, ROPE_NAILS } from '../../sim/entities/climbing';
import { gutsMasked } from '../../sim/entities/guts';
import { btn } from './item_rows';

/** Inventory "Escape" row: sheet rope, ladder, washing off guts. Buttons send `esc` actions. */
export function escapeButtons(s: GameState, p: PlayerState): string {
  const b: string[] = [];
  const spot = ropeSpot(s, p);
  const kit = hasRopeKit(p);
  b.push(btn('esc', `Tie sheet rope (${ROPE_SHEETS} ripped sheets + ${ROPE_NAILS} nails, hammer)`, 'TIE', 1, kit && spot.ok,
    !kit ? 'Needs Ripped Sheets, Nails and a Hammer' : spot.ok ? 'Hangs from the faced window down to the ground; zombies can\'t climb it' : spot.why));
  if (countOf(p.inventory.items, 'Ladder') > 0) b.push(btn('esc', 'Lean ladder on wall', 'LADDER', 1, true, 'Face an outside wall under an open window'));
  const near = climbableInReach(s, p);
  if (near?.c.kind === 'LADDER') b.push(btn('esc', 'Take ladder down', 'TAKE_LADDER'));
  if (gutsMasked(p)) b.push(btn('esc', 'Wash off the guts', 'WASH', 1, true, 'Free at a sink or open water, otherwise uses a Water Bottle'));
  return `<h4>Escape</h4><div class="buttons">${b.join('')}</div>`;
}

/** An `esc` button as the sim command it stands for. */
export function escapeCommand(item: string): UiCommand {
  if (item === 'LADDER') return { type: 'PLACE_LADDER' };
  if (item === 'TAKE_LADDER') return { type: 'TAKE_LADDER' };
  if (item === 'WASH') return { type: 'WASH_GUTS' };
  return { type: 'TIE_SHEET_ROPE' };
}
