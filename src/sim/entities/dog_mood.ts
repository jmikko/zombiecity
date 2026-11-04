import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, Human, PlayerState } from '../game_state';
import { clamp, dist } from '../../core/vec';
import { viewLevel } from './actor';
import { ensureCondition } from './body_condition';
import type { AnimalState } from './animals';
import { dogHungry } from './dog_shared';

/**
 * The dog as company: a living dog of yours within 15 tiles counts as a companion for
 * unhappiness, petting it (Sneak + F or the action menu; fed, nothing dangerous near,
 * once a game hour) eases stress and unhappiness, and losing it hurts like losing a friend.
 */

export const DOG_COMPANY_RANGE = 15;
export const PET_REACH = 2.2;
export const PET_COOLDOWN = 3600;     // game seconds
export const PET_STRESS = 10;
export const PET_UNHAPPY = 8;
export const PET_BOREDOM = 5;
export const DOG_LOSS_UNHAPPY = 25;
const DANGER_RADIUS = 10;

const ownedDog = (s: GameState): AnimalState | null => s.animals?.find((a) => a.owned && !a.dead) ?? null;

export function dogNearby(state: GameState, p: PlayerState): boolean {
  const d = ownedDog(state);
  return !!d && viewLevel(d.actor) === viewLevel(p.actor)
    && dist(d.actor.pos.x, d.actor.pos.y, p.actor.pos.x, p.actor.pos.y) <= DOG_COMPANY_RANGE;
}

/** Why petting is not possible right now (null = it is). */
export function petProblem(state: GameState, h: Human, a: AnimalState): string | null {
  if (h !== state.player || !a.owned || a.dead) return 'not your dog';
  if (dist(a.actor.pos.x, a.actor.pos.y, h.actor.pos.x, h.actor.pos.y) > PET_REACH || viewLevel(a.actor) !== viewLevel(h.actor)) return 'too far away: walk closer';
  if (dogHungry(state.clock.totalSeconds, a)) return 'it is hungry: feed it first';
  const z = viewLevel(h.actor);
  const danger = a.state === 'ATTACK' || state.zombies.some((zz) => !zz.actor.dead && zz.ai.mode !== 'DORMANT' && viewLevel(zz.actor) === z
    && dist(zz.actor.pos.x, zz.actor.pos.y, h.actor.pos.x, h.actor.pos.y) < DANGER_RADIUS);
  if (danger) return 'not now: the dead are too close';
  const c = state.player.condition;
  if (c && (c.cooldowns.PetDog ?? 0) > state.clock.totalSeconds) return 'it has had enough fuss for now';
  return null;
}

export function petDog(ctx: SimContext, h: Human, a: AnimalState): void {
  const s = ctx.state;
  const no = petProblem(s, h, a);
  if (no) { message(ctx, `You cannot pet your dog: ${no}.`, 'info'); return; }
  const p = s.player;
  const now = s.clock.totalSeconds;
  const c = ensureCondition(p, now);
  c.cooldowns.PetDog = now + PET_COOLDOWN;
  c.unhappiness = clamp(c.unhappiness - PET_UNHAPPY, 0, 100);
  p.vitals.stress = Math.max(0, p.vitals.stress - PET_STRESS);
  p.vitals.boredom = Math.max(0, p.vitals.boredom - PET_BOREDOM);
  a.morale = Math.min(100, (a.morale ?? 80) + 5);
  message(ctx, 'You scratch your dog behind the ears. It leans into you, and for a moment the world feels a bit lighter.', 'good');
}

/** Your dog died: it hits as hard as losing a human companion. */
export function mournDog(ctx: SimContext): void {
  const p = ctx.state.player;
  if (p.actor.dead) return;
  const c = ensureCondition(p, ctx.state.clock.totalSeconds);
  c.unhappiness = clamp(c.unhappiness + DOG_LOSS_UNHAPPY, 0, 100);
}
