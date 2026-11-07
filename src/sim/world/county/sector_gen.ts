import { Rng, hashSeed } from '../../../core/rng';
import type { WorldGrid } from '../chunk_manager';
import type { BuildingPlan } from '../building_gen';
import type { ContainerSpawn, NpcSpawn, ZombieSpawn } from '../map_types';
import { SECTOR_SIZE, sectorAt, type CountyPlan } from './county_plan';
import type { SectorCtx } from './sector_common';
import { genTownSector } from './sector_town';
import { genRuralSector } from './sector_rural';
import { genSpecialSector } from './sector_special';
import { addStoryLoot } from '../story_notes';
import { addSetPiece } from './set_pieces';
import { addDangerBonus, dangerDensityMult, dangerLootMult, sectorDanger } from './sector_danger';

/** Generate one 96 x 96 sector of the county into the world (deterministic per seed and position). */

export interface SectorOptions { density: number; lootMult: number; wantHome: boolean; }

export interface SectorResult {
  containers: ContainerSpawn[];
  zombieSpawns: ZombieSpawn[];
  npcSpawns: NpcSpawn[];
  buildings: BuildingPlan[];
  home: BuildingPlan | null;
  features: { key: string; x: number; y: number; z: number }[];
}

/** Building ids are unique county-wide: each sector owns a block of this many. */
export const BUILDING_IDS_PER_SECTOR = 80;

export function generateSector(world: WorldGrid, plan: CountyPlan, sx: number, sy: number, opts: SectorOptions): SectorResult {
  const sp = sectorAt(plan, sx, sy);
  if (!sp) throw new Error(`No sector ${sx},${sy}`);
  const danger = sectorDanger(sp.kind);
  const ctx: SectorCtx = {
    world, plan, sp, rng: new Rng(hashSeed(`sector:${plan.seed}:${sx}:${sy}`)),
    ox: sx * SECTOR_SIZE, oy: sy * SECTOR_SIZE, density: opts.density * dangerDensityMult(danger), lootMult: opts.lootMult * dangerLootMult(danger),
    containers: [], zombieSpawns: [], npcSpawns: [], buildings: [],
    nextBuildingId: (sx + sy * plan.size) * BUILDING_IDS_PER_SECTOR + 1, wantHome: opts.wantHome, home: null, features: [],
  };
  switch (sp.kind) {
    case 'DOWNTOWN': case 'TOWN': case 'SUBURB': case 'VILLAGE': genTownSector(ctx); break;
    case 'FARM': case 'FIELDS': case 'FOREST': case 'LAKE': genRuralSector(ctx); break;
    default: genSpecialSector(ctx);
  }
  addSetPiece(ctx);
  addDangerBonus(plan.seed, sx, sy, danger, ctx.containers);
  addStoryLoot(hashSeed(`story:${plan.seed}:${sx}:${sy}`), ctx.buildings, ctx.containers, ctx.home);
  return { containers: ctx.containers, zombieSpawns: ctx.zombieSpawns, npcSpawns: ctx.npcSpawns, buildings: ctx.buildings, home: ctx.home, features: ctx.features };
}
