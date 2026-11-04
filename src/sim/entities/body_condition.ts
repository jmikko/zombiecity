import { clamp } from '../../core/vec';
import type { DrugKind, ItemDef } from '../../data/item_types';
import type { Human, PlayerState } from '../game_state';

/**
 * Long-term body condition of the player: body weight from calories in vs. burned,
 * unhappiness (a slow mood vital) and the medicines currently in the bloodstream.
 * Pure state + getters; the per-tick update lives in body_condition_update.ts.
 * All timers are GAME seconds.
 */

export type DrugTimer = 'antibiotics' | 'sleepingPill' | 'groggy' | 'vitamins' | 'betaBlocker';

export interface BodyCondition {
  weight: number;             // kg (start 80)
  stomach: number;            // kcal eaten but not yet digested
  trend: number;              // smoothed weight change, kg per game day
  day: number;                // game day the counters below belong to
  kcalIn: number;             // digested today
  kcalOut: number;            // burned today
  unhappiness: number;        // 0..100
  blandStreak: number;        // canned / stale / cold meals in a row
  lastWorkout: number;        // game second of the last sprint / fight / exercise
  drugs: Record<DrugTimer, number>;
  doseLoad: Record<string, number>;   // recent doses per medicine (overdose check), decays
  pillSleep?: boolean;        // fell asleep on a sleeping pill (groggy on waking)
  cooldowns: Record<string, number>;  // comfort item id -> game second it works again
}

export const START_WEIGHT = 80;
export const UNDERWEIGHT = 65;
export const VERY_UNDERWEIGHT = 55;
export const OVERWEIGHT = 95;
export const MIN_WEIGHT = 40;
export const MAX_WEIGHT = 130;
/** kcal per point of hunger a food removes (when it has no explicit calories). */
export const KCAL_PER_HUNGER = 35;
/** kcal surplus / deficit per kg of body weight (game-scaled). */
export const KCAL_PER_KG = 3500;

export function createCondition(now: number): BodyCondition {
  return {
    weight: START_WEIGHT, stomach: 0, trend: 0, day: Math.floor(now / 86400), kcalIn: 0, kcalOut: 0,
    unhappiness: 0, blandStreak: 0, lastWorkout: now,
    drugs: { antibiotics: 0, sleepingPill: 0, groggy: 0, vitamins: 0, betaBlocker: 0 },
    doseLoad: {}, cooldowns: {},
  };
}

/** The player's condition record, created on first use (old saves have none). */
export function ensureCondition(p: PlayerState, now: number): BodyCondition {
  p.condition ??= createCondition(now);
  return p.condition;
}

export function conditionOf(h: Human): BodyCondition | undefined {
  return (h as PlayerState).condition;
}

export function foodCalories(def: ItemDef): number {
  if (def.calories !== undefined) return def.calories;
  return Math.max(0, -(def.food?.hunger ?? 0)) * KCAL_PER_HUNGER;
}

export const DRUG_TIMER: Record<DrugKind, DrugTimer> = {
  ANTIBIOTICS: 'antibiotics', SLEEPING_PILLS: 'sleepingPill', VITAMINS: 'vitamins', BETA_BLOCKERS: 'betaBlocker',
};

export function drugActive(c: BodyCondition | undefined, t: DrugTimer): boolean {
  return !!c && c.drugs[t] > 0;
}

// ---- Weight effects ----

export type WeightClass = 'Emaciated' | 'Underweight' | 'Normal' | 'Overweight';

export function weightClass(kg: number): WeightClass {
  return kg < VERY_UNDERWEIGHT ? 'Emaciated' : kg < UNDERWEIGHT ? 'Underweight' : kg > OVERWEIGHT ? 'Overweight' : 'Normal';
}

/** Points removed from the endurance cap by body weight. */
export function weightEnduranceCapPenalty(kg: number): number {
  if (kg < UNDERWEIGHT) return Math.min(40, (UNDERWEIGHT - kg) * 2);
  if (kg > OVERWEIGHT) return Math.min(20, (kg - OVERWEIGHT) * 1);
  return 0;
}

