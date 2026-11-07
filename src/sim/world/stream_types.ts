import type { ZombieType } from '../../data/zombies_registry';
import type { Container, ItemStack } from '../entities/inventory';
import type { ZombieOutfit } from './story_types';
import type { FormerSelf } from './fallen';
import type { NpcState } from '../game_state';

/** Serializable bookkeeping for the streamed county world. */

/** A zombie parked in an inactive chunk (re-spawned when the chunk wakes up). */
export interface FrozenZombie { type: ZombieType; x: number; y: number; z: number; hp: number; dormant: boolean; outfit?: ZombieOutfit; carried?: ItemStack[]; former?: FormerSelf; }

/** Everything parked in one inactive chunk. */
export interface FrozenChunk { zombies: FrozenZombie[]; npcs: NpcState[]; containers: Container[]; }

/** A parked zombie drawn by a loud noise, walking (abstractly) toward it. */
export interface Migrant { type: ZombieType; x: number; y: number; hp: number; tx: number; ty: number; outfit?: ZombieOutfit; carried?: ItemStack[]; former?: FormerSelf; }

export interface StreamState {
  /** Sector indices (sx + sy * size) already generated, ascending. */
  generated: number[];
  /** Chunk indices currently simulated, ascending. */
  active: number[];
  /** Parked content per chunk index. */
  frozen: Record<string, FrozenChunk>;
  migrants: Migrant[];
  /** Sector that holds the player's home. */
  homeSector: number;
}
