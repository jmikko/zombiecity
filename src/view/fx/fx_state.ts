/**
 * Pure state for persistent decals, camera shake and weather (no Pixi).
 */

export type DecalKind = 'BLOOD_SPLAT' | 'BLOOD_POOL' | 'BLOOD_DROP' | 'GLASS' | 'DEBRIS';

export interface Decal { kind: DecalKind; x: number; y: number; z: number; scale: number; rot: number; variant: number; born?: number; }

/** Seconds a fresh blood pool takes to spread to (nearly) full size. */
export const POOL_GROW_S = 18;

/** Size factor of a blood pool `age` seconds after death: starts at 35 % and spreads out, fast then slowing. */
export function poolGrowth(age: number): number {
  return 0.35 + 0.65 * (1 - Math.exp(-Math.max(0, age) / (POOL_GROW_S / 3)));
}

export const MAX_DECALS = 200;

/** Capped decal store: oldest decals are recycled first; `version` bumps on change. */
export class DecalStore {
  readonly list: Decal[] = [];
  version = 0;

  /** View clock (seconds) used to age spreading blood pools. */
  time = 0;
  private growingUntil = -1;

  tick(dt: number): void {
    this.time += dt;
  }

  /** Are any blood pools still spreading (decals need redrawing)? */
  get growing(): boolean {
    return this.time < this.growingUntil;
  }

  add(d: Decal): void {
    if (d.kind === 'BLOOD_POOL' && d.born === undefined) { d.born = this.time; this.growingUntil = this.time + POOL_GROW_S; }
    if (this.list.length >= MAX_DECALS) this.list.shift();
    this.list.push(d);
    this.version++;
  }

  clear(): void {
    this.list.length = 0;
    this.version++;
  }
}

/** A bullet hole on a wall edge: `along` 0..1 down the edge, `h` px up, on the face toward tile (fromX, fromY). */
export interface BulletHole { along: number; h: number; fromX: number; fromY: number; variant: number; }

export const MAX_BULLET_HOLES = 400;
export const MAX_HOLES_PER_EDGE = 16;
export const BULLET_HOLE_VARIANTS = 3;

/** Numeric key of a tile edge (x, y < 2048, z < 4). */
export const holeKey = (x: number, y: number, z: number, edge: 'N' | 'W'): number => ((z * 2 + (edge === 'W' ? 1 : 0)) * 2048 + y) * 2048 + x;

/** Bullet holes per wall edge; the oldest are patched over first. `version` bumps on change. */
export class BulletHoles {
  private byEdge = new Map<number, BulletHole[]>();
  private order: number[] = [];
  version = 0;

  get count(): number {
    return this.order.length;
  }

  at(key: number): readonly BulletHole[] | undefined {
    return this.byEdge.get(key);
  }

  add(key: number, h: BulletHole): void {
    let list = this.byEdge.get(key);
    if (!list) this.byEdge.set(key, (list = []));
    if (list.length >= MAX_HOLES_PER_EDGE) this.drop(this.order.indexOf(key));
    list.push(h);
    this.order.push(key);
    if (this.order.length > MAX_BULLET_HOLES) this.drop(0);
    this.version++;
  }

  clear(): void {
    this.byEdge.clear();
    this.order.length = 0;
    this.version++;
  }

  /** Remove the oldest hole of the edge at `order[i]`. */
  private drop(i: number): void {
    const k = this.order[i]!;
    this.order.splice(i, 1);
    const list = this.byEdge.get(k)!;
    list.shift();
    if (list.length === 0) this.byEdge.delete(k);
  }
}

/** Trauma-based screen shake: offset grows with trauma squared and decays linearly. */
export class Shake {
  trauma = 0;
  /** Accessibility: multiplier on added trauma (reduce screen shake). */
  scale = 1;
  private t = 0;

  add(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount * this.scale);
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
