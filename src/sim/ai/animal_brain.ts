import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import { dist, normalize } from '../../core/vec';
import { lineOfSight } from '../world/raycast';
import { moveActor } from '../entities/movement';
import { viewLevel, faceToward, type Actor } from '../entities/actor';
import { ANIMALS } from '../../data/animals_registry';
import type { AnimalState } from '../entities/animals';
import { livingHumans } from '../game_state';
import { damageZombie } from '../combat/damage';
import { inflictWound } from '../entities/body_health';
import { BodyRegionId } from '../../core/types';
import { dogIsCalm, playerDog, updateOwnedDog } from '../entities/dog_companion';
import { HARRY_SLOW } from '../entities/dog_hunt';

const DT = 1 / 60;

/** Update behavior for an individual animal. */
export function updateAnimalBrain(ctx: SimContext, a: AnimalState): void {
  if (a.dead || a.health <= 0) return;
  const def = ANIMALS[a.type];
  if (a.attackCooldown > 0) a.attackCooldown = Math.max(0, a.attackCooldown - DT);
  if (a.stateTimer > 0) a.stateTimer = Math.max(0, a.stateTimer - DT);

  switch (a.type) {
    case 'DEER':
    case 'RABBIT':
      updatePrey(ctx, a, def.fleeRadius ?? 10, def.speed);
      break;
    case 'FERAL_DOG':
      if (a.owned) { updateOwnedDog(ctx, a); break; }
      updateFeralDog(ctx, a, def.aggroRadius ?? 10, def.speed, def.attackDamage ?? 12);
      break;
    case 'CROW':
      updateCrow(ctx, a, def.fleeRadius ?? 6, def.speed, def.soundRadius ?? 10);
      break;
  }
}

function updatePrey(ctx: SimContext, a: AnimalState, fleeRadius: number, speed: number): void {
  const z = viewLevel(a.actor);
  let nearestThreat: Actor | null = null;
  let nearestDist = fleeRadius;

  for (const h of livingHumans(ctx.state)) {
    if (viewLevel(h.actor) !== z) continue;
    const d = dist(a.actor.pos.x, a.actor.pos.y, h.actor.pos.x, h.actor.pos.y);
    if (d < nearestDist && lineOfSight(ctx.state.world, a.actor.pos.x, a.actor.pos.y, h.actor.pos.x, h.actor.pos.y, z)) {
      nearestThreat = h.actor;
      nearestDist = d;
    }
  }

  for (const zm of ctx.state.zombies) {
    if (zm.actor.dead || viewLevel(zm.actor) !== z) continue;
    const d = dist(a.actor.pos.x, a.actor.pos.y, zm.actor.pos.x, zm.actor.pos.y);
    if (d < nearestDist && lineOfSight(ctx.state.world, a.actor.pos.x, a.actor.pos.y, zm.actor.pos.x, zm.actor.pos.y, z)) {
      nearestThreat = zm.actor;
      nearestDist = d;
    }
  }

  // A hunting dog is a threat too (a tracking one keeps downwind and quiet).
  const dog = playerDog(ctx.state);
  if (dog && dog.dogOrder === 'HUNT' && viewLevel(dog.actor) === z) {
    const d = dist(a.actor.pos.x, a.actor.pos.y, dog.actor.pos.x, dog.actor.pos.y);
    if (d < nearestDist * 0.7) { nearestThreat = dog.actor; nearestDist = d; }
  }
  if ((a.harriedUntil ?? -1) > ctx.state.tick) speed *= HARRY_SLOW;

  if (nearestThreat) {
    a.state = 'FLEE';
    a.fleeFrom = { x: nearestThreat.pos.x, y: nearestThreat.pos.y };
    a.stateTimer = 4.0;
  }

  if (a.state === 'FLEE' && a.fleeFrom) {
    const away = normalize(a.actor.pos.x - a.fleeFrom.x, a.actor.pos.y - a.fleeFrom.y);
    const step = speed * DT;
    moveActor(ctx.state.world, a.actor, away.x * step, away.y * step);
    faceToward(a.actor, a.actor.pos.x + away.x, a.actor.pos.y + away.y);
    if (a.stateTimer <= 0) {
      a.state = 'IDLE';
      a.fleeFrom = null;
    }
  } else {
    if (a.stateTimer <= 0 && ctx.state.rng.chance(0.02)) {
      const angle = ctx.state.rng.range(0, Math.PI * 2);
      a.actor.facing = { x: Math.cos(angle), y: Math.sin(angle) };
      a.stateTimer = ctx.state.rng.range(1.5, 3.5);
    }
    if (a.stateTimer > 0) {
      const wanderSpeed = speed * 0.25;
      moveActor(ctx.state.world, a.actor, a.actor.facing.x * wanderSpeed * DT, a.actor.facing.y * wanderSpeed * DT);
    }
  }
}