export function weightRegenMult(kg: number): number {
  if (kg > OVERWEIGHT) return Math.max(0.6, 1 - (kg - OVERWEIGHT) * 0.03);
  if (kg < UNDERWEIGHT) return Math.max(0.7, 1 - (UNDERWEIGHT - kg) * 0.02);
  return 1;
}

/** Carry weight lost when underweight (muscle wasting). */
export function weightCarryPenalty(kg: number): number {
  return kg < UNDERWEIGHT ? Math.min(5, (UNDERWEIGHT - kg) * 0.3) : 0;
}

export function weightSprintMult(kg: number): number {
  return kg > OVERWEIGHT ? Math.max(0.85, 1 - (kg - OVERWEIGHT) * 0.01) : 1;
}

/** Wound and health healing speed from nutrition. */
export function weightHealMult(kg: number): number {
  return kg < VERY_UNDERWEIGHT ? 0.4 : kg < UNDERWEIGHT ? 0.6 : 1;
}

/** Health lost per sim second when emaciated. */
export const EMACIATED_DAMAGE = 0.03;

// ---- Mood effects ----

export const UNHAPPY_THRESHOLD = 40;

export function moodXpMult(u: number): number {
  return u <= UNHAPPY_THRESHOLD ? 1 : 1 - 0.6 * clamp((u - UNHAPPY_THRESHOLD) / 60, 0, 1);
}

export function moodRegenMult(u: number): number {
  return u <= UNHAPPY_THRESHOLD ? 1 : 1 - 0.35 * clamp((u - UNHAPPY_THRESHOLD) / 60, 0, 1);
}

// ---- Wound infection ----

export function infectedWounds(h: Human): number {
  let n = 0;
  for (const r of h.body.regions) for (const w of r.wounds) if (w.infected) n++;
  return n;
}

// ---- Combined modifiers read by other systems (1 / 0 when no record) ----

export function healMultOf(h: Human): number {
  const c = conditionOf(h);
  return c ? weightHealMult(c.weight) : 1;
}

export function carryModOf(h: Human): number {
  const c = conditionOf(h);
  return c ? -weightCarryPenalty(c.weight) : 0;
}

export function sprintMultOf(h: Human): number {
  const c = conditionOf(h);
  return c ? weightSprintMult(c.weight) : 1;
}

/** Endurance cap reduction from weight, grogginess and fevered wounds. */
export function enduranceCapPenalty(h: Human): number {
  const c = conditionOf(h);
  if (!c) return 0;
  return weightEnduranceCapPenalty(c.weight) + (c.drugs.groggy > 0 ? 15 : 0) + 10 * Math.min(2.5, infectedWounds(h));
}

/** Endurance recovery multiplier from weight, mood and medicine side effects. */
export function enduranceRegenModOf(h: Human): number {
  const c = conditionOf(h);
  if (!c) return 1;
  return weightRegenMult(c.weight) * moodRegenMult(c.unhappiness) *
    (c.drugs.groggy > 0 ? 0.6 : 1) * (c.drugs.betaBlocker > 0 ? 0.9 : 1);
}

/** Moodle labels for the HUD (appended to the vitals moodles). */
export function conditionMoodles(h: Human): string[] {
  const c = conditionOf(h);
  if (!c) return [];
  const out: string[] = [];
  if (c.unhappiness > 30) out.push(c.unhappiness > 70 ? 'Depressed' : 'Unhappy');
  const wc = weightClass(c.weight);
  if (wc !== 'Normal') out.push(wc);
  const inf = infectedWounds(h);
  if (inf > 0) out.push(inf > 1 ? 'Septic Fever' : 'Infected Wound');
  if (c.drugs.groggy > 0) out.push('Groggy');
  return out;
}

/** Trend arrow for the character screen. */
export function trendArrow(kgPerDay: number): '↑' | '↓' | '→' {
  return kgPerDay > 0.1 ? '↑' : kgPerDay < -0.1 ? '↓' : '→';
}
