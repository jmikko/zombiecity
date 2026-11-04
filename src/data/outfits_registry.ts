import type { ZombieOutfit } from '../sim/world/story_types';

/**
 * Zombie work clothes by location: what the dead wore when they turned, how
 * they look (shirt / pants / headwear colours for the view), what their
 * pockets sometimes hold and how well the gear shrugs off fire.
 */

export interface OutfitDef {
  name: string;            // "nurse" — used for the pocket container ("Nurse's pockets")
  shirt: number;
  pants: number;
  hair: number | null;     // forced hair layer (3 = cap / helmet), null = the actor's own
  hairColor?: number;
  dropChance: number;      // chance the corpse leaves a pocket container
  drops: { itemId: string; weight: number; min: number; max: number }[];
  fireMult?: number;       // damage taken from fire (turnout gear)
}

const D = (itemId: string, weight: number, min = 1, max = 1): OutfitDef['drops'][number] => ({ itemId, weight, min, max });

export const OUTFITS: Record<ZombieOutfit, OutfitDef> = {
  DOCTOR: { name: 'doctor', shirt: 0xe8ece8, pants: 0x4a6a8a, hair: null, dropChance: 0.35,
    drops: [D('IdBadge', 3), D('SutureNeedle', 2), D('Painkillers', 2), D('Bandage', 2, 1, 2)] },
  NURSE: { name: 'nurse', shirt: 0x5a9aa8, pants: 0x5a9aa8, hair: null, dropChance: 0.35,
    drops: [D('Scrubs', 3), D('Bandage', 3, 1, 2), D('Painkillers', 2), D('IdBadge', 1)] },
  PATIENT: { name: 'patient', shirt: 0xb8c8d0, pants: 0xb8c8d0, hair: null, dropChance: 0.15,
    drops: [D('Painkillers', 2), D('LastMessage', 1)] },
  POLICE: { name: 'police officer', shirt: 0x34465e, pants: 0x222a38, hair: 3, hairColor: 0x202838, dropChance: 0.4,
    drops: [D('Ammo9mm', 3, 3, 8), D('Nightstick', 1), D('CarKey', 1), D('IdBadge', 1)] },
  FIREFIGHTER: { name: 'firefighter', shirt: 0x8a7a3a, pants: 0x6a5e30, hair: 3, hairColor: 0xb8902a, dropChance: 0.3, fireMult: 0.35,
    drops: [D('FireHelmet', 1), D('Lighter', 2), D('IdBadge', 2), D('LeatherGloves', 1)] },
  SOLDIER: { name: 'soldier', shirt: 0x4e5a3a, pants: 0x3e4a30, hair: 3, hairColor: 0x3a4430, dropChance: 0.45,
    drops: [D('RifleAmmo', 3, 4, 10), D('MRE', 2), D('DogTags', 3), D('Bandage', 1)] },
  FARMER: { name: 'farmer', shirt: 0x9a4a3a, pants: 0x3e5a8a, hair: null, dropChance: 0.3,
    drops: [D('SeedsPotato', 1), D('SeedsCarrot', 1), D('CarKey', 1), D('Twine', 1)] },
  JANITOR: { name: 'janitor', shirt: 0x5a6a5a, pants: 0x4a5048, hair: null, dropChance: 0.3,
    drops: [D('GarbageBag', 2), D('Screwdriver', 1), D('DuctTape', 1), D('IdBadge', 1)] },
  TEACHER: { name: 'teacher', shirt: 0x8a6a8a, pants: 0x3a3a44, hair: null, dropChance: 0.25,
    drops: [D('Note', 2), D('CrosswordBook', 1), D('IdBadge', 1)] },
  WORKER: { name: 'worker', shirt: 0xd08a2a, pants: 0x3a4a5a, hair: 3, hairColor: 0xd0b030, dropChance: 0.3,
    drops: [D('Nails', 2, 3, 8), D('DuctTape', 1), D('Wrench', 0.5), D('IdBadge', 1)] },
  CLERK: { name: 'store clerk', shirt: 0x3a7a5a, pants: 0x2e3440, hair: null, dropChance: 0.25,
    drops: [D('Chips', 2), D('Battery', 1), D('IdBadge', 1)] },
  BARTENDER: { name: 'bartender', shirt: 0x1e1e22, pants: 0x1e1e22, hair: null, dropChance: 0.3,
    drops: [D('Whiskey', 1), D('Cigarettes', 2), D('Lighter', 1)] },
  SURVIVOR: { name: 'survivor', shirt: 0x3d6fb5, pants: 0x2e3a52, hair: null, dropChance: 0, drops: [] },
  INMATE: { name: 'inmate', shirt: 0xe2741e, pants: 0xd86a18, hair: null, dropChance: 0.3,
    drops: [D('Cigarettes', 3, 1, 3), D('ShatteredBottle', 1), D('Lighter', 1), D('Note', 1)] },
};

/** Roles of the people who worked in each building kind (the dead there wear them). */
export const OUTFITS_BY_BUILDING: Partial<Record<string, ZombieOutfit[]>> = {
  HOSPITAL: ['DOCTOR', 'NURSE', 'PATIENT', 'PATIENT'],
  CLINIC: ['DOCTOR', 'NURSE'],
  POLICE_STATION: ['POLICE'],
  FIRE_STATION: ['FIREFIGHTER'],
  BARRACKS: ['SOLDIER'],
  MILITARY_HQ: ['SOLDIER'],
  FARMHOUSE: ['FARMER'],
  BARN: ['FARMER'],
  SCHOOL: ['JANITOR', 'TEACHER'],
  LIBRARY: ['TEACHER'],
  HARDWARE_STORE: ['WORKER', 'CLERK'],
  WAREHOUSE: ['WORKER'],
  FACTORY: ['WORKER'],
  GROCERY: ['CLERK'],
  STRIP_MALL: ['CLERK'],
  GAS_STATION: ['CLERK'],
  GUN_STORE: ['CLERK'],
  BAR: ['BARTENDER'],
  CELL_BLOCK: ['INMATE'],
  PRISON_SERVICES: ['INMATE', 'INMATE', 'INMATE', 'NURSE'],
  PRISON_ADMIN: ['POLICE', 'POLICE', 'INMATE'],
  FARM_COOP: ['FARMER', 'FARMER', 'CLERK'],
};

/** Share of the dead inside a work building who wear its role (the rest were visitors). */
export const ROLE_SHARE_INSIDE = 0.75;
/** Share of the dead outdoors near (≤ 5 tiles) a work building who wear its role. */
export const ROLE_SHARE_NEARBY = 0.3;
