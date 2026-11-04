import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { VehicleState } from './vehicle';

/**
 * Car alarms: a botched hotwire (and anything else that calls triggerCarAlarm) sets the
 * car wailing — an ALARM pulse every 2 s that carries 45 tiles and pulls zombies and
 * hordes — until it times out, the battery gives up, or someone gets in and shuts it off.
 */

export const CAR_ALARM_TIME = 20;        // sim seconds
export const CAR_ALARM_RADIUS = 45;
export const CAR_ALARM_PULSE = 2;
const ALARM_BATTERY_PER_PULSE = 0.15;

export function carAlarmActive(v: VehicleState): boolean {
  return (v.alarmTimer ?? 0) > 0;
}

/** Start (or extend) the alarm. Needs some battery. Returns whether it is sounding. */
export function triggerCarAlarm(ctx: SimContext, v: VehicleState, duration = CAR_ALARM_TIME): boolean {
  if (v.parts.battery.condition <= 5) return false;
  const was = carAlarmActive(v);
  v.alarmTimer = Math.max(v.alarmTimer ?? 0, duration);
  if (!was) {
    emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'ALARM', -1, CAR_ALARM_RADIUS);
    message(ctx, 'WEE-OO WEE-OO! The car alarm goes off!', 'danger');
  }
  return true;
}

export function silenceCarAlarm(v: VehicleState): void {
  if (v.alarmTimer !== undefined) delete v.alarmTimer;
}

export function updateCarAlarm(ctx: SimContext, v: VehicleState, dt: number): void {
  const t = v.alarmTimer;
  if (t === undefined) return;
  const next = t - dt;
  if (next <= 0 || v.parts.battery.condition <= 0) { silenceCarAlarm(v); return; }
  v.alarmTimer = next;
  if (Math.floor(next / CAR_ALARM_PULSE) !== Math.floor(t / CAR_ALARM_PULSE)) {
    v.parts.battery.condition = Math.max(0, v.parts.battery.condition - ALARM_BATTERY_PER_PULSE);
    emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'ALARM', -1, CAR_ALARM_RADIUS);
  }
}
