import { BodyRegionId } from '../core/types';

import type { WeaponKind } from './item_types';

export type ZombieType = 'SHAMBLER' | 'SPRINTER' | 'BRUTE' | 'SCREAMER' | 'CRAWLER' | 'RIOT' | 'BLOATER' | 'STALKER' | 'SOLDIER';

export interface ZombieDef {
  type: ZombieType;
  name: string;
  speed: number;            // pursuit speed, tiles / sim second
  wanderSpeed: number;
  hp: number;               // in weapon damage units
  hearing: number;          // multiplier on sound radius
  sightRange: number;       // tiles at full daylight
  sightConeDeg: number;
  attackRange: number;      // centre-to-centre reach beyond touching (tiles)
  attackInterval: number;   // sim seconds between attacks
  damageMult: number;       // wound severity multiplier
  barricadeMult: number;    // damage vs doors / windows / barricades
  shovesToKnockdown: number;// 1 = normal; 2 = immune to a single shove
  permanentlyProne: boolean;
  targetRegions: BodyRegionId[] | null; // null = default distribution
  screamRadius: number;     // 0 = does not scream
  screamPause: number;
  radius: number;
  color: number;
  spawnWeight: number;
  armor?: Partial<Record<WeaponKind, number>>; // damage multipliers by weapon kind
  burst?: boolean;          // bursts into infectious bile on death
  lightSeeker?: boolean;    // spots flashlight beams from far away, any direction
}

const LOWER = [BodyRegionId.FootLeft, BodyRegionId.FootRight, BodyRegionId.LegLeft, BodyRegionId.LegRight];

export const ZOMBIES: Record<ZombieType, ZombieDef> = {
  SHAMBLER: {
    type: 'SHAMBLER', name: 'Shambler', speed: 1.6, wanderSpeed: 0.55, hp: 3.0, hearing: 1.0,
    sightRange: 11, sightConeDeg: 120, attackRange: 0.6, attackInterval: 1.4, damageMult: 1,
    barricadeMult: 1, shovesToKnockdown: 1, permanentlyProne: false, targetRegions: null,
    screamRadius: 0, screamPause: 0, radius: 0.3, color: 0x6f7d5a, spawnWeight: 70,
  },
  SPRINTER: {
    type: 'SPRINTER', name: 'Sprinter', speed: 4.2, wanderSpeed: 0.8, hp: 2.0, hearing: 1.6,
    sightRange: 14, sightConeDeg: 130, attackRange: 0.6, attackInterval: 1.1, damageMult: 1,
    barricadeMult: 1, shovesToKnockdown: 1, permanentlyProne: false, targetRegions: null,
    screamRadius: 0, screamPause: 0, radius: 0.28, color: 0x8a5a4a, spawnWeight: 10,
  },
  BRUTE: {
    type: 'BRUTE', name: 'Brute', speed: 1.2, wanderSpeed: 0.45, hp: 7.5, hearing: 0.9,
    sightRange: 10, sightConeDeg: 110, attackRange: 0.65, attackInterval: 1.8, damageMult: 1.6,
    barricadeMult: 3, shovesToKnockdown: 2, permanentlyProne: false, targetRegions: null,
    screamRadius: 0, screamPause: 0, radius: 0.4, color: 0x4f5a44, spawnWeight: 8,
  },
  SCREAMER: {
    type: 'SCREAMER', name: 'Screamer', speed: 1.8, wanderSpeed: 0.55, hp: 1.2, hearing: 1.2,
    sightRange: 13, sightConeDeg: 130, attackRange: 0.6, attackInterval: 1.5, damageMult: 0.8,
    barricadeMult: 0.6, shovesToKnockdown: 1, permanentlyProne: false, targetRegions: null,
    screamRadius: 65, screamPause: 1.5, radius: 0.27, color: 0x9a8f6a, spawnWeight: 6,
  },
  CRAWLER: {
    type: 'CRAWLER', name: 'Crawler', speed: 0.8, wanderSpeed: 0.3, hp: 2.0, hearing: 1.0,
    sightRange: 8, sightConeDeg: 100, attackRange: 0.55, attackInterval: 1.6, damageMult: 0.9,
    barricadeMult: 0.5, shovesToKnockdown: 1, permanentlyProne: true, targetRegions: LOWER,
    screamRadius: 0, screamPause: 0, radius: 0.3, color: 0x5e6650, spawnWeight: 6,
  },
  RIOT: {
    type: 'RIOT', name: 'Riot Cop', speed: 1.4, wanderSpeed: 0.5, hp: 4.0, hearing: 0.9,
    sightRange: 10, sightConeDeg: 110, attackRange: 0.6, attackInterval: 1.5, damageMult: 1.1,
    barricadeMult: 1.5, shovesToKnockdown: 2, permanentlyProne: false, targetRegions: null,
    screamRadius: 0, screamPause: 0, radius: 0.33, color: 0x2f3d58, spawnWeight: 4,
    armor: { BLUNT: 0.5, BLADE: 0.6, FIREARM: 0.6, UNARMED: 0.3 },
  },
  BLOATER: {
    type: 'BLOATER', name: 'Bloater', speed: 1.1, wanderSpeed: 0.4, hp: 2.5, hearing: 0.8,
    sightRange: 9, sightConeDeg: 110, attackRange: 0.6, attackInterval: 1.7, damageMult: 1,
    barricadeMult: 0.8, shovesToKnockdown: 1, permanentlyProne: false, targetRegions: null,
    screamRadius: 0, screamPause: 0, radius: 0.38, color: 0x7d8a3c, spawnWeight: 5, burst: true,
  },
  STALKER: {
    type: 'STALKER', name: 'Stalker', speed: 2.6, wanderSpeed: 0.6, hp: 2.5, hearing: 1.3,
    sightRange: 12, sightConeDeg: 120, attackRange: 0.6, attackInterval: 1.2, damageMult: 1.1,
    barricadeMult: 1, shovesToKnockdown: 1, permanentlyProne: false, targetRegions: null,
    screamRadius: 0, screamPause: 0, radius: 0.28, color: 0xb9b6a8, spawnWeight: 4, lightSeeker: true,
  },
  SOLDIER: {
    type: 'SOLDIER', name: 'Soldier', speed: 1.7, wanderSpeed: 0.55, hp: 4.5, hearing: 1.0,
    sightRange: 11, sightConeDeg: 120, attackRange: 0.6, attackInterval: 1.4, damageMult: 1.2,
    barricadeMult: 1.3, shovesToKnockdown: 2, permanentlyProne: false, targetRegions: null,
    screamRadius: 0, screamPause: 0, radius: 0.32, color: 0x5a6440, spawnWeight: 0,
    armor: { BLUNT: 0.6, BLADE: 0.6, FIREARM: 0.5, UNARMED: 0.3 },
  },
};

