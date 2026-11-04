import type { SimContext } from '../context';
import { message } from '../context';
import { dist, normalize } from '../../core/vec';
import { ANIMALS } from '../../data/animals_registry';
import { VEHICLES } from '../../data/vehicles_registry';
import { tileWalkable } from '../world/tile_flags';
import { faceToward, viewLevel } from './actor';
import { moveActor } from './movement';
import type { AnimalState } from './animals';
import type { VehicleState } from './vehicle';

/**
 * Your dog rides with you. When you get into a vehicle that is standing (or crawling), a dog that
 * is following you (not told to stay, not on an order) runs over from up to 15 tiles and jumps in.
 * While riding it moves with the vehicle, cannot be hurt and only barks; it hops out next to you
 * when you get out (or when the vehicle is gone).
 */

export const BOARD_RANGE = 15;
export const BOARD_REACH = 1.6;
export const BOARD_MAX_SPEED = 1.5;   // tiles / s: it will not jump into a moving car
const DT = 1 / 60;

function vehicleOf(ctx: SimContext, id: number | null | undefined): VehicleState | null {
  return id == null ? null : ctx.state.vehicles?.find((v) => v.id === id) ?? null;
}

/** Puts a riding dog back on the ground beside you (or where the vehicle was). */
export function unboardDog(ctx: SimContext, a: AnimalState, say = true): void {
  if (a.inVehicleId == null) return;
  const s = ctx.state;
  const v = vehicleOf(ctx, a.inVehicleId);
  delete a.inVehicleId;
  const p = s.player.actor;
  const z = viewLevel(p);
  let at = { x: a.actor.pos.x, y: a.actor.pos.y, z: a.actor.pos.z };
  if (!p.dead && (!v || dist(p.pos.x, p.pos.y, v.x, v.y) < 4)) {
    const away = v ? normalize(p.pos.x - v.x, p.pos.y - v.y) : { x: 0, y: 0 };
    const x = p.pos.x + away.x * 0.6;
    const y = p.pos.y + away.y * 0.6;
    at = tileWalkable(s.world, Math.floor(x), Math.floor(y), z) ? { x, y, z } : { x: p.pos.x, y: p.pos.y, z };
  }
  a.actor.pos = at;
  a.actor.level = Math.round(at.z);
  a.actor.vel = { x: 0, y: 0 };
  if (say && a.owned && !a.dead) message(ctx, 'Your dog hops out after you.', 'info');
}

/**
 * Riding and boarding for the player's dog, run each tick before its usual brain.
 * True = handled this tick (riding, or running to the car).
 */
export function updateDogRide(ctx: SimContext, a: AnimalState): boolean {
  const s = ctx.state;
  const p = s.player;
  if (a.inVehicleId != null) {
    const v = vehicleOf(ctx, a.inVehicleId);
    if (!v || p.actor.dead || p.inVehicleId !== v.id) { unboardDog(ctx, a); return false; }
    a.actor.pos = { x: v.x, y: v.y, z: v.z };
    a.actor.level = v.z;
    a.actor.vel = { x: 0, y: 0 };
    a.actor.facing = { x: Math.cos(v.angle), y: Math.sin(v.angle) };
    a.state = 'IDLE';
    a.targetId = null;
    return true;
  }
  if (p.inVehicleId === null || p.actor.dead || a.stay || a.dogOrder) return false;
  const v = vehicleOf(ctx, p.inVehicleId);
  if (!v || v.z !== viewLevel(a.actor) || Math.abs(v.speed) > BOARD_MAX_SPEED) return false;
  const d = dist(a.actor.pos.x, a.actor.pos.y, v.x, v.y);
  if (d > BOARD_RANGE) return false;
  if (d <= BOARD_REACH) {
    a.inVehicleId = v.id;
    a.actor.pos = { x: v.x, y: v.y, z: v.z };
    a.actor.vel = { x: 0, y: 0 };
    message(ctx, `Your dog jumps into the ${VEHICLES[v.type].name.toLowerCase()} beside you.`, 'good');
    return true;
  }
  const dir = normalize(v.x - a.actor.pos.x, v.y - a.actor.pos.y);
  const speed = ANIMALS.FERAL_DOG.speed * 1.1;
  moveActor(s.world, a.actor, dir.x * speed * DT, dir.y * speed * DT);
  faceToward(a.actor, v.x, v.y);
  a.state = 'IDLE';
  a.targetId = null;
  return true;
}
