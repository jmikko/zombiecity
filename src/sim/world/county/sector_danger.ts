import { Rng, hashSeed } from '../../../core/rng';
import type { ContainerSpawn } from '../map_types';
import type { SectorKind } from './county_plan';

/**
 * Risk and reward per sector: the dense, fortified places (downtown, the prison,
 * Fort Halden) hold more of the dead and much better loot than a quiet farm.
 * Danger 0 (wilderness) .. 3 (deadly). Loot stacks scale up with danger and
 * danger ≥ 2 containers may hold a bonus find (ammo, medicine) from their own
 * seeded stream, so the sector's generation RNG is untouched.
 */

export const SECTOR_DANGER: Record<SectorKind, number> = {
  DOWNTOWN: 3, PRISON: 3, MILITARY: 3,
  TOWN: 2, INDUSTRIAL: 2, RADIO: 2,
  SUBURB: 1, VILLAGE: 1, TRAILER_PARK: 1, TRUCK_STOP: 1,
  FARM: 0, FIELDS: 0, FOREST: 0, LAKE: 0,
};

export const DANGER_NAMES = ['Quiet', 'Risky', 'Dangerous', 'Deadly'] as const;

export const sectorDanger = (kind: SectorKind): number => SECTOR_DANGER[kind] ?? 0;

/** Loot stack multiplier (never below 1, so quiet places are unchanged). */
export const dangerLootMult = (danger: number): number => 1 + 0.12 * danger;

/** Zombie density multiplier: only the deadly sectors are more crowded. */
export const dangerDensityMult = (danger: number): number => (danger >= 3 ? 1.3 : 1);

const BONUS: { itemId: string; count: [number, number] }[] = [
  { itemId: 'Ammo9mm', count: [6, 15] }, { itemId: 'ShotgunShells', count: [3, 8] },
  { itemId: 'Bandage', count: [2, 4] }, { itemId: 'Disinfectant', count: [1, 1] },
  { itemId: 'Painkillers', count: [1, 2] }, { itemId: 'Antibiotics', count: [1, 1] },
];

/** Add bonus finds to a dangerous sector's containers (deterministic per sector). */
export function addDangerBonus(seed: number, sx: number, sy: number, danger: number, containers: ContainerSpawn[]): number {
  if (danger < 2) return 0;
  const rng = new Rng(hashSeed(`danger:${seed}:${sx}:${sy}`));
  let n = 0;
  for (const c of containers) {
    if (!rng.chance(0.06 * danger)) continue;
    const b = rng.pick(BONUS);
    c.loot.push({ itemId: b.itemId, count: rng.int(b.count[0], b.count[1]) });
    n++;
  }
  return n;
}
