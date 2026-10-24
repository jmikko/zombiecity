import type { ItemStack } from '../sim/entities/inventory';

/** Learn-by-doing skills, occupations and traits. */
export type SkillId =
  | 'Fitness' | 'Strength' | 'Blunt' | 'Blade' | 'Firearms' | 'Carpentry' | 'FirstAid' | 'Sneaking'
  | 'Mechanics' | 'Farming' | 'Foraging' | 'Trapping';

export interface SkillDef { id: SkillId; name: string; trainedBy: string; effect: string; }

export const SKILLS: readonly SkillDef[] = [
  { id: 'Fitness', name: 'Fitness', trainedBy: 'Sprinting / fighting above 50% endurance', effect: '+6% endurance regen, -4% sprint drain per level' },
  { id: 'Strength', name: 'Strength', trainedBy: 'Melee hits, moving above 60% carry weight', effect: '+1.5 carry weight, +4% melee damage, +3% shove knockdown per level' },
  { id: 'Blunt', name: 'Blunt', trainedBy: 'Successful blunt hits', effect: '+10% blunt damage, +4% swing speed per level' },
  { id: 'Blade', name: 'Blade', trainedBy: 'Successful blade hits', effect: '+10% blade damage, +4% swing speed per level' },
  { id: 'Firearms', name: 'Firearms', trainedBy: 'Shots landed', effect: '-7% scatter, faster aim settle per level' },
  { id: 'Carpentry', name: 'Carpentry', trainedBy: 'Nailing barricade planks, building crates', effect: '-6% barricading time per level' },
  { id: 'FirstAid', name: 'First Aid', trainedBy: 'Bandaging, stitching, splinting', effect: '-8% treatment time per level' },
  { id: 'Sneaking', name: 'Sneaking', trainedBy: 'Sneaking near unaware zombies', effect: '-6% footstep noise per level' },
  { id: 'Mechanics', name: 'Mechanics', trainedBy: 'Hotwiring, repairing vehicles and generators', effect: 'Faster vehicle and generator repairs' },
  { id: 'Farming', name: 'Farming', trainedBy: 'Tilling, sowing, watering, harvesting', effect: '+5% crop yield, faster growth per level' },
  { id: 'Foraging', name: 'Foraging', trainedBy: 'Searching wild flora and woodlands', effect: 'Higher yield, safer wild food detection' },
  { id: 'Trapping', name: 'Trapping', trainedBy: 'Setting and dismantling traps', effect: 'Higher trap damage and catch chance' },
];

export const SKILL_IDS: readonly SkillId[] = SKILLS.map((s) => s.id);
export const MAX_SKILL_LEVEL = 10;

/** Cumulative XP required to reach each level (index = level). */
export const XP_THRESHOLDS: readonly number[] = [0, 60, 160, 320, 560, 900, 1350, 1950, 2700, 3600, 4800];

/** Base XP awards (before occupation/trait multipliers). */
export const XP_AWARDS = {
  MELEE_HIT_WEAPON: 6,
  MELEE_HIT_STRENGTH: 2,
  SHOT_LANDED: 10,
  PLANK_NAILED: 15,
  CRATE_BUILT: 25,
  FIRST_AID: 12,
  FITNESS_PER_SEC: 0.8,       // sprinting above 50% endurance
  FITNESS_PER_SWING: 1.5,     // fighting above 50% endurance
  STRENGTH_LOAD_PER_SEC: 0.4, // moving above 60% carry weight
  SNEAK_PER_SEC: 1.2,         // sneaking within 12 tiles of an unaware zombie
  REPAIR_VEHICLE: 20,
  FARM_HARVEST: 15,
  FORAGE_SUCCESS: 10,
  TRAP_DISMANTLE_OR_SET: 10,
} as const;

export interface Occupation {
  id: string;
  name: string;
  description: string;
  skills: Partial<Record<SkillId, number>>;
  xpBoost: Partial<Record<SkillId, number>>;
  startItems: ItemStack[];
}

