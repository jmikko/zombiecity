import type { Rng } from '../../core/rng';
import { getTimeOfDay, type ClockState } from '../../core/clock';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState } from '../game_state';
import { removeFurniture } from './world_builder';
import { furnitureDef } from '../../data/furniture_registry';
import { seasonBaseTemperature } from './seasons';
import type { WorldGrid } from './chunk_manager';
import { TileFlags } from '../../core/types';

/**
 * The living world: utility shut-offs, weather and temperature, plus the
 * state of placed generators, campfires and rain barrels. With the
 * living-world flag off the grid and water never fail, the sky stays clear
 * and it is always mild — but generators and campfires still work.
 */

export interface GeneratorState { x: number; y: number; z: number; fuel: number; on: boolean; noise: number; }
export interface Campfire { x: number; y: number; z: number; remaining: number; }     // game seconds of fuel left
/** Water at rain mark `at`; a `dry` barrel has neither open sky nor a roof gutter above it, so rain never reaches it. */
export interface Barrel { level: number; at: number; dry?: boolean; }

export interface WeatherState {
  rain: number;            // 0..1 current intensity
  rainTarget: number;
  fog: number;             // 0..1 current density
  fogTarget: number;
  nextChangeAt: number;    // game second of the next rain roll
  rainTotal: number;       // accumulated rain (drives barrels)
}

export interface EnvState {
  living: boolean;
  powerOffAt: number;      // game second the grid fails (-1 = never)
  waterOffAt: number;      // game second the water mains fail (-1 = never)
  weather: WeatherState;
  generators: GeneratorState[];
  campfires: Campfire[];
  barrels: Record<string, Barrel>;
  tanks: Record<string, number>;   // refills drawn from toilet tanks after the water shut-off
}

export const GENERATOR_RADIUS = 12;
export const GENERATOR_FUEL_PER_GAME_SEC = 100 / (12 * 3600);
export const GENERATOR_NOISE_INTERVAL = 6;          // sim seconds
export const CAMPFIRE_BURN = 3 * 3600;              // game seconds
export const CAMPFIRE_WARM_RADIUS = 3.5;
export const BARREL_CAPACITY = 10;                  // bottles
const BARREL_FILL_PER_RAIN = 1 / 30;                // bottles per rain-minute at full intensity
export const TANK_RESERVE = 2;                      // bottles a toilet tank still holds after the shut-off
const DAY = 86400;

export function createEnv(rng: Rng, living: boolean): EnvState {
  const at = (d0: number, d1: number): number => (rng.int(d0, d1) - 1) * DAY + rng.int(6, 20) * 3600;
  return {
    living,
    powerOffAt: living ? at(3, 6) : -1,
    waterOffAt: living ? at(4, 8) : -1,
    weather: { rain: 0, rainTarget: 0, fog: 0, fogTarget: 0, nextChangeAt: 10 * 3600, rainTotal: 0 },
    generators: [],
    campfires: [],
    barrels: {},
    tanks: {},
  };
}

export const tileKey = (x: number, y: number, z: number): string => `${x},${y},${z}`;

export function gridPowered(env: EnvState, now: number): boolean {
  return env.powerOffAt < 0 || now < env.powerOffAt;
}

import { inPowerArea, powerState } from '../entities/wiring';

export function mainsWater(env: EnvState, now: number): boolean {
  return env.waterOffAt < 0 || now < env.waterOffAt;
}

/**
 * Is world point (x, y) on storey z powered? The grid powers everything; otherwise it must be
 * inside a power circle (running generator, live wire node or solar panel), or in a building
 * any part of which is inside one: power reaches the whole building.
 */
export function isPowered(state: GameState, x: number, y: number, z = 0): boolean {
  if (gridPowered(state.env, state.clock.totalSeconds)) return true;
  const { areas, buildings } = powerState(state);
  if (areas.length === 0) return false;
  if (areas.some((a) => inPowerArea(a, x, y, z))) return true;
  const b = state.world.get('buildingId', Math.floor(x), Math.floor(y), z);
  return b !== 0 && buildings.has(b);
}

/** Outdoor air temperature (°C): autumn sliding into winter, warmest mid-afternoon, colder in rain. */
export function outdoorTemperature(env: EnvState, clock: ClockState): number {
  if (!env.living) return 18;
  const t = getTimeOfDay(clock);
  const base = seasonBaseTemperature(t.day);
  const hour = t.hour + t.minute / 60;
  return base + 6 * Math.cos((2 * Math.PI * (hour - 15)) / 24) - 3 * env.weather.rain;
}

/** Sight multiplier from rain and fog. */
export function weatherSightMult(env: EnvState): number {
  return Math.max(0.35, 1 - 0.3 * env.weather.rain - 0.5 * env.weather.fog);
}

/** Hearing multiplier: rain drums over footsteps. */
export function weatherHearingMult(env: EnvState): number {
  return 1 - 0.35 * env.weather.rain;
}

/**
 * Rain reaches a barrel standing under open sky, or on a top storey where the roof
 * gutters drain into it. Under another storey's floor (or underground) it stays dry.
 */
