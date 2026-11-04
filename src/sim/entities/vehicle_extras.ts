import type { SimContext } from '../context';
import { message } from '../context';
import { GAME_SECONDS_PER_TICK } from '../../core/clock';
import { VEHICLES } from '../../data/vehicles_registry';
import type { VehicleState } from './vehicle';
import { silenceCarAlarm, updateCarAlarm } from './car_alarm';
import { updateTow } from './vehicle_tow';

/**
 * Headlights, fuel / battery warnings and per-tick upkeep for vehicle add-ons
 * (car alarms, towing). Headlights: V while driving; with the engine off they drain
 * the battery (100 % per 6 game hours) and die below 5 %. Untouched headlights follow
 * the engine (on while it runs), as before.
 */

export const HEADLIGHT_DRAIN_PER_GAME_SEC = 100 / (6 * 3600);
export const LOW_FUEL = 0.1;
export const SPUTTER_FUEL = 0.05;

export function headlightsActive(v: VehicleState): boolean {
  const on = v.headlightsOn ?? v.engineOn;
  return on && (v.engineOn || v.parts.battery.condition > 5);
}

export function toggleHeadlights(ctx: SimContext, v: VehicleState): void {
  const next = !headlightsActive(v);
  if (next && !v.engineOn && v.parts.battery.condition <= 5) { message(ctx, 'The battery is too flat for the headlights.', 'warn'); return; }
  v.headlightsOn = next;
  message(ctx, next ? 'Headlights on.' : 'Headlights off.', 'info');
}

export function fuelFraction(v: VehicleState): number {
  return v.fuel / Math.max(1, VEHICLES[v.type].fuelCapacity);
}

/** The engine coughs on the last few litres (view: engine audio). */
export function isSputtering(v: VehicleState): boolean {
  return v.engineOn && fuelFraction(v) < SPUTTER_FUEL;
}

function fuelWarnings(ctx: SimContext, v: VehicleState): void {
  const frac = fuelFraction(v);
  const level = v.fuel <= 0 ? 2 : frac < LOW_FUEL ? 1 : 0;
  const was = v.fuelWarn ?? 0;
  if (level === was) return;
  if (level === 0) { delete v.fuelWarn; return; }
  v.fuelWarn = level;
  if (level === 2) message(ctx, `${was > 0 ? 'The engine sputters and dies: the' : 'The'} tank is empty. Refuel with a Gasoline Can (F at the car).`, 'danger');
  else if (level > was) message(ctx, `Fuel low: ${Math.round(v.fuel)} L left.`, 'warn');
}

/** Per-tick upkeep: alarms, towing, headlight drain and the driver's fuel warnings. */
export function updateVehicleExtras(ctx: SimContext, dt: number): void {
  const s = ctx.state;
  for (const v of s.vehicles ?? []) {
    if (v.alarmTimer !== undefined) {
      if (v.driverId !== null) silenceCarAlarm(v);
      else updateCarAlarm(ctx, v, dt);
    }
    if (v.towId !== undefined) updateTow(ctx, v, dt);
    if (v.headlightsOn && !v.engineOn) {
      v.parts.battery.condition = Math.max(0, v.parts.battery.condition - HEADLIGHT_DRAIN_PER_GAME_SEC * GAME_SECONDS_PER_TICK);
      if (v.parts.battery.condition <= 5) {
        v.headlightsOn = false;
        if (v.driverId === s.player.actor.id) message(ctx, 'The headlights dim and die: the battery is flat.', 'warn');
      }
    }
    if (v.driverId === s.player.actor.id) fuelWarnings(ctx, v);
  }
}