export const OCCUPATIONS: readonly Occupation[] = [
  { id: 'unemployed', name: 'Unemployed', description: 'No head start, but learns everything a little faster.',
    skills: {}, xpBoost: {
      Fitness: 1.25, Strength: 1.25, Blunt: 1.25, Blade: 1.25, Firearms: 1.25, Carpentry: 1.25, FirstAid: 1.25, Sneaking: 1.25,
      Mechanics: 1.25, Farming: 1.25, Foraging: 1.25, Trapping: 1.25,
    },
    startItems: [{ itemId: 'WaterBottle', count: 1 }] },
  { id: 'police', name: 'Police Officer', description: 'Trained shooter in decent shape.',
    skills: { Firearms: 3, Fitness: 1 }, xpBoost: { Firearms: 1.5 },
    startItems: [{ itemId: 'Pistol9mm', count: 1 }, { itemId: 'Ammo9mm', count: 15 }] },
  { id: 'carpenter', name: 'Carpenter', description: 'Builds barricades quickly. Comes with tools.',
    skills: { Carpentry: 3, Blunt: 1 }, xpBoost: { Carpentry: 1.5 },
    startItems: [{ itemId: 'Hammer', count: 1 }, { itemId: 'Nails', count: 6 }, { itemId: 'WoodenPlank', count: 2 }] },
  { id: 'nurse', name: 'Nurse', description: 'Expert at treating wounds.',
    skills: { FirstAid: 3 }, xpBoost: { FirstAid: 1.5 },
    startItems: [{ itemId: 'Bandage', count: 2 }, { itemId: 'Disinfectant', count: 1 }] },
  { id: 'construction', name: 'Construction Worker', description: 'Strong and handy with blunt tools.',
    skills: { Strength: 2, Blunt: 1, Carpentry: 1 }, xpBoost: { Strength: 1.3, Blunt: 1.3 },
    startItems: [{ itemId: 'Crowbar', count: 1 }] },
  { id: 'burglar', name: 'Burglar', description: 'Quiet on their feet, quick with a knife.',
    skills: { Sneaking: 3, Blade: 1 }, xpBoost: { Sneaking: 1.5 },
    startItems: [{ itemId: 'KitchenKnife', count: 1 }] },
  { id: 'mechanic', name: 'Mechanic', description: 'Handy with engines and tools. Knows how machines tick.',
    skills: { Mechanics: 3, Blunt: 1 }, xpBoost: { Mechanics: 1.5 },
    startItems: [{ itemId: 'Screwdriver', count: 1 }, { itemId: 'DuctTape', count: 1 }] },
  { id: 'farmer', name: 'Farmer', description: 'Experienced with the land, crops and tools.',
    skills: { Farming: 3, Fitness: 1 }, xpBoost: { Farming: 1.5 },
    startItems: [{ itemId: 'WaterBottle', count: 1 }] },
];

export interface TraitEffects {
  xpMult?: number;
  carryBonus?: number;
  noiseMult?: number;
  enduranceRegenMult?: number;
  sightBonus?: number;
}

export interface Trait { id: string; name: string; description: string; effects: TraitEffects; }

export const TRAITS: readonly Trait[] = [
  { id: 'fast_learner', name: 'Fast Learner', description: '+30% XP from all actions.', effects: { xpMult: 1.3 } },
  { id: 'strong', name: 'Strong', description: '+4 carry weight.', effects: { carryBonus: 4 } },
  { id: 'athletic', name: 'Athletic', description: '+20% endurance regeneration.', effects: { enduranceRegenMult: 1.2 } },
  { id: 'inconspicuous', name: 'Inconspicuous', description: '-25% footstep noise.', effects: { noiseMult: 0.75 } },
  { id: 'clumsy', name: 'Clumsy', description: '+30% footstep noise.', effects: { noiseMult: 1.3 } },
  { id: 'eagle_eyed', name: 'Eagle Eyed', description: '+2 tiles vision range.', effects: { sightBonus: 2 } },
  { id: 'car_and_key', name: 'Car & Key', description: 'Start with a working car parked nearby and the car key.', effects: {} },
];

export function hasCarTrait(traits: readonly string[] | undefined): boolean {
  return traits ? traits.includes('car_and_key') || traits.includes('car_key') : false;
}

export function occupationById(id: string): Occupation {
  return OCCUPATIONS.find((o) => o.id === id) ?? (OCCUPATIONS[0] as Occupation);
}

export function traitById(id: string): Trait | undefined {
  if (id === 'car_key') return TRAITS.find((t) => t.id === 'car_and_key');
  return TRAITS.find((t) => t.id === id);
}

export function levelFromXp(xp: number): number {
  let lvl = 0;
  for (let i = 1; i < XP_THRESHOLDS.length; i++) if (xp >= (XP_THRESHOLDS[i] as number)) lvl = i;
  return lvl;
}
