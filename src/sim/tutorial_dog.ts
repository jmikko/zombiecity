import type { GameState } from './game_state';
import { spawnAnimal } from './entities/animals';
import { FEED_GAP, TAME_FEEDS, playerDog } from './entities/dog_companion';
import { freeTileAhead } from './spawn_entities';
import { normalize } from '../core/vec';
import { viewLevel } from './entities/actor';
import { tileWalkable } from './world/tile_flags';
import { lineWalkable } from './world/raycast';
import type { Vec3 } from '../core/types';

/**
 * The tutorial's dog page: a stray called in front of the player and how far the player got
 * (taming it, then petting it or telling it to stay / giving it an order).
 */

/** Share of the page done once the dog is yours; petting it or giving it an order does the rest. */
export const DOG_OWNED_PROGRESS = 0.6;

const CALL_DIST = 1.3;   // tiles in front of you: inside feeding reach (2.2)

/** A spot about CALL_DIST in front of the player, else the nearest free tile ahead. */
function spotAhead(state: GameState): Vec3 | null {
  const a = state.player.actor;
  const z = viewLevel(a);
  const x = a.pos.x + a.facing.x * CALL_DIST;
  const y = a.pos.y + a.facing.y * CALL_DIST;
  const clear = tileWalkable(state.world, Math.floor(x), Math.floor(y), z) && lineWalkable(state.world, a.pos.x, a.pos.y, x, y, z);
  return clear ? { x, y, z } : freeTileAhead(state, 2);
}

/**
 * Calls a lone stray just ahead, within feeding reach (re-using a stray that is already around, so it stays a lone dog).
 * It has been fed once already: calm, and ready for its next meal. Returns the message to show.
 */
export function spawnTutorialDog(state: GameState): string {
  if (playerDog(state)) return 'You already have a dog. Sneak (C) and press F to pet it, or press F to tell it to stay.';
  const at = spotAhead(state);
  if (!at) return 'No free spot nearby for a dog.';
  const dog = state.animals.find((a) => a.type === 'FERAL_DOG' && !a.dead && !a.owned)
    ?? spawnAnimal(state, 'FERAL_DOG', at);
  dog.actor.pos = { ...at };
  dog.actor.level = at.z;
  dog.actor.vel = { x: 0, y: 0 };
  const p = state.player.actor;
  dog.actor.facing = normalize(p.pos.x - at.x, p.pos.y - at.y);
  dog.tame = Math.max(1, dog.tame ?? 0);
  dog.tameTick = state.tick - FEED_GAP * 60;
  dog.state = 'IDLE';
  dog.targetId = null;
  return `A thin stray trots over and sniffs at your pack. Someone fed it once before (${dog.tame}/${TAME_FEEDS}). Press F next to it to feed it.`;
}

/** 0..1 progress of the dog page. */
export function dogTutorialProgress(state: GameState): number {
  const dog = playerDog(state);
  if (!dog) {
    const tame = Math.max(0, ...state.animals.filter((a) => a.type === 'FERAL_DOG' && !a.dead).map((a) => a.tame ?? 0));
    return (Math.min(tame, TAME_FEEDS) / TAME_FEEDS) * DOG_OWNED_PROGRESS * 0.9;
  }
  const petted = (state.player.condition?.cooldowns.PetDog ?? 0) > state.clock.totalSeconds;
  return petted || dog.stay || dog.dogOrder ? 1 : DOG_OWNED_PROGRESS;
}
