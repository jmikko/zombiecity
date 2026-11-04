import { GAME_SECONDS_PER_DAY } from '../../core/clock';

/** Shared, dependency-light contract of the player's dog (orders, task state, hunger rule). */

/** Special orders; plain follow / stay use `AnimalState.stay`. */
export type DogOrder = 'TRACK' | 'HUNT';
export type DogCommand = DogOrder | 'FOLLOW' | 'STAY' | 'PET';

/** Progress of a TRACK / HUNT order (persisted on the dog; all times are ticks). */
export interface DogTask {
  /** Animal id (prey, game) or zombie actor id being tracked; null = still searching (HUNT). */
  targetId: number | null;
  targetKind: 'ANIMAL' | 'ZOMBIE' | null;
  /** Last known target position. */
  tx: number;
  ty: number;
  label: string;
  started: number;
  /** HUNT: the animal id of the carcass the dog is bringing back. */
  carrying: number | null;
  path: number[];
  pathIdx: number;
  repathAt: number;
  nextBark: number;
  nextNote: number;
  /** Recent dog positions (x, y pairs, newest last): the view's dotted scent trail. */
  trail: number[];
  /** Waiting for the player with its nose to the ground. */
  sniffing?: boolean;
}

export interface DogLike { fedAt?: number; }

/** A dog is hungry a third of a day after its last meal (feeding works again; no tracking or hunting). */
export function dogHungry(now: number, a: DogLike): boolean {
  return now - (a.fedAt ?? 0) > GAME_SECONDS_PER_DAY / 3;
}

const DIRS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];

/** Compass word for a world offset (x = east, y = south). */
export function compassDir(dx: number, dy: number): string {
  const k = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return DIRS[(k + 8) % 8] as string;
}
