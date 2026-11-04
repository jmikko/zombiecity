import type { Edge, Vec2 } from '../../core/types';
import type { GameState } from '../game_state';

/**
 * Shared shapes for break-in alarms, escape routes (sheet ropes, ladders), hiding and
 * scent masking. All persisted fields are optional on GameState / PlayerState so old
 * saves load unchanged; `state.escape` is created on first use.
 */

/** A ringing (or, during the entry delay, beeping) burglar or car alarm. */
export interface AlarmState {
  id: number;
  kind: 'BUILDING' | 'CAR';
  ownerId: number;           // building id or vehicle id
  x: number; y: number; z: number;  // sound origin = alarm panel (building) / car position
  delay: number;             // sim seconds of quiet panel beeping before the siren (building only)
  remaining: number;         // sim seconds of siren left
  pulse: number;             // sim seconds to the next sound pulse
}

/**
 * A climbable route across an edge between two storeys: a sheet rope hanging out of an
 * upper window, or a ladder leaning on a wall. `top` is the tile on storey `topZ` beside the
 * edge; `bottom` is the tile on the other side of the edge, down on storey `bottomZ`.
 */
export interface Climbable {
  id: number;
  kind: 'ROPE' | 'LADDER';
  x: number;
  y: number;
  edge: Edge;
  topZ: number;
  bottomZ: number;
  top: Vec2;
  bottom: Vec2;
}

/** The player tucked inside a wardrobe / locker or under a bed. */
export interface HidingState {
  x: number; y: number; z: number;   // the furniture tile
  from: Vec2;                        // where the player stood before hiding
  seenBy: number[];                  // zombie ids that watched the player go in
  gasp: number;                      // sim seconds to the next panic-breath roll
}

export interface EscapeState {
  alarms: AlarmState[];
  /** Buildings whose alarm already went off or was disarmed (each rings once). */
  spentBuildings: number[];
  climbables: Climbable[];
}

/** Commands routed through `applyEscapeCommand` (escape.ts). */
export type EscapeCommand =
  | { type: 'TIE_SHEET_ROPE' }
  | { type: 'PLACE_LADDER' }
  | { type: 'TAKE_LADDER' }
  | { type: 'CLIMB' }
  | { type: 'HIDE' }
  | { type: 'DISARM_ALARM' }
  | { type: 'SMASH_CAR_WINDOW'; vehicleId: number }
  | { type: 'SMEAR_GUTS'; zombieId?: number }
  | { type: 'WASH_GUTS' };

/** Mutable escape state, created on first write. */
export function escapeOf(state: GameState): EscapeState {
  state.escape ??= { alarms: [], spentBuildings: [], climbables: [] };
  return state.escape;
}
