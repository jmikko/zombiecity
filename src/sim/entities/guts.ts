import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, Human, PlayerState, TimedAction, ZombieState } from '../game_state';
import { ITEMS } from '../../data/items_registry';
import { GAME_SECONDS_PER_TICK } from '../../core/clock';
import { addItem, countOf, removeItem } from './inventory';
import { startAction } from './actions';
import { viewLevel } from './actor';
import { isBleeding } from './body_health';
import { isIndoors } from './body_temperature';
import { waterSource } from './food';
import { corpseStage } from './sanitation';
import { dist } from '../../core/vec';

/**
 * Zombie-guts scent masking. Sneak + F on a fresh corpse with a blade (or the SMEAR_GUTS
 * command) cuts it open and smears the guts over you: for ~1.5 game hours zombies barely notice
 * you by sight or touch (sound still gives you away) and you leave no scent trail. Rain washes it
 * off fast outdoors, water washes it off at once; it is stressful and may make you sick.
 */

export const GUTS_DURATION = 5400;       // game seconds
export const GUTS_SIGHT_MULT = 0.3;
export const GUTS_PROXIMITY_MULT = 0.35;
export const SMEAR_TIME = 3;             // sim seconds
export const SMEAR_REACH = 1.6;
export const SMEAR_STRESS = 12;
export const SMEAR_SICKNESS = 25;
const RAIN_WASH_MULT = 8;

export function gutsMasked(h: Human): boolean {
  return ((h as PlayerState).gutsTimer ?? 0) > 0;
}

/** Perception hook: sight range multiplier against this target. */
export function gutsSightMult(state: GameState, target: Human): number {
  return target === state.player && gutsMasked(state.player) ? GUTS_SIGHT_MULT : 1;
}

/** Perception hook: proximity-sense multiplier against this target. */
export function gutsProximityMult(state: GameState, target: Human): number {
  return target === state.player && gutsMasked(state.player) ? GUTS_PROXIMITY_MULT : 1;
}

export function hasBlade(h: Human): boolean {
  const blade = (id: string | null): boolean => !!id && ITEMS.get(id)?.weapon?.kind === 'BLADE';
  return blade(h.equipped) || h.inventory.items.some((s) => blade(s.itemId));
}

/** A fresh-enough, unused zombie corpse in reach (a specific one if `zombieId` is given). */
export function smearableCorpse(state: GameState, p: PlayerState, zombieId?: number): ZombieState | null {
  const a = p.actor;
  let best: ZombieState | null = null;
  let bestD = SMEAR_REACH;
  for (const z of state.zombies) {
    if (!z.actor.dead || z.gutted || (z.scorch ?? 0) > 0.6 || viewLevel(z.actor) !== viewLevel(a)) continue;
    if (zombieId !== undefined && z.actor.id !== zombieId) continue;
    if (corpseStage(z.corpseAge) === 'SKELETON') continue;
    const d = dist(a.pos.x, a.pos.y, z.actor.pos.x, z.actor.pos.y);
    if (d <= bestD) { best = z; bestD = d; }
  }
  return best;
}

export function startSmear(ctx: SimContext, p: PlayerState, zombieId?: number): boolean {
  if (!hasBlade(p)) { message(ctx, 'You need a blade to cut the corpse open.', 'warn'); return false; }
  const z = smearableCorpse(ctx.state, p, zombieId);
  if (!z) { message(ctx, 'No usable corpse within reach.', 'info'); return false; }
  // containerId carries the corpse's actor id for this action.
  startAction(p, { kind: 'SMEAR', duration: SMEAR_TIME, containerId: z.actor.id });
  message(ctx, 'You slice the corpse open…', 'warn');
  return true;
}

export function finishSmear(ctx: SimContext, p: PlayerState, act: TimedAction): void {
  const z = smearableCorpse(ctx.state, p, act.containerId);
  if (!z) return;
  z.gutted = true;
  p.gutsTimer = GUTS_DURATION;
  const v = p.vitals;
  v.stress = Math.min(100, v.stress + SMEAR_STRESS);
  const risk = isBleeding(p.body) ? 0.6 : 0.3;
  if (ctx.state.rng.chance(risk)) {
    v.sickness = Math.min(100, v.sickness + SMEAR_SICKNESS);
    message(ctx, 'You smear the reeking guts over yourself and retch. You feel sick.', 'danger');
  } else message(ctx, 'You smear the reeking guts over yourself. The dead may take you for one of them.', 'good');
}

/** Wash the guts off: free at a tap / sink / open water, otherwise one Water Bottle. */
export function washGuts(ctx: SimContext, p: PlayerState): boolean {
  if (!gutsMasked(p)) { message(ctx, 'You are not covered in guts.', 'info'); return false; }
  if (!waterSource(ctx.state, p)) {
    if (countOf(p.inventory.items, 'WaterBottle') < 1) { message(ctx, 'You need water (a sink, open water or a Water Bottle).', 'warn'); return false; }
    removeItem(p.inventory.items, 'WaterBottle', 1);
    addItem(p.inventory.items, 'EmptyBottle', 1);
  }
  p.gutsTimer = 0;
  message(ctx, 'You scrub the guts off. Zombies will notice you normally again.', 'info');
  return true;
}

/** Tick the masking down (much faster in rain outdoors). */
export function updateGuts(ctx: SimContext): void {
  const s = ctx.state;
  const p = s.player;
  if (!gutsMasked(p)) return;
  const rain = s.env.weather.rain > 0.2 && !isIndoors(s, p);
  p.gutsTimer = Math.max(0, (p.gutsTimer ?? 0) - GAME_SECONDS_PER_TICK * (rain ? RAIN_WASH_MULT : 1));
  if (p.gutsTimer <= 0) message(ctx, rain ? 'The rain has washed the guts off you.' : 'The stench of guts has worn off.', 'warn');
}
