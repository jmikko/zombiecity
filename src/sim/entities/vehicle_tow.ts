import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, PlayerState } from '../game_state';
import { addItem, countOf, removeItem } from './inventory';
import { dist } from '../../core/vec';
import { VEHICLES } from '../../data/vehicles_registry';
import { isSolidVehicleObstacle } from './vehicle_physics';
import type { VehicleState } from './vehicle';

/**
 * Towing: a Tow Strap hitches a vehicle behind the nearest other one; the towed car
 * trails the tower's rear bumper on a fixed-length strap (simple distance constraint)
 * and points at the hitch. Z while driving the tower (or the vehicle panel) detaches it.
 */

export const TOW_ITEM = 'TowStrap';
export const TOW_STRAP_LENGTH = 1.2;   // tiles between bumpers
export const HITCH_RANGE = 7;
const TOW_DRAG = 0.25;                 // extra speed loss per sim second while dragging a car

const byId = (s: GameState, id: number | undefined): VehicleState | undefined =>
  id === undefined ? undefined : s.vehicles?.find((v) => v.id === id);

/** The other vehicle that would pull `towed` (nearest within range, not already part of a tow). */
export function towCandidate(s: GameState, towed: VehicleState): VehicleState | null {
  let best: VehicleState | null = null;
  let bd = HITCH_RANGE;
  for (const v of s.vehicles ?? []) {
    if (v === towed || v.z !== towed.z || v.towId !== undefined || v.towedBy !== undefined) continue;
    const d = dist(v.x, v.y, towed.x, towed.y);
    if (d <= bd) { bd = d; best = v; }
  }
  return best;
}

/** Hitch `towed` behind the nearest other vehicle. The player must stand by it on foot with a strap. */
export function hitchTow(ctx: SimContext, p: PlayerState, towed: VehicleState): boolean {
  const s = ctx.state;
  const why = p.inVehicleId !== null ? 'Get out first to rig the tow strap.'
    : dist(p.actor.pos.x, p.actor.pos.y, towed.x, towed.y) > 3 ? 'Stand next to the car you want to tow.'
    : countOf(p.inventory.items, TOW_ITEM) < 1 ? 'You need a Tow Strap.'
    : towed.towedBy !== undefined || towed.towId !== undefined ? 'That vehicle is already part of a tow.'
    : towed.driverId !== null ? 'Someone is driving it.' : null;
  const tower = why ? null : towCandidate(s, towed);
  if (why || !tower) { message(ctx, why ?? `No vehicle within ${HITCH_RANGE} tiles to tow it with.`, 'warn'); return false; }
  removeItem(p.inventory.items, TOW_ITEM, 1);
  tower.towId = towed.id;
  towed.towedBy = tower.id;
  towed.speed = 0;
  message(ctx, `Strapped the ${VEHICLES[towed.type].name} behind the ${VEHICLES[tower.type].name}. Drive the ${VEHICLES[tower.type].name} to tow it; Z detaches.`, 'good');
  return true;
}

function unhitch(s: GameState, a: VehicleState): VehicleState | undefined {
  const tower = a.towId !== undefined ? a : byId(s, a.towedBy);
  const towed = byId(s, tower?.towId);
  if (tower) delete tower.towId;
  if (towed) delete towed.towedBy;
  if (a.towedBy !== undefined) delete a.towedBy;
  return tower;
}

/** Release the strap (from either end) and hand it back. */
export function detachTow(ctx: SimContext, p: PlayerState, v: VehicleState): boolean {
  if (v.towId === undefined && v.towedBy === undefined) return false;
  const tower = byId(ctx.state, v.towId !== undefined ? v.id : v.towedBy);
  if (tower && Math.abs(tower.speed) > 1.5) { message(ctx, 'Stop before releasing the tow strap.', 'warn'); return false; }
  unhitch(ctx.state, v);
  addItem(p.inventory.items, TOW_ITEM, 1);
  message(ctx, 'Tow strap released.', 'info');
  return true;
}

/** Pull the towed vehicle after its tower moved this tick. */
export function updateTow(ctx: SimContext, tower: VehicleState, dt: number): void {
  const s = ctx.state;
  const towed = byId(s, tower.towId);
  if (!towed || towed.towedBy !== tower.id) { delete tower.towId; return; }
  if (Math.abs(tower.speed) > 0.1) tower.speed *= Math.exp(-TOW_DRAG * dt);
  const lt = VEHICLES[tower.type].length;
  const lw = VEHICLES[towed.type].length;
  const rx = tower.x - Math.cos(tower.angle) * lt / 2;
  const ry = tower.y - Math.sin(tower.angle) * lt / 2;
  let dx = towed.x - rx;
  let dy = towed.y - ry;
  const len = Math.hypot(dx, dy) || 1e-6;
  const reach = TOW_STRAP_LENGTH + lw / 2;
  const target = len > reach ? reach : len < reach * 0.6 ? reach * 0.6 : len;
  dx /= len; dy /= len;
  const nx = rx + dx * target;
  const ny = ry + dy * target;
  if (len > reach + 6) { unhitch(s, tower); message(ctx, 'The tow strap snapped!', 'warn'); return; }
  if (isSolidVehicleObstacle(s.world, Math.floor(nx), Math.floor(ny), Math.round(towed.z))) {
    tower.speed *= 0.5;   // the towed car snags; the strap holds
    return;
  }
  towed.x = nx;
  towed.y = ny;
  towed.angle = Math.atan2(-dy, -dx);
  const trunk = s.containers.find((c) => c.id === towed.trunkContainerId);
  if (trunk) { trunk.x = Math.floor(nx); trunk.y = Math.floor(ny); }
}
