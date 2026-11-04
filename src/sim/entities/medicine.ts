import type { SimContext } from '../context';
import { message } from '../context';
import type { PlayerState } from '../game_state';
import type { DrugKind } from '../../data/item_types';
import { ITEMS } from '../../data/items_registry';
import { countOf, removeItem } from './inventory';
import { REGION_NAMES } from './body_health';
import { SICKNESS_DECAY_PER_GAME_SEC } from './survival_vitals';
import { ensureCondition, DRUG_TIMER, type BodyCondition, type DrugTimer } from './body_condition';

/** Pills (painkillers, antibiotics, sleeping pills, vitamins, beta blockers), comfort items and wound infection. */

const H = 3600;
export const DRUG_HOURS: Record<DrugKind, number> = { ANTIBIOTICS: 12, SLEEPING_PILLS: 3, VITAMINS: 24, BETA_BLOCKERS: 4 };
export const PAINKILLER_HOURS = 4;
/** One dose leaves the "recent doses" load every 6 game hours. */
const DOSE_DECAY_PER_GAME_SEC = 1 / (6 * H);
/** Doses within the decay window above which side effects hit. */
const OVERDOSE_AT: Record<string, number> = { Painkillers: 2, Antibiotics: 3, SleepingPills: 2, Vitamins: 3, BetaBlockers: 2 };
/** Beta blockers hold panic at or below this. */
export const BETA_BLOCKER_PANIC_CAP = 20;
/** Untreated dirty wound reaches infection in 8 game hours (rate ×1); antibiotics clear it in 6. */
const DIRT_PER_GAME_SEC = 100 / (8 * H);
const CURE_PER_GAME_SEC = 100 / (6 * H);
const FATIGUE_PER_GAME_SEC = 1 / 600;

function dose(c: BodyCondition, itemId: string): boolean {
  const load = (c.doseLoad[itemId] ?? 0) + 1;
  c.doseLoad[itemId] = load;
  return load > (OVERDOSE_AT[itemId] ?? 3);
}

function takeDrug(ctx: SimContext, p: PlayerState, itemId: string, kind: DrugKind): void {
  const c = ensureCondition(p, ctx.state.clock.totalSeconds);
  const v = p.vitals;
  removeItem(p.inventory.items, itemId, 1);
  const over = dose(c, itemId);
  const t: DrugTimer = DRUG_TIMER[kind];
  c.drugs[t] = Math.max(c.drugs[t], DRUG_HOURS[kind] * H);
  switch (kind) {
    case 'ANTIBIOTICS':
      message(ctx, 'You take antibiotics. They should fight off any wound infection.', 'good');
      if (over) v.sickness = Math.min(100, v.sickness + 15);
      break;
    case 'SLEEPING_PILLS':
      v.fatigue = Math.min(100, v.fatigue + 10);
      message(ctx, 'You take a sleeping pill. Drowsiness creeps in — find a bed.', 'good');
      if (over) { v.sickness = Math.min(100, v.sickness + 20); v.fatigue = Math.min(100, v.fatigue + 30); }
      break;
    case 'VITAMINS':
      message(ctx, 'You take a vitamin pill.', 'good');
      if (over) v.sickness = Math.min(100, v.sickness + 10);
      break;
    case 'BETA_BLOCKERS':
      v.panic = Math.min(v.panic, BETA_BLOCKER_PANIC_CAP);
      message(ctx, 'You take a beta blocker. Your heart rate steadies.', 'good');
      if (over) { v.endurance = Math.max(0, v.endurance - 40); v.fatigue = Math.min(100, v.fatigue + 15); }
      break;
  }
  if (over) message(ctx, 'Too many pills — you feel awful.', 'danger');
}

function takePainkillers(ctx: SimContext, p: PlayerState, itemId: string): void {
  const c = ensureCondition(p, ctx.state.clock.totalSeconds);
  removeItem(p.inventory.items, itemId, 1);
  p.body.painkillerTimer = PAINKILLER_HOURS * H;
  p.vitals.fatigue = Math.min(100, p.vitals.fatigue + 2);
  if (dose(c, itemId)) {
    p.vitals.sickness = Math.min(100, p.vitals.sickness + 25);
    message(ctx, 'You took too many painkillers. Your stomach burns.', 'danger');
  } else message(ctx, 'You take painkillers.', 'good');
}

