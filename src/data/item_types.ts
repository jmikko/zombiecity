import type { BodyRegionId } from '../core/types';
import type { SkillId } from './skills_registry';

/** Item definition contracts shared by the item registries. */

export type ItemCategory =
  | 'WEAPON' | 'FIREARM' | 'AMMO' | 'FOOD' | 'DRINK' | 'MEDICAL' | 'MATERIAL' | 'TOOL'
  | 'CLOTHING' | 'BAG' | 'THROWABLE' | 'LITERATURE' | 'MISC';
export type WeaponKind = 'BLUNT' | 'BLADE' | 'FIREARM' | 'UNARMED';
export type MedicalKind = 'BANDAGE' | 'DIRTY_BANDAGE' | 'DISINFECTANT' | 'SUTURE' | 'SPLINT' | 'PAINKILLERS';
export type WearSlot = 'HEAD' | 'NECK' | 'TORSO' | 'HANDS' | 'LEGS' | 'FEET' | 'BACK';
export type ThrowKind = 'ALARM' | 'FIRECRACKER' | 'MOLOTOV';
/** Pills taken with USE (body_condition / medicine.ts). */
export type DrugKind = 'ANTIBIOTICS' | 'SLEEPING_PILLS' | 'VITAMINS' | 'BETA_BLOCKERS';

export const WEAR_SLOTS: readonly WearSlot[] = ['HEAD', 'NECK', 'TORSO', 'HANDS', 'LEGS', 'FEET', 'BACK'];

export interface WeaponStats {
  kind: WeaponKind;
  damage: number;        // base damage in zombie HP units
  range: number;         // tiles (melee reach or firearm max range)
  arcDeg: number;        // melee hit arc
  swingTime: number;     // sim seconds per swing / shot cooldown
  maxHits: number;       // targets per swing
  knockdown: number;     // chance to knock down on hit
  soundRadius: number;   // noise on hit / shot
  ammoItem?: string;
  magazine?: number;
  spreadDeg?: number;    // firearm base scatter (half-angle)
  pellets?: number;
  auto?: boolean;        // continuous repeat attack while holding fire/attack
}

/** Clothing / armour / bag worn in a slot. Defence values are block chances (0..1). */
export interface WearStats {
  slot: WearSlot;
  covers: BodyRegionId[];
  bite: number;
  scratch: number;       // also used against lacerations
  maxCondition: number;  // blocked attacks wear it down; 0 = destroyed
  capacity?: number;     // bags: extra carry weight
  tearable?: boolean;    // can be torn into Ripped Sheets
  faceGuard?: boolean;   // protects against bloater bursts
  insulation?: number;   // 0..1 warmth (living world temperature)
  waterproof?: boolean;  // keeps the wearer dry in rain
}

/** Magazines and skill books (READ timed action). */
export interface ReadingStats {
  minutes: number;       // game minutes to read
  boredom: number;       // boredom removed on finishing (magazines)
  skill?: SkillId;       // skill books: XP ×3 for this skill ...
  minLevel?: number;     // ... while its level is within [minLevel, maxLevel]
  maxLevel?: number;
  story?: 'NOTE' | 'DIARY' | 'LAST_MESSAGE' | 'MAP'; // world-story items: seeded text / stash map
}

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  weight: number;        // kg-ish carry units
  value: number;         // barter value
  stackable: boolean;
  weapon?: WeaponStats;
  maxCondition?: number; // melee durability in successful hits
  food?: { hunger: number; thirst: number };
  perishable?: { freshHours: number; rotHours: number };
  needsOpener?: boolean; // cans: can opener (or a blade, risking a cut)
  cookInto?: string;     // raw food -> cooked item id (needs a stove)
  emptyInto?: string;    // drinking leaves this item behind
  medical?: MedicalKind;
  wear?: WearStats;
  throwable?: { kind: ThrowKind; range: number; heat?: number }; // heat: fire intensity (Molotov = 1)
  repair?: number;       // fraction of max condition restored on the held weapon
  opener?: boolean;      // can opener
  reading?: ReadingStats;
  stressRelief?: number; // smoking (Cigarettes): stress removed per use
  boredomRelief?: number; // hearty cooked food: boredom removed per meal
  calories?: number;     // kcal per serving (default derived from hunger)
  drug?: DrugKind;
  comfort?: { joy: number; boredom: number; cooldownHours: number; passive?: number }; // unhappiness relief (passive: per game hour carried)
  description: string;
}
