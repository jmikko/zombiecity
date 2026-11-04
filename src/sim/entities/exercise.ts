import type { SimContext } from '../context';
import { message } from '../context';
import type { Human, PlayerState } from '../game_state';
import { startAction } from './actions';
import { skillLevel } from './skills_tracker';
import { award } from './skill_hooks';
import { canSeeZombie } from './reading';
import { ensureCondition } from './body_condition';

/** Exercise (push-ups / squats): a short timed workout that trains Fitness and Strength. */

/** Sim seconds = 5 game minutes. */
export const EXERCISE_TIME = 5;
/** Endurance per sim second while working out (−5 % per Fitness level). */
export const EXERCISE_DRAIN = 5;
export const EXERCISE_MIN_ENDURANCE = 30;
export const EXERCISE_XP = { Fitness: 10, Strength: 6 } as const;

export function exerciseBlocker(ctx: SimContext, p: PlayerState): string | null {
  if (p.sleeping) return 'You are asleep.';
  if (p.action) return 'You are busy.';
  if (p.inVehicleId !== null) return 'Not enough room in here.';
  if (p.carrying) return 'Put the furniture down first.';
  if (p.vitals.endurance < EXERCISE_MIN_ENDURANCE) return 'You are too winded to exercise.';
  if (canSeeZombie(ctx.state, p)) return 'Not with zombies in sight!';
  return null;
}

export function startExercise(ctx: SimContext, p: PlayerState): boolean {
  const why = exerciseBlocker(ctx, p);
  if (why) { message(ctx, why, 'warn'); return false; }
  p.actor.vel = { x: 0, y: 0 };
  startAction(p, { kind: 'EXERCISE', duration: EXERCISE_TIME });
  message(ctx, 'You drop and do push-ups and squats…', 'info');
  return true;
}

/** Endurance cost while the workout runs; stops when spent. */
export function exerciseTick(ctx: SimContext, p: PlayerState, dtSim: number): void {
  if (p.action?.kind !== 'EXERCISE') return;
  const v = p.vitals;
  v.endurance = Math.max(0, v.endurance - EXERCISE_DRAIN * (1 - 0.05 * skillLevel(p.skills, 'Fitness')) * dtSim);
  if (v.endurance <= 3) {
    p.action = null;
    message(ctx, 'Your muscles give out. You stop exercising.', 'warn');
  }
}

export function finishExercise(ctx: SimContext, h: Human): void {
  const p = ctx.state.player;
  if (h !== p) return;
  const now = ctx.state.clock.totalSeconds;
  const c = ensureCondition(p, now);
  c.lastWorkout = now;
  c.unhappiness = Math.max(0, c.unhappiness - 4);
  p.vitals.boredom = Math.max(0, p.vitals.boredom - 12);
  award(ctx, 'Fitness', EXERCISE_XP.Fitness);
  award(ctx, 'Strength', EXERCISE_XP.Strength);
  message(ctx, 'Workout done. You feel the burn.', 'good');
}
