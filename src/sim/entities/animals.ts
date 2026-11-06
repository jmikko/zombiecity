import type { Vec2, Vec3 } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import { dist } from '../../core/vec';
import { ANIMALS, type AnimalType } from '../../data/animals_registry';
import { updateWildlife } from './wildlife';
import { createActor, type Actor } from './actor';
import type { GameState, Human } from '../game_state';
import { allocId } from '../game_state';
import { updateAnimalBrain } from '../ai/animal_brain';
import { addItem, countOf } from './inventory';
import { grantXp } from './skills_tracker';
import { skillsOf } from '../combat/combat_resolver';
import { startAction } from './actions';
import { updateDogs } from './dog_companion';
import type { DogOrder, DogTask } from './dog_shared';

export type AnimalStateKind = 'IDLE' | 'FLEE' | 'ATTACK' | 'DEAD';

export interface AnimalState {
  id: number;
  type: AnimalType;
  actor: Actor;
  health: number;
  maxHealth: number;
  state: AnimalStateKind;
  targetId: number | null;
  fleeFrom: Vec2 | null;
  stateTimer: number;
  attackCooldown: number;
  dead: boolean;
  butchered?: boolean;
  // ---- Dog companion (dog_companion.ts) ----
  tame?: number;         // feedings a stray has accepted
  tameTick?: number;     // tick of the last feeding
  owned?: boolean;       // the player's dog
  stay?: boolean;        // ordered to stay put
  morale?: number;       // 0..100, falls when unfed for a day
  fedAt?: number;        // game second of its last meal
  barkCooldown?: number;
  hurtCooldown?: number;
  dogOrder?: DogOrder;   // TRACK / HUNT (dog_orders.ts)
  dogTask?: DogTask;
  inVehicleId?: number;  // riding with the player (dog_ride.ts)
  // ---- Prey ----
  hitByPlayer?: number;  // tick the player last wounded it (a dog can track it)
  harriedUntil?: number; // tick: a hunting dog slows it until then
  fetched?: boolean;     // carcass brought back by your dog
}

const BUTCHER_BLADES = ['KitchenKnife', 'HuntingKnife', 'Machete', 'FireAxe'];

export function spawnAnimal(state: GameState, type: AnimalType, pos: Vec3): AnimalState {
  const def = ANIMALS[type];
  const id = allocId(state);
  const actor = createActor(id, 'ANIMAL', pos, def.radius);
  const animal: AnimalState = {
    id,
    type,
    actor,
    health: def.maxHealth,
    maxHealth: def.maxHealth,
    state: 'IDLE',
    targetId: null,
    fleeFrom: null,
    stateTimer: 0,
    attackCooldown: 0,
    dead: false,
    butchered: false,
  };
  state.animals.push(animal);
  return animal;
}

export function damageAnimal(
  ctx: SimContext,
  a: AnimalState,
  dmg: number,
  attackerId?: number,
): boolean {
  if (a.dead) return false;
  a.health = Math.max(0, a.health - dmg);
  if (a.health <= 0) {
    a.dead = true;
    a.actor.dead = true;
    a.state = 'DEAD';
    emitSound(ctx, a.actor.pos, 'MELEE_HIT', a.actor.id, 6);
    return true;
  }
  a.state = 'FLEE';
  a.stateTimer = 5.0;
  if (attackerId === ctx.state.player.actor.id) a.hitByPlayer = ctx.state.tick;
  if (attackerId !== undefined) {
    const attacker = ctx.state.player.actor.id === attackerId
      ? ctx.state.player.actor
      : ctx.state.npcs.find((n) => n.actor.id === attackerId)?.actor;
    if (attacker) {
      a.fleeFrom = { x: attacker.pos.x, y: attacker.pos.y };
    }
  }
  return false;
}

export function updateAnimals(ctx: SimContext, _dt: number): void {
  for (const a of ctx.state.animals) {
    updateAnimalBrain(ctx, a);
  }
  updateDogs(ctx);
  updateWildlife(ctx.state);
}

export function hasButcherBlade(h: Human): boolean {
  return BUTCHER_BLADES.some((b) => countOf(h.inventory.items, b) > 0);
}

export function canButcher(h: Human, a: AnimalState): boolean {
  if (!a.dead || a.butchered || (a.type === 'CROW' && !a.fetched)) return false;
  if (dist(h.actor.pos.x, h.actor.pos.y, a.actor.pos.x, a.actor.pos.y) > 1.8) return false;
  return hasButcherBlade(h);
}

export function startButcher(ctx: SimContext, h: Human, a: AnimalState): boolean {
  if (!canButcher(h, a)) {
    if (!hasButcherBlade(h)) {
      message(ctx, 'You need a knife or blade to butcher a carcass.', 'warn');
    }
    return false;
  }
  startAction(h, { kind: 'BUTCHER', duration: 10, animalId: a.id });
  return true;
}

export function finishButcher(ctx: SimContext, h: Human, animalId: number): void {
  const a = ctx.state.animals.find((it) => it.id === animalId);
  if (!a || a.butchered) return;
  a.butchered = true;
  const def = ANIMALS[a.type];
  for (const loot of def.loot) {
    addItem(h.inventory.items, loot.itemId, loot.count);
  }
  const s = skillsOf(h);
  if (s) {
    grantXp(s, 'Foraging', 15);
    grantXp(s, 'Trapping', 10);
  }
  message(ctx, `Butchered ${def.name}. Collected fresh meat and hide.`, 'good');
}
