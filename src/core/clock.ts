/**
 * Simulation clock. The sim runs a fixed 60 Hz step; one step is 1/60 real
 * ("sim") second and advances game time by one game second, so
 * 1 real second = 1 game minute and a game day lasts 24 real minutes.
 *
 * Convention used across the sim:
 *  - combat, movement, bleeding and stamina use SIM seconds (SIM_DT per tick);
 *  - hunger, thirst, fatigue, healing and infection use GAME seconds.
 */
export const TICKS_PER_SECOND = 60;
export const SIM_DT = 1 / TICKS_PER_SECOND;
export const GAME_SECONDS_PER_TICK = 1;
export const GAME_SECONDS_PER_DAY = 86400;

export interface ClockState {
  /** Game seconds elapsed since day 1, 00:00. */
  totalSeconds: number;
}

export interface TimeOfDay { day: number; hour: number; minute: number; }

export function createClock(day = 1, hour = 8, minute = 0): ClockState {
  return { totalSeconds: (day - 1) * GAME_SECONDS_PER_DAY + hour * 3600 + minute * 60 };
}

export function advanceClock(clock: ClockState, gameSeconds = GAME_SECONDS_PER_TICK): void {
  clock.totalSeconds += gameSeconds;
}

export function getTimeOfDay(clock: ClockState): TimeOfDay {
  const total = Math.floor(clock.totalSeconds);
  const day = Math.floor(total / GAME_SECONDS_PER_DAY) + 1;
  const secOfDay = total % GAME_SECONDS_PER_DAY;
  return { day, hour: Math.floor(secOfDay / 3600), minute: Math.floor((secOfDay % 3600) / 60) };
}

export function formatTime(clock: ClockState): string {
  const t = getTimeOfDay(clock);
  return `Day ${t.day} ${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
}

export const AMBIENT_NOON = 1.0;
export const AMBIENT_MIDNIGHT = 0.15;

/** Daylight curve: cosine from 0.15 at midnight to 1.0 at noon. */
export function ambientLight(clock: ClockState): number {
  const phase = (clock.totalSeconds % GAME_SECONDS_PER_DAY) / GAME_SECONDS_PER_DAY;
  const day = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
  return AMBIENT_MIDNIGHT + (AMBIENT_NOON - AMBIENT_MIDNIGHT) * day;
}