/** Bile from a bursting bloater reaches this far and infects with this chance (no face guard). */
export const BLOAT_RADIUS = 1.8;
export const BLOAT_INFECTION = 0.35;
/** Stalkers see a lit flashlight this many times farther than normal sight. */
export const LIGHT_SEEKER_RANGE_MULT = 2.2;

export const ZOMBIE_TYPES = Object.keys(ZOMBIES) as ZombieType[];

/** Seconds a shove / hit knockdown keeps a zombie on the ground. */
export const KNOCKDOWN_TIME = 2.5;

/** Numeric zombie stats a mod may override (tiles, seconds and multipliers as above). */
export const ZOMBIE_TUNABLES = [
  'speed', 'wanderSpeed', 'hp', 'hearing', 'sightRange', 'sightConeDeg',
  'attackInterval', 'damageMult', 'barricadeMult',
] as const;
export type ZombieTunable = typeof ZOMBIE_TUNABLES[number];

/** Vanilla copies captured before any mod ran. */
const PRISTINE_ZOMBIES: Record<ZombieType, ZombieDef> = Object.fromEntries(
  ZOMBIE_TYPES.map((t) => [t, { ...ZOMBIES[t] }]),
) as Record<ZombieType, ZombieDef>;

/** Overwrite tunable stats in place (other modules keep their ZOMBIES[type] references). Mod loader only. */
export function tuneZombie(type: ZombieType, stats: Partial<Record<ZombieTunable, number>>): void {
  const d = ZOMBIES[type] as unknown as Record<ZombieTunable, number>;
  for (const k of ZOMBIE_TUNABLES) { const v = stats[k]; if (v !== undefined) d[k] = v; }
}

/** Restore every zombie archetype to vanilla. */
export function resetZombies(): void {
  for (const t of ZOMBIE_TYPES) Object.assign(ZOMBIES[t], PRISTINE_ZOMBIES[t]);
}
