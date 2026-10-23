import type { EnvState } from './environment';

/**
 * Seasonal simulation: 120 days per year, 30 days per season.
 * Day 1 = Early Autumn.
 * Temperature curve replaces linear -0.35 °C/day.
 * Winter brings sub-zero temperatures, snow, and frozen waterways.
 */

export type Season = 'AUTUMN' | 'WINTER' | 'SPRING' | 'SUMMER';

export const DAYS_PER_SEASON = 30;
export const DAYS_PER_YEAR = 120;

export function seasonFromDay(day: number): Season {
  const norm = ((Math.max(1, Math.floor(day)) - 1) % DAYS_PER_YEAR) + 1;
  if (norm <= 30) return 'AUTUMN';
  if (norm <= 60) return 'WINTER';
  if (norm <= 90) return 'SPRING';
  return 'SUMMER';
}

/** Seasonal base outdoor temperature (°C). */
export function seasonBaseTemperature(day: number): number {
  const norm = ((Math.max(1, Math.floor(day)) - 1) % DAYS_PER_YEAR) + 1;
  if (norm <= 30) {
    // Autumn: 14 °C down to 0 °C
    const progress = (norm - 1) / 29;
    return 14 - 14 * progress;
  }
  if (norm <= 60) {
    // Winter: 0 °C down to -8 °C mid-winter, then up to -1 °C
    const progress = (norm - 31) / 29;
    const mid = Math.sin(progress * Math.PI);
    return 0 - 8 * mid - 1 * progress;
  }
  if (norm <= 90) {
    // Spring: 5 °C warming to 18 °C
    const progress = (norm - 61) / 29;
    return 5 + 13 * progress;
  }
  // Summer: 18 °C up to 28 °C, then cooling toward 14 °C
  const progress = (norm - 91) / 29;
  const mid = Math.sin(progress * Math.PI);
  return 18 + 10 * mid - 4 * progress;
}

export function isSnowing(env: EnvState, temp: number): boolean {
  return env.weather.rain > 0.1 && temp <= 0;
}

export function isWaterFrozen(temp: number): boolean {
  return temp <= 0;
}

export function cropGrowthSeasonMultiplier(season: Season): number {
  switch (season) {
    case 'SPRING': return 1.2;
    case 'SUMMER': return 1.0;
    case 'AUTUMN': return 0.8;
    case 'WINTER': return 0.0;
  }
}

export function snowMovementMultiplier(isSnow: boolean, outdoors: boolean): number {
  return isSnow && outdoors ? 0.85 : 1.0;
}
