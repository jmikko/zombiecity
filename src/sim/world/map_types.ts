import type { Vec3 } from '../../core/types';
import type { WorldGrid } from './chunk_manager';
import type { Rect } from './world_builder';
import type { ItemStack } from '../entities/inventory';

export interface ContainerSpawn {
  x: number; y: number; z: number; loot: ItemStack[];
  /** Guaranteed items: never thinned by the difficulty loot multiplier. */
  keep?: string[];
}

export interface ZombieSpawn { x: number; y: number; z: number; type: string; dormant: boolean; }

export interface NpcSpawn { x: number; y: number; z: number; archetype: string; groupId?: number; }

export interface BuildingInfo { id: number; kind: string; rect: Rect; floors: number; }

/** Output of any map builder (hand-made fixture or procedural generator). */
export interface MapResult {
  world: WorldGrid;
  playerSpawn: Vec3;
  containers: ContainerSpawn[];
  zombieSpawns: ZombieSpawn[];
  npcSpawns: NpcSpawn[];
  buildings: BuildingInfo[];
}