function updateFeralDog(ctx: SimContext, a: AnimalState, aggroRadius: number, speed: number, damage: number): void {
  const z = viewLevel(a.actor);
  const calm = dogIsCalm(ctx.state, a);
  if (calm && a.targetId !== null && !ctx.state.zombies.some((zm) => zm.actor.id === a.targetId)) { a.targetId = null; a.state = 'IDLE'; }
  if (a.targetId === null) {
    let nearest: Actor | null = null;
    let minD = aggroRadius;
    for (const h of calm ? [] : livingHumans(ctx.state)) {
      if (viewLevel(h.actor) !== z) continue;
      const d = dist(a.actor.pos.x, a.actor.pos.y, h.actor.pos.x, h.actor.pos.y);
      if (d < minD && lineOfSight(ctx.state.world, a.actor.pos.x, a.actor.pos.y, h.actor.pos.x, h.actor.pos.y, z)) {
        nearest = h.actor;
        minD = d;
      }
    }
    if (!nearest) {
      for (const zm of ctx.state.zombies) {
        if (zm.actor.dead || viewLevel(zm.actor) !== z) continue;
        const d = dist(a.actor.pos.x, a.actor.pos.y, zm.actor.pos.x, zm.actor.pos.y);
        if (d < minD && lineOfSight(ctx.state.world, a.actor.pos.x, a.actor.pos.y, zm.actor.pos.x, zm.actor.pos.y, z)) {
          nearest = zm.actor;
          minD = d;
        }
      }
    }
    if (nearest) {
      a.state = 'ATTACK';
      a.targetId = nearest.id;
    }
  }

  if (a.state === 'ATTACK' && a.targetId !== null) {
    const target = ctx.state.player.actor.id === a.targetId ? ctx.state.player.actor
      : ctx.state.npcs.find((n) => n.actor.id === a.targetId)?.actor
      ?? ctx.state.zombies.find((zm) => zm.actor.id === a.targetId)?.actor;

    if (!target || target.dead || viewLevel(target) !== z) {
      a.targetId = null;
      a.state = 'IDLE';
      return;
    }

    const d = dist(a.actor.pos.x, a.actor.pos.y, target.pos.x, target.pos.y);
    faceToward(a.actor, target.pos.x, target.pos.y);

    if (d > 1.1) {
      const step = speed * DT;
      const dir = normalize(target.pos.x - a.actor.pos.x, target.pos.y - a.actor.pos.y);
      moveActor(ctx.state.world, a.actor, dir.x * step, dir.y * step);
    } else if (a.attackCooldown <= 0) {
      a.attackCooldown = 1.2;
      emitSound(ctx, a.actor.pos, 'MELEE_HIT', a.actor.id, 8);
      if (target.kind === 'PLAYER' || target.kind === 'NPC') {
        const human = target.id === ctx.state.player.actor.id ? ctx.state.player : ctx.state.npcs.find((n) => n.actor.id === target.id);
        if (human) {
          const regions = [BodyRegionId.LegLeft, BodyRegionId.LegRight, BodyRegionId.ArmLeft, BodyRegionId.ArmRight];
          const reg = ctx.state.rng.pick(regions);
          const woundKind = ctx.state.rng.chance(0.5) ? 'SCRATCH' : 'LACERATION';
          inflictWound(human.body, reg, woundKind, ctx.state.rng);
          // Named source, so the death timeline says what did it.
          ctx.bus.emit('WOUND_INFLICTED', { victimId: human.actor.id, region: reg, type: woundKind, infectious: false, source: ANIMALS[a.type].name });
          if (human === ctx.state.player) {
            message(ctx, 'A feral dog leaps and bites you!', 'danger');
          }
        }
      } else if (target.kind === 'ZOMBIE') {
        const zombie = ctx.state.zombies.find((zm) => zm.actor.id === target.id);
        if (zombie) {
          damageZombie(ctx, zombie, damage, a.actor.id, 0.2);
        }
      }
    }
  } else {
    if (a.stateTimer <= 0 && ctx.state.rng.chance(0.02)) {
      const angle = ctx.state.rng.range(0, Math.PI * 2);
      a.actor.facing = { x: Math.cos(angle), y: Math.sin(angle) };
      a.stateTimer = ctx.state.rng.range(1.0, 3.0);
    }
    if (a.stateTimer > 0) {
      const step = speed * 0.3 * DT;
      moveActor(ctx.state.world, a.actor, a.actor.facing.x * step, a.actor.facing.y * step);
    }
  }
}

function updateCrow(ctx: SimContext, a: AnimalState, fleeRadius: number, speed: number, soundRadius: number): void {
  if (a.state === 'FLEE') {
    const step = speed * DT;
    a.actor.pos.x += a.actor.facing.x * step;
    a.actor.pos.y += a.actor.facing.y * step;
    if (a.stateTimer <= 0) {
      a.dead = true;
    }
    return;
  }

  const z = viewLevel(a.actor);
  let disturbed = false;
  for (const h of livingHumans(ctx.state)) {
    if (viewLevel(h.actor) === z && dist(a.actor.pos.x, a.actor.pos.y, h.actor.pos.x, h.actor.pos.y) < fleeRadius) {
      disturbed = true;
      break;
    }
  }
  if (!disturbed) {
    for (const zm of ctx.state.zombies) {
      if (!zm.actor.dead && viewLevel(zm.actor) === z && dist(a.actor.pos.x, a.actor.pos.y, zm.actor.pos.x, zm.actor.pos.y) < fleeRadius) {
        disturbed = true;
        break;
      }
    }
  }

  if (disturbed) {
    a.state = 'FLEE';
    a.stateTimer = 3.0;
    const angle = ctx.state.rng.range(0, Math.PI * 2);
    a.actor.facing = { x: Math.cos(angle), y: Math.sin(angle) };
    emitSound(ctx, a.actor.pos, 'ALARM', a.actor.id, soundRadius);
  }
}
