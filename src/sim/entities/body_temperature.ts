import { TileFlags } from '../../core/types';
import type { GameState, Human } from '../game_state';
import { WEAR_SLOTS } from '../../data/item_types';
import { wearStats } from './wearables';
import { viewLevel } from './actor';
import { outdoorTemperature, isPowered, campfireNear } from '../world/environment';

/**
 * Wetness and cold (living world only). Rain soaks anyone outdoors without a
 * raincoat; wet clothes chill; insulation, shelter, power (heating) and
 * campfires warm. Cold above 40 lowers the endurance cap; above 85 it is
 * hypothermia and slowly kills.
 */

export const COMFORT_TEMP = 12;
const SOAK_PER_GAME_SEC = 100 / (25 * 60);        // heavy rain soaks you in 25 game minutes
const DRY_INDOORS_PER_GAME_SEC = 100 / (120 * 60);
const DRY_OUTDOORS_PER_GAME_SEC = 100 / (240 * 60);
const CHILL_PER_DEGREE = 100 / (10 * 3 * 3600);    // 10 °C below comfort: 0 -> 100 in 3 game hours
const WARM_PER_DEGREE = 100 / (12 * 3600);
export const HYPOTHERMIA = 85;
const HYPOTHERMIA_DAMAGE = 0.02;                   // health per sim second

export function insulation(h: Human): number {
  let sum = 0;
  for (const slot of WEAR_SLOTS) {
    const s = h.worn[slot];
    if (s) sum += wearStats(s.itemId)?.insulation ?? 0;
  }
  return Math.min(1.6, sum);
}

export function waterproof(h: Human): boolean {
  const t = h.worn.TORSO;
  return !!t && !!wearStats(t.itemId)?.waterproof;
}

export function isIndoors(state: GameState, h: Human): boolean {
  const a = h.actor;
  return state.world.has(Math.floor(a.pos.x), Math.floor(a.pos.y), viewLevel(a), TileFlags.INTERIOR_TILE);
}

/** Temperature the body feels (°C) after shelter, heating, fire, wet clothes and insulation. */
export function feltTemperature(state: GameState, h: Human): number {
  const a = h.actor;
  let t = outdoorTemperature(state.env, state.clock);
  if (isIndoors(state, h)) t = Math.min(22, t + 7 + (isPowered(state, a.pos.x, a.pos.y, Math.round(a.pos.z)) ? 6 : 0));
  if (campfireNear(state, a.pos.x, a.pos.y, viewLevel(a))) t += 15;
  // Clothing matters when it is cold; it cannot make a mild room feel hot.
  const need = Math.max(0, Math.min(1, (24 - t) / 12));
  return t - h.vitals.wetness * 0.1 + insulation(h) * 14 * need;
}

export function updateBodyTemperature(state: GameState, h: Human, dtSim: number, dtGame: number): void {
  const v = h.vitals;
  if (!state.env.living) {
    v.wetness = Math.max(0, v.wetness - DRY_INDOORS_PER_GAME_SEC * dtGame);
    v.cold = Math.max(0, v.cold - WARM_PER_DEGREE * 8 * dtGame);
    return;
  }
  const a = h.actor;
  const indoors = isIndoors(state, h);
  const rain = state.env.weather.rain;
  if (!indoors && rain > 0.05 && !waterproof(h)) v.wetness = Math.min(100, v.wetness + rain * SOAK_PER_GAME_SEC * dtGame);
  else {
    const fire = campfireNear(state, a.pos.x, a.pos.y, viewLevel(a)) ? 4 : 1;
    const rate = (indoors ? DRY_INDOORS_PER_GAME_SEC : rain > 0.05 ? 0 : DRY_OUTDOORS_PER_GAME_SEC) * fire;
    v.wetness = Math.max(0, v.wetness - rate * dtGame);
  }
  const felt = feltTemperature(state, h);
  if (felt < COMFORT_TEMP) v.cold = Math.min(100, v.cold + (COMFORT_TEMP - felt) * CHILL_PER_DEGREE * dtGame);
  else v.cold = Math.max(0, v.cold - (felt - COMFORT_TEMP + 2) * WARM_PER_DEGREE * dtGame);
  if (v.cold > HYPOTHERMIA) h.body.health = Math.max(0, h.body.health - HYPOTHERMIA_DAMAGE * dtSim);
}
