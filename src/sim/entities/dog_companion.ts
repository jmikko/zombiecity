import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, Human } from '../game_state';
import { GAME_SECONDS_PER_DAY } from '../../core/clock';
import { TileFlags } from '../../core/types';
import { dist, normalize } from '../../core/vec';
import { ANIMALS } from '../../data/animals_registry';
import { ITEMS } from '../../data/items_registry';
import { countOf, removeItem } from './inventory';
import { faceToward, viewLevel } from './actor';
import { moveActor } from './movement';
import { spawnAnimal, type AnimalState } from './animals';
import { damageZombie } from '../combat/damage';
import { dogHungry } from './dog_shared';
import { clearDogOrder, dropCarried, orderDog, updateDogOrder } from './dog_orders';
import { mournDog, petDog, petProblem } from './dog_mood';
import { unboardDog, updateDogRide } from './dog_ride';

/**
 * The player's dog. A lone feral dog (no pack within 12 tiles) offered Dog Food / Raw Meat three
 * times within a few minutes becomes the player's dog (one at a time). It follows (or stays),
 * barks when zombies come within 14 tiles, bites zombies that go for the player, needs a meal
 * every game day (morale) and can be killed. Strays wander in every 8 game hours on the big maps.
 * Orders (track / hunt) live in dog_orders.ts / dog_hunt.ts, petting and company in dog_mood.ts,
 * riding in vehicles in dog_ride.ts.
 */

const DT = 1 / 60;
export const TAME_FEEDS = 3;
export const FEED_GAP = 10;          // sim seconds between two feedings of a stray
export const TAME_WINDOW = 240;      // sim seconds: a stray forgets you after this
export const PACK_RADIUS = 12;
export const ALERT_RADIUS = 14;
export const BARK_COOLDOWN = 25;
export const FEED_REACH = 2.2;
export const DOG_FOODS = ['DogFood', 'RawMeat'] as const;
const STRAY_INTERVAL = 8 * 3600;     // game seconds
const STRAY_PHASE = 6 * 3600;        // 06:00, 14:00, 22:00

export function playerDog(state: GameState): AnimalState | null {
  return state.animals?.find((a) => a.owned && !a.dead) ?? null;
}

export function isLoneDog(state: GameState, a: AnimalState): boolean {
  return !state.animals.some((o) => o !== a && o.type === 'FERAL_DOG' && !o.dead && !o.owned
    && dist(o.actor.pos.x, o.actor.pos.y, a.actor.pos.x, a.actor.pos.y) < PACK_RADIUS);
}

/** Fed strays (and your own dog) leave humans alone. */
export function dogIsCalm(state: GameState, a: AnimalState): boolean {
  return !!a.owned || ((a.tame ?? 0) > 0 && state.tick - (a.tameTick ?? -1e9) < TAME_WINDOW * 60);
}

function foodFor(h: Human): string | null {
  return DOG_FOODS.find((f) => countOf(h.inventory.items, f) > 0) ?? null;
}

const hungry = (state: GameState, a: AnimalState): boolean => dogHungry(state.clock.totalSeconds, a);

/** What your dog is doing, for prompts: "following", "staying", "tracking", "hunting". */
export function dogOrderName(a: AnimalState): string {
  return a.dogOrder === 'TRACK' ? 'tracking' : a.dogOrder === 'HUNT' ? 'hunting' : a.stay ? 'staying' : 'following';
}

function ownedDogLabel(state: GameState, h: Human, a: AnimalState, food: string | null, name: string): string {
  if (h.actor.stance === 'SNEAK' && !petProblem(state, h, a)) return 'Pet your dog';
  if (food && hungry(state, a)) return `Feed your dog (${name})`;
  const now = dogOrderName(a);
  if (a.dogOrder) return `Call your dog back (${now})`;
  return a.stay ? `Call your dog to follow (${now})` : `Tell your dog to stay (${now})`;
}

/** The dog an F press would address, with its prompt (null = none in reach / nothing to do). */
export function dogInteractable(state: GameState, h: Human): { label: string; score: number; animalId: number } | null {
  let best: AnimalState | null = null;
  let bestD = FEED_REACH;
  for (const a of state.animals ?? []) {
    if (a.type !== 'FERAL_DOG' || a.dead || viewLevel(a.actor) !== viewLevel(h.actor)) continue;
    const d = dist(a.actor.pos.x, a.actor.pos.y, h.actor.pos.x, h.actor.pos.y);
    if (d < bestD) { best = a; bestD = d; }
  }
  if (!best) return null;
  const food = foodFor(h);
  const name = food ? ITEMS.get(food)?.name ?? food : '';
  if (best.owned) return { label: ownedDogLabel(state, h, best, food, name), score: bestD, animalId: best.id };
  return food ? { label: `Offer ${name} to the stray dog (${best.tame ?? 0}/${TAME_FEEDS})`, score: bestD, animalId: best.id } : null;
}

