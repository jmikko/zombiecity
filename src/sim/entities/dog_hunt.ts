import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState } from '../game_state';
import { dist } from '../../core/vec';
import { ANIMALS } from '../../data/animals_registry';
import { faceToward, viewLevel } from './actor';
import { damageAnimal, type AnimalState } from './animals';
import { grantXp } from './skills_tracker';
import { dogHungry, type DogTask } from './dog_shared';
import { dogMoveTo, finish, softBark } from './dog_orders';

/**
 * HUNT order: the dog runs down rabbits and grounded crows within 30 tiles of you, kills them and
 * drops the carcass at your feet (butcher it as usual: Foraging / Trapping XP on delivery). Deer
 * are harried instead (bitten and slowed) so you can catch up and shoot. Chasing makes the dog
 * hungry twice as fast and each kill costs another game hour of its meal; a hungry dog stops.
 * It never goes for zombies on its own (defending you is handled before any order).
 */

export const HUNT_RANGE = 30;
const HUNT_GIVE_UP = 35;
export const HUNT_SPEED = ANIMALS.FERAL_DOG.speed * 1.25;
export const DOG_BITE = 6;
export const HARRY_SLOW = 0.45;
const HARRY_TICKS = 90;
const KILL_HUNGER = 3600;
export const FETCH_XP = { Foraging: 8, Trapping: 6 } as const;

function isGame(an: AnimalState): boolean {
  if (an.dead || an.owned) return false;
  return an.type === 'RABBIT' || an.type === 'DEER' || (an.type === 'CROW' && an.state !== 'FLEE');
}

/** The nearest huntable animal within HUNT_RANGE of the player, on the dog's floor. */
export function findGame(state: GameState, dog: AnimalState): AnimalState | null {
  const p = state.player.actor.pos;
  const z = viewLevel(dog.actor);
  let best: AnimalState | null = null;
  let bd = Infinity;
  for (const an of state.animals) {
    if (!isGame(an) || viewLevel(an.actor) !== z || dist(an.actor.pos.x, an.actor.pos.y, p.x, p.y) > HUNT_RANGE) continue;
    const d = dist(an.actor.pos.x, an.actor.pos.y, dog.actor.pos.x, dog.actor.pos.y);
    if (d < bd) { bd = d; best = an; }
  }
  return best;
}

function deliver(ctx: SimContext, a: AnimalState, t: DogTask, c: AnimalState): void {
  const p = ctx.state.player;
  const pp = p.actor.pos;
  const dx = a.actor.pos.x - pp.x;
  const dy = a.actor.pos.y - pp.y;
  const n = Math.hypot(dx, dy) || 1;
  c.actor.pos = { x: pp.x + (dx / n) * 0.5, y: pp.y + (dy / n) * 0.5, z: p.actor.level };
  c.actor.level = p.actor.level;
  c.fetched = true;
  t.carrying = null;
  t.targetId = null;
  a.morale = Math.min(100, (a.morale ?? 80) + 3);
  grantXp(p.skills, 'Foraging', FETCH_XP.Foraging);
  grantXp(p.skills, 'Trapping', FETCH_XP.Trapping);
  message(ctx, `Your dog drops a ${ANIMALS[c.type].name.toLowerCase()} at your feet, tail wagging.`, 'good');
}

function bringBack(ctx: SimContext, a: AnimalState, t: DogTask): void {
  const s = ctx.state;
  const c = s.animals.find((it) => it.id === t.carrying);
  if (!c || c.butchered) { t.carrying = null; return; }
  const f = a.actor.facing;
  c.actor.pos = { x: a.actor.pos.x + f.x * 0.35, y: a.actor.pos.y + f.y * 0.35, z: a.actor.pos.z };
  c.actor.level = a.actor.level;
  const pp = s.player.actor.pos;
  if (dist(a.actor.pos.x, a.actor.pos.y, pp.x, pp.y) <= 1.4) deliver(ctx, a, t, c);
  else dogMoveTo(ctx, a, t, pp.x, pp.y, ANIMALS.FERAL_DOG.speed);
}

function bite(ctx: SimContext, a: AnimalState, t: DogTask, prey: AnimalState): void {
  const s = ctx.state;
  if (prey.type === 'DEER') {
    a.attackCooldown = 1.5;
    damageAnimal(ctx, prey, 1, a.actor.id);
    prey.fleeFrom = { x: a.actor.pos.x, y: a.actor.pos.y };
    softBark(ctx, a, t);
    return;
  }
  a.attackCooldown = 0.8;
  if (!damageAnimal(ctx, prey, DOG_BITE, a.actor.id)) { prey.fleeFrom = { x: a.actor.pos.x, y: a.actor.pos.y }; return; }
  t.carrying = prey.id;
  t.targetId = null;
  a.fedAt = (a.fedAt ?? s.clock.totalSeconds) - KILL_HUNGER;
}

export function updateHunt(ctx: SimContext, a: AnimalState, t: DogTask): void {
  const s = ctx.state;
  if (t.carrying !== null) { t.sniffing = false; bringBack(ctx, a, t); return; }
  if (dogHungry(s.clock.totalSeconds, a)) { finish(ctx, a, 'Your dog is worn out and hungry. It stops hunting.', 'warn'); return; }
  const pp = s.player.actor.pos;
  let prey = t.targetId !== null ? s.animals.find((an) => an.id === t.targetId) ?? null : null;
  if (prey && (!isGame(prey) || viewLevel(prey.actor) !== viewLevel(a.actor)
    || dist(prey.actor.pos.x, prey.actor.pos.y, pp.x, pp.y) > HUNT_GIVE_UP)) {
    if (!prey.dead && prey.type !== 'CROW') message(ctx, `The ${ANIMALS[prey.type].name.toLowerCase()} got away from your dog.`, 'info');
    prey = null;
  }
  if (!prey && s.tick % 30 === a.id % 30) prey = findGame(s, a);
  t.targetId = prey?.id ?? null;
  if (!prey) {
    // Nose down, quartering near you until something turns up.
    t.sniffing = true;
    if (dist(a.actor.pos.x, a.actor.pos.y, pp.x, pp.y) > 3) dogMoveTo(ctx, a, t, pp.x, pp.y, ANIMALS.FERAL_DOG.speed * 0.7);
    return;
  }
  t.sniffing = false;
  t.label = ANIMALS[prey.type].name.toLowerCase();
  t.tx = prey.actor.pos.x;
  t.ty = prey.actor.pos.y;
  a.fedAt = (a.fedAt ?? s.clock.totalSeconds) - 1;   // the chase: hunger runs twice as fast
  const d = dist(a.actor.pos.x, a.actor.pos.y, t.tx, t.ty);
  if (prey.type === 'DEER' && d < 2.5) prey.harriedUntil = s.tick + HARRY_TICKS;
  if (d > 0.8) dogMoveTo(ctx, a, t, t.tx, t.ty, HUNT_SPEED);
  else faceToward(a.actor, t.tx, t.ty);
  if (d <= 1.0 && a.attackCooldown <= 0) bite(ctx, a, t, prey);
}
