/** Static item definitions: weapons, food, medical supplies, materials. */

export type ItemCategory = 'WEAPON' | 'FIREARM' | 'AMMO' | 'FOOD' | 'DRINK' | 'MEDICAL' | 'MATERIAL' | 'TOOL';
export type WeaponKind = 'BLUNT' | 'BLADE' | 'FIREARM' | 'UNARMED';
export type MedicalKind = 'BANDAGE' | 'DIRTY_BANDAGE' | 'DISINFECTANT' | 'SUTURE' | 'SPLINT' | 'PAINKILLERS';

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
}

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  weight: number;        // kg-ish carry units
  value: number;         // barter value
  stackable: boolean;
  weapon?: WeaponStats;
  food?: { hunger: number; thirst: number };
  medical?: MedicalKind;
  description: string;
}

const items: ItemDef[] = [
  // ---- Melee weapons ----
  { id: 'BaseballBat', name: 'Baseball Bat', category: 'WEAPON', weight: 2.0, value: 12, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.25, range: 1.35, arcDeg: 100, swingTime: 0.85, maxHits: 2, knockdown: 0.35, soundRadius: 8 },
    description: 'Reliable two-handed blunt weapon.' },
  { id: 'KitchenKnife', name: 'Kitchen Knife', category: 'WEAPON', weight: 0.5, value: 8, stackable: false,
    weapon: { kind: 'BLADE', damage: 0.8, range: 0.95, arcDeg: 60, swingTime: 0.5, maxHits: 1, knockdown: 0.05, soundRadius: 8 },
    description: 'Fast, short reach.' },
  { id: 'Hammer', name: 'Hammer', category: 'TOOL', weight: 1.0, value: 15, stackable: false,
    weapon: { kind: 'BLUNT', damage: 0.8, range: 1.0, arcDeg: 70, swingTime: 0.6, maxHits: 1, knockdown: 0.2, soundRadius: 8 },
    description: 'Carpentry tool. Required for barricading.' },
  { id: 'Crowbar', name: 'Crowbar', category: 'WEAPON', weight: 1.8, value: 14, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.1, range: 1.2, arcDeg: 85, swingTime: 0.75, maxHits: 1, knockdown: 0.3, soundRadius: 8 },
    description: 'Sturdy pry bar.' },
  { id: 'FireAxe', name: 'Fire Axe', category: 'WEAPON', weight: 3.0, value: 22, stackable: false,
    weapon: { kind: 'BLADE', damage: 2.2, range: 1.4, arcDeg: 90, swingTime: 1.15, maxHits: 2, knockdown: 0.4, soundRadius: 8 },
    description: 'Devastating but exhausting.' },
  // ---- Firearms & ammo ----
  { id: 'Pistol9mm', name: '9mm Pistol', category: 'FIREARM', weight: 1.0, value: 40, stackable: false,
    weapon: { kind: 'FIREARM', damage: 2.0, range: 22, arcDeg: 0, swingTime: 0.35, maxHits: 1, knockdown: 0.15, soundRadius: 80, ammoItem: 'Ammo9mm', magazine: 15, spreadDeg: 6 },
    description: 'Loud. Every shot rings out for 80 tiles.' },
  { id: 'Shotgun', name: 'Pump Shotgun', category: 'FIREARM', weight: 3.5, value: 60, stackable: false,
    weapon: { kind: 'FIREARM', damage: 1.3, range: 12, arcDeg: 0, swingTime: 1.0, maxHits: 1, knockdown: 0.6, soundRadius: 120, ammoItem: 'ShotgunShells', magazine: 6, spreadDeg: 10, pellets: 5 },
    description: 'Wide spread, deafening report.' },
  { id: 'Ammo9mm', name: '9mm Rounds', category: 'AMMO', weight: 0.01, value: 1, stackable: true, description: 'Pistol ammunition.' },
  { id: 'ShotgunShells', name: 'Shotgun Shells', category: 'AMMO', weight: 0.03, value: 2, stackable: true, description: '12 gauge.' },
  // ---- Food & drink ----
  { id: 'CannedBeans', name: 'Canned Beans', category: 'FOOD', weight: 0.4, value: 6, stackable: true, food: { hunger: -35, thirst: 5 }, description: 'Filling.' },
  { id: 'Chips', name: 'Bag of Chips', category: 'FOOD', weight: 0.1, value: 3, stackable: true, food: { hunger: -12, thirst: 8 }, description: 'Salty.' },
  { id: 'Apple', name: 'Apple', category: 'FOOD', weight: 0.2, value: 3, stackable: true, food: { hunger: -10, thirst: -4 }, description: 'Fresh fruit.' },
  { id: 'Bread', name: 'Bread', category: 'FOOD', weight: 0.3, value: 4, stackable: true, food: { hunger: -20, thirst: 4 }, description: 'Slightly stale.' },
  { id: 'WaterBottle', name: 'Water Bottle', category: 'DRINK', weight: 0.6, value: 6, stackable: true, food: { hunger: 0, thirst: -45 }, description: 'Clean water.' },
  { id: 'Soda', name: 'Soda Can', category: 'DRINK', weight: 0.35, value: 3, stackable: true, food: { hunger: -3, thirst: -25 }, description: 'Warm and flat.' },
  // ---- Medical ----
  { id: 'Bandage', name: 'Bandage', category: 'MEDICAL', weight: 0.1, value: 8, stackable: true, medical: 'BANDAGE', description: 'Sterile bandage.' },
  { id: 'RippedSheet', name: 'Ripped Sheets', category: 'MEDICAL', weight: 0.1, value: 2, stackable: true, medical: 'DIRTY_BANDAGE', description: 'Improvised (dirty) bandage.' },
  { id: 'Disinfectant', name: 'Disinfectant', category: 'MEDICAL', weight: 0.3, value: 10, stackable: true, medical: 'DISINFECTANT', description: 'Prevents wound infection.' },
  { id: 'SutureNeedle', name: 'Suture Needle', category: 'MEDICAL', weight: 0.05, value: 12, stackable: true, medical: 'SUTURE', description: 'Stitches deep wounds.' },
  { id: 'Splint', name: 'Splint', category: 'MEDICAL', weight: 0.4, value: 10, stackable: true, medical: 'SPLINT', description: 'Stabilises fractures.' },
  { id: 'Painkillers', name: 'Painkillers', category: 'MEDICAL', weight: 0.05, value: 9, stackable: true, medical: 'PAINKILLERS', description: 'Dulls pain for a while.' },
  // ---- Materials ----
  { id: 'Nails', name: 'Nails', category: 'MATERIAL', weight: 0.01, value: 0.5, stackable: true, description: 'Two per plank.' },
  { id: 'WoodenPlank', name: 'Wooden Plank', category: 'MATERIAL', weight: 1.0, value: 4, stackable: true, description: 'Barricade material.' },
  { id: 'Flashlight', name: 'Flashlight', category: 'TOOL', weight: 0.4, value: 14, stackable: false, description: 'F toggles. Lights the night but draws eyes.' },
  { id: 'Battery', name: 'Battery', category: 'MATERIAL', weight: 0.1, value: 5, stackable: true, description: 'Use to recharge the flashlight.' },
  { id: 'Screwdriver', name: 'Screwdriver', category: 'TOOL', weight: 0.3, value: 5, stackable: false, description: 'Handy.' },
];

export const ITEMS: ReadonlyMap<string, ItemDef> = new Map(items.map((i) => [i.id, i]));

export const FISTS: WeaponStats = {
  kind: 'UNARMED', damage: 0.35, range: 0.85, arcDeg: 70, swingTime: 0.55, maxHits: 1, knockdown: 0.1, soundRadius: 6,
};

export function itemDef(id: string): ItemDef {
  const d = ITEMS.get(id);
  if (!d) throw new Error(`Unknown item ${id}`);
  return d;
}

export function weaponOf(itemId: string | null): WeaponStats {
  if (!itemId) return FISTS;
  return ITEMS.get(itemId)?.weapon ?? FISTS;
}

export function itemWeight(itemId: string | null): number {
  return itemId ? (ITEMS.get(itemId)?.weight ?? 0) : 0;
}