/** F at a dog: feed / tame a stray, pet (sneaking) or feed your dog, call it back, or toggle stay / follow. */
export function interactDog(ctx: SimContext, h: Human, animalId: number): void {
  const s = ctx.state;
  const a = s.animals.find((it) => it.id === animalId);
  if (!a || a.dead) return;
  const food = foodFor(h);
  if (a.owned) {
    if (h.actor.stance === 'SNEAK' && !petProblem(s, h, a)) { petDog(ctx, h, a); return; }
    if (food && hungry(s, a)) {
      removeItem(h.inventory.items, food, 1);
      a.fedAt = s.clock.totalSeconds;
      a.morale = Math.min(100, (a.morale ?? 80) + 35);
      message(ctx, 'Your dog wolfs down the food and wags its tail.', 'good');
    } else {
      orderDog(ctx, a, a.dogOrder || a.stay ? 'FOLLOW' : 'STAY');
    }
    return;
  }
  if (!food) return;
  if (!isLoneDog(s, a)) { message(ctx, 'The pack dog snarls and will not come near you.', 'warn'); return; }
  if (playerDog(s)) { message(ctx, 'You already have a dog.', 'warn'); return; }
  const since = (s.tick - (a.tameTick ?? -1e9)) / 60;
  if (since < FEED_GAP) { message(ctx, 'The dog is still eating. Give it a moment.', 'info'); return; }
  removeItem(h.inventory.items, food, 1);
  a.tame = since > TAME_WINDOW ? 1 : (a.tame ?? 0) + 1;
  a.tameTick = s.tick;
  a.state = 'IDLE';
  a.targetId = null;
  if (a.tame < TAME_FEEDS) {
    message(ctx, `The stray dog gulps the food and watches you warily (${a.tame}/${TAME_FEEDS}).`, 'good');
    return;
  }
  a.owned = true;
  a.stay = false;
  a.morale = 80;
  a.fedAt = s.clock.totalSeconds;
  message(ctx, 'The dog licks your hand. It is your dog now! (F: stay / follow, feed it daily.)', 'good');
}

function dogDies(ctx: SimContext, a: AnimalState, why: string): void {
  a.health = 0;
  a.dead = true;
  a.actor.dead = true;
  a.state = 'DEAD';
  unboardDog(ctx, a, false);
  dropCarried(ctx.state, a);
  clearDogOrder(a);
  if (a.owned) mournDog(ctx);
  message(ctx, why, 'danger');
}

/** Per-tick brain of the player's dog. */
export function updateOwnedDog(ctx: SimContext, a: AnimalState): void {
  const s = ctx.state;
  const p = s.player;
  const d0 = ANIMALS.FERAL_DOG;
  const z = viewLevel(a.actor);
  a.barkCooldown = Math.max(0, (a.barkCooldown ?? 0) - DT);
  a.hurtCooldown = Math.max(0, (a.hurtCooldown ?? 0) - DT);
  const ax = a.actor.pos.x;
  const ay = a.actor.pos.y;
  // Warn: growl / bark at zombies within 14 tiles (checked twice a second).
  if (s.tick % 30 === a.id % 30 && a.barkCooldown <= 0) {
    const near = s.zombies.filter((zz) => !zz.actor.dead && viewLevel(zz.actor) === z
      && dist(zz.actor.pos.x, zz.actor.pos.y, ax, ay) < ALERT_RADIUS).length;
    if (near > 0) {
      a.barkCooldown = BARK_COOLDOWN;
      emitSound(ctx, a.actor.pos, 'DOG_BARK', a.actor.id);
      if (!p.actor.dead && dist(ax, ay, p.actor.pos.x, p.actor.pos.y) < 40) {
        message(ctx, `Your dog growls and barks — ${near} zombie${near > 1 ? 's' : ''} close by!`, 'warn');
      }
    }
  }
  if (updateDogRide(ctx, a)) return;
  // Zombies in contact maul the dog.
  for (const zz of s.zombies) {
    if (zz.actor.dead || zz.ai.mode === 'DORMANT' || zz.ai.mode === 'PRONE' || viewLevel(zz.actor) !== z) continue;
    if (a.hurtCooldown > 0 || dist(zz.actor.pos.x, zz.actor.pos.y, ax, ay) > 0.9) continue;
    a.hurtCooldown = 1.5;
    a.health -= 3;
    if (a.health <= 0) { dogDies(ctx, a, 'Your dog has been torn apart by the dead!'); return; }
  }
  // Defend the player: bite zombies going for them (or for the dog), unless badly hurt.
  let target: (typeof s.zombies)[number] | null = null;
  if (a.health > a.maxHealth * 0.3 && !p.actor.dead) {
    let best = 8;
    for (const zz of s.zombies) {
      if (zz.actor.dead || viewLevel(zz.actor) !== z) continue;
      const toPlayer = dist(zz.actor.pos.x, zz.actor.pos.y, p.actor.pos.x, p.actor.pos.y);
      const toDog = dist(zz.actor.pos.x, zz.actor.pos.y, ax, ay);
      const threat = (zz.ai.targetId === p.actor.id && (zz.ai.mode === 'ATTACK' || zz.ai.mode === 'PURSUE') && toPlayer < 3) || toDog < 1.5;
      if (threat && toDog < best) { best = toDog; target = zz; }
    }
  }
  if (target) {
    a.state = 'ATTACK';
    a.targetId = target.actor.id;
    const tp = target.actor.pos;
    faceToward(a.actor, tp.x, tp.y);
    if (dist(ax, ay, tp.x, tp.y) > 1.0) {
      const dir = normalize(tp.x - ax, tp.y - ay);
      moveActor(s.world, a.actor, dir.x * d0.speed * DT, dir.y * d0.speed * DT);
    } else if (a.attackCooldown <= 0) {
      a.attackCooldown = 1.0;
      emitSound(ctx, a.actor.pos, 'MELEE_HIT', a.actor.id, 6);
      damageZombie(ctx, target, 0.7, a.actor.id, 0.25);
    }
    return;
  }
  a.state = 'IDLE';
  a.targetId = null;
  if (a.dogOrder && updateDogOrder(ctx, a)) return;
  if (a.stay || p.actor.dead || p.inVehicleId !== null) return;
  const pp = p.actor.pos;
  const d = dist(ax, ay, pp.x, pp.y);
  if ((viewLevel(p.actor) !== z || d > 30) && p.actor.stairRun === -1) {
    // Lost track of you: it catches up on its own (off screen).
    a.actor.pos = { x: pp.x - p.actor.facing.x * 0.8, y: pp.y - p.actor.facing.y * 0.8, z: p.actor.level };
    a.actor.level = p.actor.level;
    return;
  }
  if (d > 2.2) {
    const dir = normalize(pp.x - ax, pp.y - ay);
    const v = d0.speed * (d > 6 ? 1.1 : 0.7);
    moveActor(s.world, a.actor, dir.x * v * DT, dir.y * v * DT);
    faceToward(a.actor, pp.x, pp.y);
  }
}

