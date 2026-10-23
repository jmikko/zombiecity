/**
 * Pure state for persistent decals, camera shake and weather (no Pixi).
 */

export type DecalKind = 'BLOOD_SPLAT' | 'BLOOD_POOL' | 'BLOOD_DROP' | 'GLASS' | 'DEBRIS';

export interface Decal { kind: DecalKind; x: number; y: number; z: number; scale: number; rot: number; variant: number; }

export const MAX_DECALS = 200;

/** Capped decal store: oldest decals are recycled first; `version` bumps on change. */
export class DecalStore {
  readonly list: Decal[] = [];
  version = 0;

  add(d: Decal): void {
    if (this.list.length >= MAX_DECALS) this.list.shift();
    this.list.push(d);
    this.version++;
  }

  clear(): void {
    this.list.length = 0;
    this.version++;
  }
}

/** Trauma-based screen shake: offset grows with trauma squared and decays linearly. */
export class Shake {
  trauma = 0;
  private t = 0;

  add(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Advance and return the camera offset in screen px. */
  update(dt: number, maxPx = 9): { x: number; y: number } {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const k = this.trauma * this.trauma * maxPx;
    if (k < 0.05) return { x: 0, y: 0 };
    const t = this.t * 38;
    return { x: k * (Math.sin(t * 1.3) * 0.6 + Math.sin(t * 2.9 + 1.7) * 0.4), y: k * (Math.sin(t * 1.7 + 0.4) * 0.6 + Math.sin(t * 3.3 + 2.2) * 0.4) };
  }
}

export type WeatherMode = 'clear' | 'rain' | 'fog' | 'storm';
export const WEATHER_CYCLE: WeatherMode[] = ['clear', 'rain', 'fog', 'storm'];

export function nextWeather(m: WeatherMode): WeatherMode {
  return WEATHER_CYCLE[(WEATHER_CYCLE.indexOf(m) + 1) % WEATHER_CYCLE.length] as WeatherMode;
}

/** Slowly varying 0.35..1 intensity (sum of incommensurate sines over real seconds). */
export function weatherIntensity(t: number): number {
  const s = Math.sin(t * 0.11) * 0.5 + Math.sin(t * 0.047 + 1.3) * 0.35 + Math.sin(t * 0.23 + 2.1) * 0.15;
  return 0.675 + 0.325 * s;
}

/** Rain / fog amounts for a mode at a given intensity; indoors rain is muffled. */
export function weatherAmounts(mode: WeatherMode, intensity: number, indoors: boolean): { rain: number; fog: number } {
  const rain = mode === 'rain' || mode === 'storm' ? intensity * (mode === 'storm' ? 1 : 0.65) : 0;
  const fog = mode === 'fog' ? 0.35 + 0.35 * intensity : mode === 'storm' ? 0.25 * intensity : 0;
  return { rain: indoors ? rain * 0.3 : rain, fog: indoors ? fog * 0.5 : fog };
}
