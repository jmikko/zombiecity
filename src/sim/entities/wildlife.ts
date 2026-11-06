import type { GameState } from '../game_state';
import { TileFlags } from '../../core/types';
import { dist } from '../../core/vec';
import { FloorMat } from '../../data/materials';
import type { AnimalType } from '../../data/animals_registry';
import { tileWalkable } from '../world/tile_flags';
import { viewLevel } from './actor';
import { spawnAnimal, type AnimalState } from './animals';

/**
 * Wildlife on the big maps. Every 10 game minutes deer, rabbits and crows may appear on open
 * outdoor ground 24–44 tiles from the player (out of sight range), up to a few near you at a time:
 * deer and rabbits in forest and on meadows / fields, crows anywhere outdoors (roads included).
 * Wild animals and carcasses left far behind, and crows that flew off, are dropped, so the list
 * stays small on a 1152² county. Lone strays come from dog_companion.ts.
 */

export const WILDLIFE_INTERVAL = 600;   // ticks (10 game minutes)
const WILDLIFE_PHASE = 300;
export const WILDLIFE_NEAR = 60;        // tiles: "near you" for the cap
export const WILDLIFE_CAP = { county: 6, neighborhood: 3 } as const;
export const DESPAWN_RANGE = 130;       // tiles (a dog can track a wounded animal ≤ 120)
const SPAWN_MIN = 24;
const SPAWN_MAX = 44;

const WILD = new Set<number>([FloorMat.FOREST]);
const OPEN = new Set<number>([FloorMat.GRASS, FloorMat.DIRT, FloorMat.FIELD, FloorMat.SAND]);
const PAVED = new Set<number>([FloorMat.ASPHALT, FloorMat.SIDEWALK, FloorMat.GRAVEL, FloorMat.ROAD_LINE]);

/** True for an outdoor ground-floor tile an animal can stand on. */
function freeOutdoor(state: GameState, x: number, y: number): boolean {
  const w = state.world;
  return w.has(x, y, 0, TileFlags.SOLID_FLOOR) && !w.has(x, y, 0, TileFlags.INTERIOR_TILE)
    && !w.has(x, y, 0, TileFlags.BLOCKS_MOVEMENT) && w.get('furnitureId', x, y, 0) === 0 && tileWalkable(w, x, y, 0);
}

/** What lives on this floor: [type, weight, group size min, max]. */
function faunaFor(floor: number): Array<[AnimalType, number, number, number]> {
  if (WILD.has(floor)) return [['DEER', 0.45, 1, 3], ['RABBIT', 0.35, 1, 2], ['CROW', 0.2, 1, 3]];
  if (OPEN.has(floor)) return [['RABBIT', 0.45, 1, 2], ['CROW', 0.35, 1, 4], ['DEER', 0.2, 1, 2]];
  if (PAVED.has(floor)) return [['CROW', 1, 1, 3]];
  return [];
}

/** Is someone still interested in this animal (your dog's quarry or catch)? */
function referenced(state: GameState, a: AnimalState): boolean {
  return state.animals.some((d) => d.owned && !!d.dogTask
    && (d.dogTask.carrying === a.id || (d.dogTask.targetKind === 'ANIMAL' && d.dogTask.targetId === a.id)));
}

/** Drops wild animals / carcasses far behind and crows that have flown off. */
function pruneWildlife(state: GameState): void {
  const p = state.player.actor.pos;
  const keep = (a: AnimalState): boolean => {
    if (a.owned || (a.tame ?? 0) > 0 || referenced(state, a)) return true;
    if (a.type === 'CROW' && a.dead && !a.fetched && a.health > 0) return false;   // flew away
    return dist(a.actor.pos.x, a.actor.pos.y, p.x, p.y) <= DESPAWN_RANGE;
  };
  const list = state.animals;
  let n = 0;
  for (const a of list) if (keep(a)) list[n++] = a;
  list.length = n;
}

function trySpawn(state: GameState, cap: number): void {
  const p = state.player.actor;
  const near = state.animals.filter((a) => !a.owned && !a.dead && a.type !== 'FERAL_DOG'
    && dist(a.actor.pos.x, a.actor.pos.y, p.pos.x, p.pos.y) < WILDLIFE_NEAR).length;
  if (near >= cap) return;
  const rng = state.rng;
  for (let k = 0; k < 8; k++) {
    const ang = rng.range(0, Math.PI * 2);
    const r = rng.range(SPAWN_MIN, SPAWN_MAX);
    const x = Math.floor(p.pos.x + Math.cos(ang) * r);
    const y = Math.floor(p.pos.y + Math.sin(ang) * r);
    if (!freeOutdoor(state, x, y)) continue;
    const fauna = faunaFor(state.world.get('floorId', x, y, 0));
    if (!fauna.length) continue;
    const [type, , lo, hi] = rng.weighted(fauna, (f) => f[1]);
    const n = Math.min(cap - near, rng.int(lo, hi));
    for (let i = 0; i < n; i++) {
      const gx = x + (i === 0 ? 0 : Math.round(rng.range(-1.5, 1.5)));
      const gy = y + (i === 0 ? 0 : Math.round(rng.range(-1.5, 1.5)));
      if (i > 0 && !freeOutdoor(state, gx, gy)) continue;
      spawnAnimal(state, type, { x: gx + 0.5, y: gy + 0.5, z: 0 });
    }
    return;
  }
}

/** Per-tick wildlife upkeep (called from updateAnimals). */
export function updateWildlife(state: GameState): void {
  if (state.mapKind !== 'county' && state.mapKind !== 'neighborhood') return;
  if (state.tick % WILDLIFE_INTERVAL !== WILDLIFE_PHASE) return;
  pruneWildlife(state);
  const p = state.player.actor;
  if (p.dead || viewLevel(p) !== 0) return;
  trySpawn(state, WILDLIFE_CAP[state.mapKind]);
}
