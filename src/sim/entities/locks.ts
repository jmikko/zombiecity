import type { EdgeRef } from '../../core/types';
import { TileFlags } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { Human, TimedAction } from '../game_state';
import { EDGE_MASKS, edgeStructure, isEdgeOpen, isLocked } from '../world/tile_flags';
import { nearbyOpenings, isBroken } from '../world/construction';
import { countOf } from './inventory';
import { startAction } from './actions';
import { viewLevel } from './actor';
import { skillLevel } from './skills_tracker';
import { skillsOf } from '../combat/combat_resolver';
import { triggerBuildingAlarm } from './alarms';
import { tryHouseKey } from '../world/house_keys';

/** Locked doors: pry with a crowbar (loud, certain), pick with a screwdriver (quiet, chancy). */

export const PRY_TIME = 4;
export const PICK_TIME = 6;
export const PICK_BASE_CHANCE = 0.45;

export function lockDoor(ctx: SimContext, ref: EdgeRef, locked: boolean): void {
  const m = EDGE_MASKS[ref.edge];
  if (locked) ctx.state.world.addFlags(ref.x, ref.y, ref.z, m.locked);
  else ctx.state.world.clearFlags(ref.x, ref.y, ref.z, m.locked);
}

/** Start forcing a locked door with the best tool carried. */
export function startForceLock(ctx: SimContext, h: Human, ref: EdgeRef): boolean {
  if (tryHouseKey(ctx, h, ref)) return true;
  const items = h.inventory.items;
  if (countOf(items, 'Crowbar') > 0) {
    startAction(h, { kind: 'PRY', duration: PRY_TIME, edge: ref });
    return true;
  }
  if (countOf(items, 'Screwdriver') > 0) {
    startAction(h, { kind: 'PICK', duration: PICK_TIME, edge: ref });
    return true;
  }
  message(ctx, "It's locked. A Crowbar or Screwdriver could open it — or try the windows.", 'warn');
  return false;
}

export function pickChance(h: Human): number {
  return Math.min(0.9, PICK_BASE_CHANCE + 0.05 * skillLevel(skillsOf(h), 'Sneaking'));
}

/** Called when a PRY / PICK timed action completes. */
export function finishForce(ctx: SimContext, h: Human, a: TimedAction): void {
  const e = a.edge;
  if (!e || !isLocked(ctx.state.world, e.x, e.y, e.z, e.edge)) return;
  if (a.kind === 'PICK' && !ctx.state.rng.chance(pickChance(h))) {
    if (h === ctx.state.player) message(ctx, 'The lock resists. Try again.', 'warn');
    return;
  }
  lockDoor(ctx, e, false);
  ctx.state.world.addFlags(e.x, e.y, e.z, EDGE_MASKS[e.edge].open);
  if (a.kind === 'PRY') { emitSound(ctx, h.actor.pos, 'PRY', h.actor.id); triggerBuildingAlarm(ctx, e); }
  if (h === ctx.state.player) message(ctx, a.kind === 'PRY' ? 'The door splinters open.' : 'Click. The lock gives.', 'good');
}

/** Periodic noise while working the lock. */
export function forcingSound(ctx: SimContext, h: Human, a: TimedAction): void {
  emitSound(ctx, h.actor.pos, a.kind === 'PRY' ? 'PRY' : 'LOCKPICK', h.actor.id, a.kind === 'PRY' ? 8 : undefined);
}

/** L: lock / unlock a closed door in reach, only from inside its building. */
export function toggleLock(ctx: SimContext, h: Human): boolean {
  const a = h.actor;
  const z = viewLevel(a);
  const w = ctx.state.world;
  const door = nearbyOpenings(w, a.pos.x, a.pos.y, z, 1.5, a.facing.x, a.facing.y)
    .find((o) => o.kind === 'DOOR' && !isBroken(w, o.ref));
  if (!door) { message(ctx, 'No door within reach.', 'info'); return false; }
  const r = door.ref;
  if (isEdgeOpen(w, r.x, r.y, r.z, r.edge)) { message(ctx, 'Close the door first.', 'warn'); return false; }
  if (!w.has(Math.floor(a.pos.x), Math.floor(a.pos.y), z, TileFlags.INTERIOR_TILE)) {
    message(ctx, 'You can only work the lock from inside.', 'warn');
    return false;
  }
  if (edgeStructure(w, r.x, r.y, r.z, r.edge) !== 'DOOR') return false;
  const locked = !isLocked(w, r.x, r.y, r.z, r.edge);
  lockDoor(ctx, r, locked);
  emitSound(ctx, a.pos, 'DOOR', a.id, 2);
  message(ctx, locked ? 'You lock the door.' : 'You unlock the door.');
  return true;
}
