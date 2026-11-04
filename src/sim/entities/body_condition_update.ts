import { clamp, dist } from '../../core/vec';
import { ambientLight } from '../../core/clock';
import type { SimContext } from '../context';
import { message } from '../context';
import type { Human, PlayerState } from '../game_state';
import type { ItemDef } from '../../data/item_types';
import { ITEMS, itemsRevision } from '../../data/items_registry';
import { XP_THRESHOLDS, occupationById } from '../../data/skills_registry';
import { difficultyOf } from '../settings';
import { maxEndurance } from './survival_vitals';
import { humanLoadRatio } from './wearables';
import { skillLevel } from './skills_tracker';
import { isIndoors } from './body_temperature';
import {
  ensureCondition, foodCalories, enduranceCapPenalty, enduranceRegenModOf, infectedWounds, moodXpMult,
  EMACIATED_DAMAGE, KCAL_PER_KG, MAX_WEIGHT, MIN_WEIGHT, VERY_UNDERWEIGHT, type BodyCondition,
} from './body_condition';
import { updateMedicines, updateWoundInfection } from './medicine';
import { exerciseTick } from './exercise';
import { dogNearby } from './dog_mood';

/** Per-tick body weight, fitness decay, unhappiness and fever for the player (see body_condition.ts). */

const H = 3600;
const DAY = 86400;
/** Resting metabolism (kcal per game day); activity multiplies it. */
export const BASE_KCAL_PER_DAY = 1900;
/** Eaten food is digested with a ~3 game hour time constant. */
const DIGEST_TAU = 3 * H;
/** Fitness XP lost per game day once inactive for FITNESS_DECAY_AFTER. */
export const FITNESS_DECAY_AFTER = 2 * DAY;
export const FITNESS_DECAY_PER_DAY = 20;
const SWING_KCAL = 8;
const COMPANION_RANGE = 15;
const FATIGUE_PER_GAME_SEC = 1 / 600;
const THIRST_PER_GAME_SEC = 1 / 900;

let cookedIds: Set<string> | null = null;
let cookedRev = -1;
function isCooked(def: ItemDef): boolean {
  if (!cookedIds || cookedRev !== itemsRevision()) {
    cookedRev = itemsRevision();
    cookedIds = new Set();
    for (const d of ITEMS.values()) if (d.cookInto) cookedIds.add(d.cookInto);
  }
  return !!def.boredomRelief || cookedIds.has(def.id);
}

export function adjustMood(p: PlayerState, delta: number, now: number): void {
  const c = ensureCondition(p, now);
  c.unhappiness = clamp(c.unhappiness + delta, 0, 100);
}

/** Calories and mood from one eaten serving (`mult` = freshness nutrition factor). */
export function noteMeal(ctx: SimContext, h: Human, def: ItemDef, fresh: string | null, mult: number): void {
  if (h !== ctx.state.player) return;
  const c = ensureCondition(ctx.state.player, ctx.state.clock.totalSeconds);
  c.stomach += foodCalories(def) * mult;
  const bland = !!def.needsOpener || def.id.startsWith('Canned') || def.id === 'MRE' || fresh === 'STALE' || fresh === 'ROTTEN';
  if (isCooked(def)) {
    c.blandStreak = 0;
    c.unhappiness = Math.max(0, c.unhappiness - 8);
  } else if (bland) {
    c.blandStreak++;
    c.unhappiness = Math.min(100, c.unhappiness + 1.5 * Math.min(4, c.blandStreak));
  }
}

function rollDay(c: BodyCondition, now: number): void {
  const day = Math.floor(now / DAY);
  if (day !== c.day) { c.day = day; c.kcalIn = 0; c.kcalOut = 0; }
}

function burnMult(p: PlayerState, moving: boolean): number {
  if (p.action?.kind === 'EXERCISE') return 4;
  if (p.sleeping) return 0.85;
  let m = !moving ? 1 : p.actor.stance === 'SPRINT' ? 3 : 1.5;
  if (moving && humanLoadRatio(p, skillLevel(p.skills, 'Strength')) > 0.6) m += 0.4;
  return m;
}

function updateWeight(ctx: SimContext, p: PlayerState, c: BodyCondition, dtSim: number, dtGame: number, moving: boolean): void {
  const digest = c.stomach * Math.min(1, dtGame / DIGEST_TAU);
  c.stomach -= digest;
  const burn = BASE_KCAL_PER_DAY / DAY * dtGame * burnMult(p, moving) * difficultyOf(ctx.state.settings).hungerMult;
  c.kcalIn += digest;
  c.kcalOut += burn;
  const dKg = (digest - burn) / KCAL_PER_KG;
  c.weight = clamp(c.weight + dKg, MIN_WEIGHT, MAX_WEIGHT);
  if (dtGame > 0) c.trend += (dKg / dtGame * DAY - c.trend) * Math.min(1, dtGame / DAY);
  if (c.weight < VERY_UNDERWEIGHT) p.body.health = Math.max(0, p.body.health - EMACIATED_DAMAGE * dtSim);
}

/** A human companion, or your living dog, within 15 tiles. */
export function companionNearby(ctx: SimContext, p: PlayerState): boolean {
  return ctx.state.npcs.some((n) => n.companion && !n.actor.dead &&
    dist(n.actor.pos.x, n.actor.pos.y, p.actor.pos.x, p.actor.pos.y) <= COMPANION_RANGE) || dogNearby(ctx.state, p);
}

