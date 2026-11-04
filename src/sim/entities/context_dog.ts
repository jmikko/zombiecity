import type { Vec3 } from '../../core/types';
import type { GameState } from '../game_state';
import { dist } from '../../core/vec';
import { viewLevel } from './actor';
import type { AnimalState } from './animals';
import { DOG_FOODS, FEED_REACH, dogOrderName } from './dog_companion';
import { findTrackTarget, ORDER_HEAR_RANGE } from './dog_orders';
import { petProblem } from './dog_mood';
import { dogHungry, type DogCommand } from './dog_shared';
import { countOf } from './inventory';
import { action, cmdRun, disable, interactAction, playerDist, TOO_FAR, type ContextAction } from './context_base';

/** Context actions on a dog under the cursor: feed / tame, pet, and your dog's orders (see context_actions.ts). */

const PICK_RADIUS = 0.8;

function dogAt(state: GameState, at: Vec3): AnimalState | null {
  let best: AnimalState | null = null;
  let bd = PICK_RADIUS;
  for (const a of state.animals ?? []) {
    if (a.type !== 'FERAL_DOG' || a.dead || viewLevel(a.actor) !== at.z) continue;
    const d = dist(a.actor.pos.x, a.actor.pos.y, at.x, at.y);
    if (d <= bd) { best = a; bd = d; }
  }
  return best;
}

const ORDERS: [Exclude<DogCommand, 'PET'>, string][] = [
  ['FOLLOW', 'Follow me'], ['STAY', 'Stay here'], ['TRACK', 'Track a scent'], ['HUNT', 'Hunt small game'],
];

export function dogActions(state: GameState, at: Vec3): ContextAction[] {
  const a = dogAt(state, at);
  if (!a) return [];
  const p = state.player;
  const face = { x: a.actor.pos.x, y: a.actor.pos.y };
  const hasFood = DOG_FOODS.some((f) => countOf(p.inventory.items, f) > 0);
  const isF = (it: { kind: string; animalId?: number }): boolean => it.kind === 'DOG' && it.animalId === a.id;
  if (!a.owned) {
    const f = interactAction(state, 'Stray dog', face, isF, 'Offer food', FEED_REACH);
    return [hasFood ? f : disable(f, 'needs Dog Food or Raw Meat')];
  }
  const hungry = dogHungry(state.clock.totalSeconds, a);
  const target = `Your dog (${dogOrderName(a)}${hungry ? ', hungry' : ''})`;
  const out = [interactAction(state, target, face, isF, hungry && hasFood ? 'Feed your dog' : 'Stay / follow', FEED_REACH)];
  out.push(action(target, 'dog-pet', 'Pet your dog', face, cmdRun({ type: 'DOG_ORDER', order: 'PET' }), petProblem(state, p, a)));
  const far = playerDist(state, face) > ORDER_HEAR_RANGE ? TOO_FAR : null;
  for (const [order, label] of ORDERS) {
    const doing = order === 'FOLLOW' ? !a.stay && !a.dogOrder : order === 'STAY' ? !!a.stay && !a.dogOrder : a.dogOrder === order;
    const work = order === 'TRACK' || order === 'HUNT';
    const no = far ?? (doing ? 'already doing that'
      : work && hungry ? 'it is hungry: feed it first'
        : order === 'TRACK' && !findTrackTarget(state, a) ? 'no scent to pick up nearby' : null);
    out.push(action(target, `dog-${order.toLowerCase()}`, label, face, cmdRun({ type: 'DOG_ORDER', order }), no));
  }
  return out;
}
