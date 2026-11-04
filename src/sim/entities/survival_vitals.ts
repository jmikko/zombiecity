import { clamp } from '../../core/vec';
import { totalPain, type BodyHealth } from './body_health';

/**
 * Interconnected survival meters (all 0..100).
 *  endurance: 100 = fresh, 0 = exhausted (stamina)
 *  fatigue / hunger / thirst / pain / zombieInfection / panic / stress / boredom: 0 = fine, 100 = critical
 */
export interface Vitals {
  endurance: number;
  fatigue: number;
  hunger: number;
  thirst: number;
  pain: number;
  zombieInfection: number;
  sickness: number;          // food poisoning / bloater bile; fades over ~12 game hours
  wetness: number;           // soaked by rain (living world)
  cold: number;              // chill / hypothermia (living world)
  panic: number;             // panic from visible pursuing zombies
  stress: number;            // stress from kills, untreated wounds, infection, high boredom
  boredom: number;           // boredom from being idle indoors
}

/** Difficulty multipliers on need and infection rates. */
export interface VitalsMods { hunger: number; infection: number; }
const NO_MODS: VitalsMods = { hunger: 1, infection: 1 };

export interface Activity {
  moving: boolean;
  sprinting: boolean;
  aiming: boolean;
  sleeping?: boolean;
}

/** Game-second rates (1 game minute per real second). */
const HUNGER_PER_GAME_SEC = 1 / 1500;   // ~41 game hours to starving
const THIRST_PER_GAME_SEC = 1 / 900;    // 25 game hours to parched
const FATIGUE_PER_GAME_SEC = 1 / 600;   // ~16.7 waking hours to exhausted
/** Bite infection runs its course in two game days. */
export const INFECTION_PER_GAME_SEC = 100 / (2 * 86400);

/** Sim-second rates. */
const SPRINT_DRAIN = 8;
const REGEN_IDLE = 5;
const REGEN_WALK = 3;
const REGEN_AIM = 2;
const STARVATION_DAMAGE = 0.05;
/** Food sickness fades in ~12 game hours; above 50 it slowly hurts. */
export const SICKNESS_DECAY_PER_GAME_SEC = 100 / (12 * 3600);
const SICKNESS_DAMAGE = 0.03;
/** A full night (8 game hours) clears 100 fatigue. Above 50 stress, sleep is 25% slower. */
export const SLEEP_RECOVERY_PER_GAME_SEC = 100 / (8 * 3600);

export const LOW_ENDURANCE = 25;

export function createVitals(): Vitals {
  return {
    endurance: 100, fatigue: 10, hunger: 15, thirst: 15, pain: 0, zombieInfection: 0,
    sickness: 0, wetness: 0, cold: 0, panic: 0, stress: 0, boredom: 0,
  };
}

/** High hunger/thirst, and heavy fatigue, cap how far endurance can recover. */
export function maxEndurance(v: Vitals): number {
  return 100 - 0.6 * Math.max(0, Math.max(v.hunger, v.thirst) - 60) - 0.5 * Math.max(0, v.fatigue - 70) - 0.3 * v.sickness - 0.5 * Math.max(0, v.cold - 40);
}

/** Recovery multiplier from hunger, thirst and fatigue. */
export function enduranceRegenMult(v: Vitals): number {
  const need = Math.max(v.hunger, v.thirst);
  const needMult = 1 - 0.5 * clamp((need - 50) / 50, 0, 1);
  const fatigueMult = v.fatigue > 70 ? 0.7 : 1;
  return needMult * fatigueMult;
}

export function updateVitals(
  v: Vitals, body: BodyHealth, dtSim: number, dtGame: number, act: Activity, fitnessLevel = 0, mods: VitalsMods = NO_MODS,
): void {
  v.hunger = clamp(v.hunger + dtGame * HUNGER_PER_GAME_SEC * mods.hunger, 0, 100);
  v.thirst = clamp(v.thirst + dtGame * THIRST_PER_GAME_SEC * mods.hunger, 0, 100);
  const sleepRate = v.stress > 50 ? SLEEP_RECOVERY_PER_GAME_SEC * 0.75 : SLEEP_RECOVERY_PER_GAME_SEC;
  const fatigueRate = act.sleeping ? -sleepRate : FATIGUE_PER_GAME_SEC * (act.sprinting ? 1.5 : 1);
  v.fatigue = clamp(v.fatigue + dtGame * fatigueRate, 0, 100);
  if (act.sprinting) {
    v.endurance -= SPRINT_DRAIN * (1 - 0.04 * fitnessLevel) * dtSim;
  } else {
    const base = act.aiming ? REGEN_AIM : act.moving ? REGEN_WALK : REGEN_IDLE;
    v.endurance += base * enduranceRegenMult(v) * (1 + 0.06 * fitnessLevel) * dtSim;
  }
  v.endurance = clamp(v.endurance, 0, maxEndurance(v));
  v.pain = totalPain(body);
  if (body.zombieInfected) v.zombieInfection = clamp(v.zombieInfection + dtGame * INFECTION_PER_GAME_SEC * mods.infection, 0, 100);
  if (v.hunger >= 100 || v.thirst >= 100) body.health = Math.max(0, body.health - STARVATION_DAMAGE * dtSim);
  if (v.sickness > 0) {
    v.sickness = Math.max(0, v.sickness - dtGame * SICKNESS_DECAY_PER_GAME_SEC);
    if (v.sickness > 50) body.health = Math.max(0, body.health - SICKNESS_DAMAGE * dtSim);
  }
}

export function spendEndurance(v: Vitals, amount: number): void {
  v.endurance = Math.max(0, v.endurance - amount);
}

export function consumeFood(v: Vitals, food: { hunger: number; thirst: number }): void {
  v.hunger = clamp(v.hunger + food.hunger, 0, 100);
  v.thirst = clamp(v.thirst + food.thirst, 0, 100);
}

export function isWellFed(v: Vitals): boolean {
  return v.hunger < 80 && v.thirst < 80;
}

/** Short status labels ("moodles") for the HUD. */
export function moodles(v: Vitals, bleeding: boolean): string[] {
  const out: string[] = [];
  if (bleeding) out.push('Bleeding');
  if (v.endurance < LOW_ENDURANCE) out.push('Exhausted');
  if (v.hunger > 60) out.push(v.hunger > 85 ? 'Starving' : 'Hungry');
  if (v.thirst > 60) out.push(v.thirst > 85 ? 'Parched' : 'Thirsty');
  if (v.fatigue > 70) out.push('Tired');
  if (v.pain > 30) out.push(v.pain > 65 ? 'Agony' : 'Pain');
  if (v.zombieInfection > 15) out.push(v.zombieInfection > 60 ? 'Fever' : 'Queasy');
  if (v.sickness > 20) out.push(v.sickness > 60 ? 'Food Poisoning' : 'Nauseous');
  if (v.wetness > 30) out.push(v.wetness > 70 ? 'Soaked' : 'Damp');
  if (v.cold > 30) out.push(v.cold > 85 ? 'Hypothermia' : v.cold > 60 ? 'Freezing' : 'Chilly');
  if (v.panic > 30) out.push(v.panic > 75 ? 'Panic' : 'Anxious');
  if (v.stress > 30) out.push(v.stress > 75 ? 'Stressed' : 'Uneasy');
  if (v.boredom > 30) out.push(v.boredom > 75 ? 'Very Bored' : 'Bored');
  return out;
}