function comfortPassive(p: PlayerState): number {
  let best = 0;
  for (const st of p.inventory.items) best = Math.max(best, ITEMS.get(st.itemId)?.comfort?.passive ?? 0);
  return best;
}

/** Unhappiness drift per game hour. */
export function unhappinessRate(ctx: SimContext, p: PlayerState): number {
  const v = p.vitals;
  let r = 3 * clamp((v.boredom - 50) / 50, 0, 1) + 3 * clamp((v.stress - 50) / 50, 0, 1);
  r += companionNearby(ctx, p) ? -1.5 : 0.4;
  if (v.pain > 40) r += 1;
  if (infectedWounds(p) > 0) r += 1;
  if (p.sleeping) r -= 0.5;
  else if (!isIndoors(ctx.state, p) && ambientLight(ctx.state.clock) > 0.6 && ctx.state.env.weather.rain < 0.2) r -= 2;
  return r - comfortPassive(p);
}

function decayFitness(p: PlayerState, c: BodyCondition, now: number, dtGame: number): void {
  if (now - c.lastWorkout <= FITNESS_DECAY_AFTER) return;
  const floor = XP_THRESHOLDS[occupationById(p.skills.occupation).skills.Fitness ?? 0] as number;
  const xp = p.skills.xp.Fitness;
  if (xp > floor) p.skills.xp.Fitness = Math.max(floor, xp - FITNESS_DECAY_PER_DAY / DAY * dtGame);
}

/**
 * Runs after updateVitals / updateMentalState for the player. `e0` is the endurance before
 * this tick's updateVitals, so recovery can be scaled and the cap lowered after the fact.
 */
export function updateBodyCondition(
  ctx: SimContext, p: PlayerState, e0: number, dtSim: number, dtGame: number, moving: boolean,
): void {
  const now = ctx.state.clock.totalSeconds;
  const c = ensureCondition(p, now);
  const v = p.vitals;
  rollDay(c, now);
  updateWeight(ctx, p, c, dtSim, dtGame, moving);
  updateMedicines(ctx, p, c, dtGame);
  updateWoundInfection(ctx, p, c, dtGame);
  const fever = Math.min(3, infectedWounds(p));
  if (fever > 0) {
    v.thirst = Math.min(100, v.thirst + fever * 0.3 * THIRST_PER_GAME_SEC * dtGame);
    if (!p.sleeping) v.fatigue = Math.min(100, v.fatigue + fever * 0.3 * FATIGUE_PER_GAME_SEC * dtGame);
  }
  const gain = v.endurance - e0;
  if (gain > 0) v.endurance = e0 + gain * (p.action?.kind === 'EXERCISE' ? 0 : enduranceRegenModOf(p));   // no rest mid-workout
  exerciseTick(ctx, p, dtSim);
  v.endurance = clamp(v.endurance, 0, Math.max(0, maxEndurance(v) - enduranceCapPenalty(p)));
  if (moving && p.actor.stance === 'SPRINT') c.lastWorkout = now;
  decayFitness(p, c, now, dtGame);
  c.unhappiness = clamp(c.unhappiness + unhappinessRate(ctx, p) / H * dtGame, 0, 100);
  const xpMult = moodXpMult(c.unhappiness);
  if (xpMult < 1) p.skills.moodXpMult = xpMult;
  else delete p.skills.moodXpMult;
}

export function attachBodyCondition(ctx: SimContext): void {
  const player = (): PlayerState => ctx.state.player;
  const now = (): number => ctx.state.clock.totalSeconds;
  ctx.bus.on('MELEE_SWING', (e) => {
    if (e.attackerId !== player().actor.id) return;
    const c = ensureCondition(player(), now());
    c.lastWorkout = now();
    c.kcalOut += SWING_KCAL;
    c.weight = Math.max(MIN_WEIGHT, c.weight - SWING_KCAL / KCAL_PER_KG);
  });
  ctx.bus.on('ACTOR_DIED', (e) => {
    const n = ctx.state.npcs.find((it) => it.actor.id === e.actorId && it.companion);
    if (!n || player().actor.dead) return;
    adjustMood(player(), 25, now());
    message(ctx, `Losing ${n.name} hits you hard.`, 'danger');
  });
  ctx.bus.on('RADIO_LISTEN', (e) => {
    if (e.actorId !== player().actor.id) return;
    const c = ensureCondition(player(), now());
    if ((c.cooldowns.Radio ?? 0) > now()) return;
    c.cooldowns.Radio = now() + H;
    c.unhappiness = Math.max(0, c.unhappiness - 6);
    player().vitals.boredom = Math.max(0, player().vitals.boredom - 5);
  });
  ctx.bus.on('SLEEP', (e) => {
    if (e.actorId !== player().actor.id) return;
    const c = ensureCondition(player(), now());
    if (e.asleep) { c.pillSleep = c.drugs.sleepingPill > 0; return; }
    if (!c.pillSleep) return;
    c.pillSleep = false;
    c.drugs.groggy = 2 * H;
    message(ctx, 'You wake up groggy from the sleeping pills.', 'warn');
  });
}
