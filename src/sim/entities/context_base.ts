import type { Vec2 } from '../../core/types';
import type { GameState } from '../game_state';
import type { UiCommand } from '../intent';
import { dist, normalize } from '../../core/vec';
import { viewLevel } from './actor';
import { findInteractable, INTERACT_REACH, type Interactable } from './interactions';
import { vehicleNear } from './vehicle';

/** Shared contract + helpers for the right-click context actions (see context_actions.ts). */

/** Hotkey intents a context action can press (names match the view's ActionIds). */
export type ContextKey = 'interact' | 'barricade' | 'lock' | 'grab' | 'vehicle';

export type ContextRun =
  | { kind: 'KEY'; key: ContextKey }
  | { kind: 'COMMAND'; command: UiCommand }
  | { kind: 'TRADE'; npcId: number };

export interface ContextAction {
  id: string;
  /** The thing acted on, e.g. "Door (locked)": the menu groups entries by it. */
  target: string;
  label: string;
  enabled: boolean;
  reason?: string;
  /** Set when pressing this hotkey (while facing `face`) does exactly this action. */
  key?: ContextKey;
  run: ContextRun;
  /** World point the player turns toward when the action runs. */
  face: Vec2;
}

export const TOO_FAR = 'too far away: walk closer';

export function action(target: string, id: string, label: string, face: Vec2, run: ContextRun, reason: string | null = null): ContextAction {
  const a: ContextAction = { id, target, label, enabled: !reason, run, face };
  if (reason) a.reason = reason;
  if (!reason && run.kind === 'KEY') a.key = run.key;
  return a;
}

/** The same entry, switched off with a reason (no hotkey). */
export function disable(a: ContextAction, reason: string, label = a.label): ContextAction {
  const out: ContextAction = { ...a, label, enabled: false, reason };
  delete out.key;
  return out;
}

export const keyRun = (key: ContextKey): ContextRun => ({ kind: 'KEY', key });
export const cmdRun = (command: UiCommand): ContextRun => ({ kind: 'COMMAND', command });

/** Run `fn` with the player turned toward `face` (restored afterwards: no lasting change). */
export function withFacing<T>(state: GameState, face: Vec2, fn: () => T): T {
  const a = state.player.actor;
  const keep = a.facing;
  const d = normalize(face.x - a.pos.x, face.y - a.pos.y);
  if (d.x !== 0 || d.y !== 0) a.facing = d;
  try { return fn(); } finally { a.facing = keep; }
}

export function playerDist(state: GameState, p: Vec2): number {
  const a = state.player.actor;
  return dist(a.pos.x, a.pos.y, p.x, p.y);
}

/** Strip the trailing full stop of a sim message to use it as a reason. */
export const why = (reason: string | undefined, fallback: string): string => (reason ?? fallback).replace(/\.$/, '');

/**
 * The F action on a target: what F would do with the player facing `face`, if that is
 * the target (`match`). Otherwise a disabled `fallback` saying why F picks something else.
 */
export function interactAction(state: GameState, target: string, face: Vec2, match: (t: Interactable) => boolean, fallback: string, reach = INTERACT_REACH): ContextAction {
  const p = state.player;
  const a = p.actor;
  if (vehicleNear(state, a.pos.x, a.pos.y, viewLevel(a), 2.5)) {
    return action(target, 'interact', fallback, face, keyRun('interact'), 'F works the vehicle beside you: step away from it');
  }
  const t = withFacing(state, face, () => findInteractable(state, p));
  if (t && match(t)) return action(target, 'interact', t.label, face, keyRun('interact'));
  const r = playerDist(state, face) > reach ? TOO_FAR : t ? `F picks "${t.label}" first: step closer` : 'not reachable from here';
  return action(target, 'interact', fallback, face, keyRun('interact'), r);
}