/** Once a game minute: hunger, morale, healing and desertion of the player's dog. */
function dogNeeds(ctx: SimContext, a: AnimalState): void {
  const now = ctx.state.clock.totalSeconds;
  const since = now - (a.fedAt ?? now);
  const day = GAME_SECONDS_PER_DAY;
  if (since >= day && since - 60 < day) message(ctx, 'Your dog whines — it needs feeding.', 'warn');
  if (since > day) a.morale = Math.max(0, (a.morale ?? 80) - 4 / 60);
  else a.morale = Math.min(100, (a.morale ?? 80) + 0.5 / 60);
  if (since > 3 * day) {
    a.health -= 2 / 60;
    if (a.health <= 0) { dogDies(ctx, a, 'Your dog has starved to death.'); return; }
  } else if (since < day / 2) a.health = Math.min(a.maxHealth, a.health + 0.1);
  if ((a.morale ?? 80) <= 10) {
    unboardDog(ctx, a, false);
    dropCarried(ctx.state, a);
    clearDogOrder(a);
    a.owned = false;
    a.tame = 0;
    a.stay = false;
    message(ctx, 'Hungry and neglected, your dog runs off to fend for itself.', 'danger');
  }
}

/** A lone stray wanders in near the player (big maps, every 8 game hours, if no dog yet). */
function maybeSpawnStray(ctx: SimContext): void {
  const s = ctx.state;
  if (s.mapKind !== 'county' && s.mapKind !== 'neighborhood') return;
  if (s.clock.totalSeconds % STRAY_INTERVAL !== STRAY_PHASE || !s.animals) return;
  const p = s.player.actor;
  if (p.dead || viewLevel(p) !== 0 || playerDog(s)) return;
  const strays = s.animals.filter((a) => a.type === 'FERAL_DOG' && !a.dead && dist(a.actor.pos.x, a.actor.pos.y, p.pos.x, p.pos.y) < 60);
  if (strays.length >= 2) return;
  for (let k = 0; k < 12; k++) {
    const ang = s.rng.range(0, Math.PI * 2);
    const r = s.rng.range(18, 26);
    const x = Math.floor(p.pos.x + Math.cos(ang) * r);
    const y = Math.floor(p.pos.y + Math.sin(ang) * r);
    const w = s.world;
    if (!w.has(x, y, 0, TileFlags.SOLID_FLOOR) || w.has(x, y, 0, TileFlags.INTERIOR_TILE)
      || w.has(x, y, 0, TileFlags.BLOCKS_MOVEMENT) || w.get('furnitureId', x, y, 0) !== 0) continue;
    spawnAnimal(s, 'FERAL_DOG', { x: x + 0.5, y: y + 0.5, z: 0 });
    return;
  }
}

/** Per-tick bookkeeping (called from updateAnimals). */
export function updateDogs(ctx: SimContext): void {
  const s = ctx.state;
  const dog = playerDog(s);
  if (dog && s.tick % 60 === 0) dogNeeds(ctx, dog);
  maybeSpawnStray(ctx);
}
