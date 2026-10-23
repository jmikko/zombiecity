import { BodyRegionId } from '../core/types';

export type ZombieType = 'SHAMBLER' | 'SPRINTER' | 'BRUTE' | 'SCREAMER' | 'CRAWLER';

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
};

export const ZOMBIE_TYPES = Object.keys(ZOMBIES) as ZombieType[];

/** Seconds a shove / hit knockdown keeps a zombie on the ground. */
export const KNOCKDOWN_TIME = 2.5;