export function barrelCatchesRain(world: WorldGrid, x: number, y: number, z: number): boolean {
  const above = world.flags(x, y, z + 1);
  if (above & TileFlags.ROOF) return true;
  return (above & TileFlags.SOLID_FLOOR) === 0 && !world.has(x, y, z, TileFlags.INTERIOR_TILE);
}

/** Register a rain barrel at a tile, deciding once whether rain can reach it there. */
export function addBarrel(state: GameState, x: number, y: number, z: number, level: number): void {
  const dry = !barrelCatchesRain(state.world, x, y, z);
  state.env.barrels[tileKey(x, y, z)] = { level, at: state.env.weather.rainTotal, ...(dry ? { dry } : {}) };
}

export function barrelWater(env: EnvState, key: string): number {
  const b = env.barrels[key];
  if (!b) return 0;
  const rain = b.dry ? 0 : (env.weather.rainTotal - b.at) * BARREL_FILL_PER_RAIN;
  return Math.min(BARREL_CAPACITY, b.level + rain);
}

export function drawBarrel(env: EnvState, key: string, n: number): number {
  const have = Math.floor(barrelWater(env, key));
  const take = Math.min(have, n);
  const b = env.barrels[key];
  env.barrels[key] = { level: barrelWater(env, key) - take, at: env.weather.rainTotal, ...(b?.dry ? { dry: true } : {}) };
  return take;
}

/** Lit campfire within warming range of (x, y, z). */
export function campfireNear(state: GameState, x: number, y: number, z: number, range = CAMPFIRE_WARM_RADIUS): boolean {
  return state.env.campfires.some((c) => c.z === z && c.remaining > 0 && Math.hypot(c.x + 0.5 - x, c.y + 0.5 - y) <= range);
}

function rollWeather(ctx: SimContext): void {
  const w = ctx.state.env.weather;
  const rng = ctx.state.rng;
  const now = ctx.state.clock.totalSeconds;
  if (w.rainTarget > 0) {
    w.rainTarget = 0;
    w.nextChangeAt = now + rng.range(2, 10) * 3600;
  } else if (rng.chance(0.3)) {
    w.rainTarget = rng.range(0.35, 1);
    w.nextChangeAt = now + rng.range(1, 6) * 3600;
    message(ctx, w.rainTarget > 0.7 ? 'Dark clouds roll in. It starts to pour.' : 'It begins to drizzle.', 'info');
  } else {
    w.nextChangeAt = now + 3600;
  }
}

/** Once per game minute: weather drift, utility failures, generators, campfires. */
function minuteUpdate(ctx: SimContext): void {
  const s = ctx.state;
  const env = s.env;
  const now = s.clock.totalSeconds;
  const w = env.weather;
  if (env.living) {
    if (now >= w.nextChangeAt) rollWeather(ctx);
    const t = getTimeOfDay(s.clock);
    if (t.hour === 4 && t.minute === 0) w.fogTarget = s.rng.chance(0.3) ? s.rng.range(0.4, 0.9) : 0;
    if (t.hour === 10 && t.minute === 0) w.fogTarget = 0;
    w.rain += (w.rainTarget - w.rain) * 0.08;
    w.fog += (w.fogTarget - w.fog) * 0.06;
    if (w.rain < 0.01 && w.rainTarget === 0) w.rain = 0;
    if (w.fog < 0.01 && w.fogTarget === 0) w.fog = 0;
    w.rainTotal += w.rain;
    if (env.powerOffAt >= 0 && now - 60 < env.powerOffAt && now >= env.powerOffAt) {
      message(ctx, 'The lights flicker and die. The power grid is down for good.', 'danger');
    }
    if (env.waterOffAt >= 0 && now - 60 < env.waterOffAt && now >= env.waterOffAt) {
      message(ctx, 'The pipes groan and go dry. The water mains are off.', 'danger');
    }
  }
  for (const f of env.campfires) {
    f.remaining -= 60 * (1 + w.rain);
    if (f.remaining <= 0 && furnitureDef(s.world.get('furnitureId', f.x, f.y, f.z))?.key === 'CAMPFIRE') {
      removeFurniture(s.world, f.x, f.y, f.z);
      ctx.bus.emit('FURNITURE_CHANGED', { x: f.x, y: f.y, z: f.z, kind: 'BROKEN' });
    }
  }
  env.campfires = env.campfires.filter((f) => f.remaining > 0);
}

export function updateEnvironment(ctx: SimContext, dt: number, dtGame: number): void {
  const s = ctx.state;
  if (s.tick % 60 === 0) minuteUpdate(ctx);
  for (const g of s.env.generators) {
    if (!g.on) continue;
    g.fuel = Math.max(0, g.fuel - GENERATOR_FUEL_PER_GAME_SEC * dtGame);
    if (g.fuel <= 0) {
      g.on = false;
      if (Math.hypot(g.x - s.player.actor.pos.x, g.y - s.player.actor.pos.y) < 30) message(ctx, 'The generator sputters and dies — out of fuel.', 'warn');
      continue;
    }
    g.noise -= dt;
    if (g.noise <= 0) {
      g.noise = GENERATOR_NOISE_INTERVAL;
      emitSound(ctx, { x: g.x + 0.5, y: g.y + 0.5, z: g.z }, 'GENERATOR', -1);
    }
  }
}
