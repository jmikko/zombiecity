import type { SimContext } from '../context';
import type { GameState, Human, TimedAction } from '../game_state';
import type { UiCommand } from '../intent';
import type { Interactable } from './interactions';
import { countOf } from './inventory';
import { triggerBuildingAlarm, updateAlarms, panelInReach, startDisarm, finishDisarm, smashCarWindow } from './alarms';
import { startTieRope, finishTieRope, placeLadder, takeLadder, startClimb, finishClimb, climbableInReach, climbLabel } from './climbing';
import { tryHide, leaveHiding, updateHiding, attachHidingHooks, hideSpotInFront } from './hiding';
import { startSmear, finishSmear, washGuts, updateGuts, hasBlade, smearableCorpse } from './guts';

/**
 * Glue for break-in alarms, escape routes, hiding and guts masking: UI command routing,
 * timed-action completion, F-key prompts, per-tick update and bus hooks. Keeps the shared
 * hot files (ui_commands, actions, interactions, sim_loop) down to one-line hooks.
 */

/** Handle an escape command (or USE on a Ladder). Returns false for every other command. */
export function applyEscapeCommand(ctx: SimContext, cmd: UiCommand): boolean {
  const p = ctx.state.player;
  switch (cmd.type) {
    case 'USE': if (cmd.itemId !== 'Ladder') return false; placeLadder(ctx, p); return true;
    case 'PLACE_LADDER': placeLadder(ctx, p); return true;
    case 'TAKE_LADDER': takeLadder(ctx, p); return true;
    case 'TIE_SHEET_ROPE': if (!p.action) startTieRope(ctx, p); return true;
    case 'CLIMB': if (!p.action) startClimb(ctx, p); return true;
    case 'HIDE': if (p.hiding) leaveHiding(ctx, p); else tryHide(ctx, p); return true;
    case 'DISARM_ALARM': if (!p.action) startDisarm(ctx, p); return true;
    case 'SMASH_CAR_WINDOW': {
      const v = ctx.state.vehicles?.find((it) => it.id === cmd.vehicleId);
      if (v) smashCarWindow(ctx, p, v);
      return true;
    }
    case 'SMEAR_GUTS': if (!p.action) startSmear(ctx, p, cmd.zombieId); return true;
    case 'WASH_GUTS': washGuts(ctx, p); return true;
    default: return false;
  }
}

/** Completion of CLIMB / TIE_ROPE / DISARM / SMEAR timed actions (player only). */
export function finishEscapeAction(ctx: SimContext, h: Human, a: TimedAction): void {
  const p = ctx.state.player;
  if (h !== p) return;
  if (a.kind === 'CLIMB') finishClimb(ctx, p, a);
  else if (a.kind === 'TIE_ROPE') finishTieRope(ctx, p, a);
  else if (a.kind === 'DISARM') finishDisarm(ctx, p, a);
  else if (a.kind === 'SMEAR') finishSmear(ctx, p, a);
}

/** F-key prompt overrides: leave hiding, disarm a panel, climb, hide (sneaking), smear guts (sneaking). */
export function escapeInteractable(state: GameState, h: Human, best: Interactable | null): Interactable | null {
  const p = state.player;
  if (h !== p) return best;
  const opt = (label: string, escape: Interactable['escape'], score: number): Interactable => ({ kind: 'ESCAPE', label, score, escape });
  if (p.hiding) return opt('Leave the hiding spot', { type: 'HIDE' }, -9);
  if (panelInReach(state, p)) {
    const tool = countOf(p.inventory.items, 'Screwdriver') > 0;
    return opt(tool ? 'Disarm the alarm panel (screwdriver)' : 'Alarm panel: needs a Screwdriver', { type: 'DISARM_ALARM' }, -5);
  }
  const climb = climbableInReach(state, p);
  if (climb) return opt(climbLabel(climb), { type: 'CLIMB' }, -4);
  if (p.actor.stance !== 'SNEAK') return best;
  if (best?.kind === 'CORPSE' && hasBlade(p) && smearableCorpse(state, p, best.zombieId)) {
    return opt('Smear yourself with its guts (masks you from zombies)', { type: 'SMEAR_GUTS', zombieId: best.zombieId }, best.score);
  }
  const spot = hideSpotInFront(state, p);
  if (spot && (!best || best.kind === 'CONTAINER' || best.kind === 'BED')) return opt(spot.label, { type: 'HIDE' }, best?.score ?? 0);
  return best;
}

export function updateEscapes(ctx: SimContext, dt: number): void {
  updateAlarms(ctx, dt);
  updateHiding(ctx, dt);
  updateGuts(ctx);
}

export function attachEscapes(ctx: SimContext): void {
  ctx.bus.on('EDGE_BROKEN', (e) => {
    if (e.kind === 'WINDOW' || e.kind === 'DOOR') triggerBuildingAlarm(ctx, e.edge);
  });
  attachHidingHooks(ctx);
}