function useComfort(ctx: SimContext, p: PlayerState, itemId: string): void {
  const comfort = ITEMS.get(itemId)?.comfort;
  if (!comfort) return;
  const now = ctx.state.clock.totalSeconds;
  const c = ensureCondition(p, now);
  if ((c.cooldowns[itemId] ?? 0) > now) { message(ctx, 'That has lost its charm for now. Try again later.', 'info'); return; }
  c.cooldowns[itemId] = now + comfort.cooldownHours * H;
  c.unhappiness = Math.max(0, c.unhappiness - comfort.joy);
  p.vitals.boredom = Math.max(0, p.vitals.boredom - comfort.boredom);
  message(ctx, `You spend a moment with the ${ITEMS.get(itemId)?.name.toLowerCase()}. You feel a little better.`, 'good');
}

/** USE on a pill or comfort item. Returns true when handled (the caller stops there). */
export function useConditionItem(ctx: SimContext, p: PlayerState, itemId: string): boolean {
  const def = ITEMS.get(itemId);
  if (!def || countOf(p.inventory.items, itemId) < 1) return false;
  if (def.drug) takeDrug(ctx, p, itemId, def.drug);
  else if (def.medical === 'PAINKILLERS') takePainkillers(ctx, p, itemId);
  else if (def.comfort) useComfort(ctx, p, itemId);
  else return false;
  return true;
}

/** Minimum fatigue to fall asleep (sleeping pills let you sleep almost any time). */
export function minFatigueToSleep(p: PlayerState, base: number): number {
  return (p.condition?.drugs.sleepingPill ?? 0) > 0 ? 5 : base;
}

/** Sleeping-pill sleep is deep: noises must be twice as close to wake you. */
export function wakeSoundMult(p: PlayerState): number {
  return p.condition?.pillSleep ? 0.5 : 1;
}

/** Drug timers, dose decay and continuous drug effects (game seconds). */
export function updateMedicines(_ctx: SimContext, p: PlayerState, c: BodyCondition, dtGame: number): void {
  for (const k of Object.keys(c.drugs) as DrugTimer[]) if (c.drugs[k] > 0) c.drugs[k] = Math.max(0, c.drugs[k] - dtGame);
  for (const id of Object.keys(c.doseLoad)) {
    const left = (c.doseLoad[id] ?? 0) - DOSE_DECAY_PER_GAME_SEC * dtGame;
    if (left <= 0) delete c.doseLoad[id];
    else c.doseLoad[id] = left;
  }
  const v = p.vitals;
  if (c.drugs.betaBlocker > 0) v.panic = Math.min(v.panic, BETA_BLOCKER_PANIC_CAP);
  if (c.drugs.vitamins > 0) {
    if (!p.sleeping) v.fatigue = Math.max(0, v.fatigue - 0.15 * FATIGUE_PER_GAME_SEC * dtGame);
    if (v.sickness > 0) v.sickness = Math.max(0, v.sickness - 0.5 * SICKNESS_DECAY_PER_GAME_SEC * dtGame);
  }
}

/** How fast a wound collects dirt: open > rag bandage > stitched > clean bandage (0 once disinfected). */
function dirtRate(w: { isBandaged: boolean; bandageDirty: boolean; isStitched: boolean; isDisinfected: boolean }): number {
  if (w.isDisinfected) return 0;
  if (w.isBandaged) return w.bandageDirty ? 1.5 : 0.25;
  return w.isStitched ? 0.5 : 1;
}

/** Ordinary (non-zombie) wound infection: dirt builds on undisinfected wounds; antibiotics cure. */
export function updateWoundInfection(ctx: SimContext, p: PlayerState, c: BodyCondition, dtGame: number): void {
  const onAntibiotics = c.drugs.antibiotics > 0;
  const immune = c.drugs.vitamins > 0 ? 0.5 : 1;
  for (const r of p.body.regions) {
    for (const w of r.wounds) {
      if (w.type === 'FRACTURE') continue;
      const dirt = w.dirt ?? 0;
      if (onAntibiotics) {
        if (dirt > 0) w.dirt = Math.max(0, dirt - CURE_PER_GAME_SEC * dtGame);
        if (w.infected && (w.dirt ?? 0) <= 0) {
          w.infected = false;
          message(ctx, `The infection in your ${REGION_NAMES[r.id].toLowerCase()} has cleared.`, 'good');
        }
        continue;
      }
      if (w.infected) continue;
      const rate = dirtRate(w);
      if (rate <= 0) continue;
      w.dirt = Math.min(100, dirt + rate * immune * DIRT_PER_GAME_SEC * dtGame);
      if (w.dirt >= 100) {
        w.infected = true;
        message(ctx, `The wound on your ${REGION_NAMES[r.id].toLowerCase()} is infected — you need antibiotics.`, 'danger');
      }
    }
  }
}
