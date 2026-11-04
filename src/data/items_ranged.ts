import type { ItemDef } from './item_types';

/**
 * Silent ranged weapons, crafted spears, gun upkeep, ammo reloading supplies and dog food.
 * Bows / crossbows fire travelling projectiles (sim/combat/projectiles.ts) whose arrows can be
 * picked up again; firearms wear per shot and jam when worn (sim/combat/gun_condition.ts).
 */
export const RANGED_ITEMS: ItemDef[] = [
  {
    id: 'HuntingBow', name: 'Hunting Bow', category: 'FIREARM', weight: 1.1, value: 35, stackable: false,
    weapon: { kind: 'FIREARM', damage: 2.4, range: 22, arcDeg: 0, swingTime: 1.1, maxHits: 1, knockdown: 0.25, soundRadius: 3, ammoItem: 'Arrow', magazine: 1, spreadDeg: 3.0 },
    description: 'Laminated wooden bow. Nearly silent (3 tiles); arrows can be recovered from bodies and the floor.',
  },
  {
    id: 'Crossbow', name: 'Crossbow', category: 'FIREARM', weight: 3.0, value: 50, stackable: false,
    weapon: { kind: 'FIREARM', damage: 3.4, range: 24, arcDeg: 0, swingTime: 1.3, maxHits: 1, knockdown: 0.5, soundRadius: 3, ammoItem: 'CrossbowBolt', magazine: 1, spreadDeg: 1.8 },
    description: 'Hunting crossbow. Hits hard and silently, but cranking a fresh bolt in takes a while.',
  },
  {
    id: 'Spear', name: 'Spear', category: 'WEAPON', weight: 1.3, value: 10, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.15, range: 1.75, arcDeg: 30, swingTime: 0.75, maxHits: 1, knockdown: 0.15, soundRadius: 6 },
    maxCondition: 18, description: 'Kitchen knife taped to a stout branch. Long reach thrusts; the binding gives out fast.',
  },
  {
    id: 'StoneSpear', name: 'Crude Stone Spear', category: 'WEAPON', weight: 1.1, value: 5, stackable: false,
    weapon: { kind: 'BLADE', damage: 0.9, range: 1.7, arcDeg: 30, swingTime: 0.75, maxHits: 1, knockdown: 0.12, soundRadius: 6 },
    maxCondition: 10, description: 'A sharp stone lashed to a branch with twine. Keeps them at arm\'s length — for a while.',
  },
  { id: 'GunOil', name: 'Gun Oil', category: 'MATERIAL', weight: 0.15, value: 6, stackable: true, repair: 0.3, description: 'Lubricant for a firearm action. Restores 30 % condition of the held gun and clears a jam.' },
  { id: 'GunCleaningKit', name: 'Gun Cleaning Kit', category: 'MATERIAL', weight: 0.4, value: 14, stackable: true, repair: 0.6, description: 'Rods, brushes and solvent. Restores 60 % condition of the held gun.' },
  { id: 'EmptyCasing', name: 'Empty Casings', category: 'MATERIAL', weight: 0.005, value: 0.3, stackable: true, description: 'Spent brass and shotgun hulls. Reload them at a reloading bench.' },
  { id: 'Gunpowder', name: 'Gunpowder Tin', category: 'MATERIAL', weight: 0.3, value: 8, stackable: true, description: 'Smokeless powder for hand-loading ammunition at a reloading bench.' },
  { id: 'DogFood', name: 'Canned Dog Food', category: 'FOOD', weight: 0.4, value: 3, stackable: true, food: { hunger: -18, thirst: 4 }, needsOpener: true, description: 'Meaty chunks. A stray dog would do anything for it (people can eat it too).' },
];

/** Extra loot rolls per room type (merged into the weapon loot tables). */
const L = (itemId: string, weight: number, min = 1, max = 1): { itemId: string; weight: number; min: number; max: number } => ({ itemId, weight, min, max });
export const RANGED_LOOT_BY_ROOM: Record<string, readonly { itemId: string; weight: number; min: number; max: number }[]> = {
  CABIN: [L('HuntingBow', 0.9), L('Crossbow', 0.5), L('CrossbowBolt', 1.2, 3, 8), L('GunOil', 0.8), L('Gunpowder', 0.6), L('DogFood', 0.6)],
  BARN: [L('HuntingBow', 0.6), L('Arrow', 1.0, 3, 8), L('DogFood', 1.0, 1, 2), L('Gunpowder', 0.4)],
  GARAGE: [L('GunOil', 0.8), L('Gunpowder', 0.5), L('Crossbow', 0.2)],
  HARDWARE: [L('GunOil', 0.8), L('GunCleaningKit', 0.4)],
  ARMORY: [L('GunCleaningKit', 1.0), L('GunOil', 1.2), L('EmptyCasing', 1.0, 6, 20), L('Gunpowder', 0.8)],
  ARSENAL: [L('GunCleaningKit', 0.8), L('Gunpowder', 1.0, 1, 2), L('Crossbow', 0.5)],
  GROCERY: [L('DogFood', 1.5, 1, 3)],
  KITCHEN: [L('DogFood', 0.3)],
};

/** Ammunition that flies as a visible, recoverable projectile instead of a hitscan bullet. */
export const PROJECTILE_AMMO: Record<string, { speed: number; survive: number }> = {
  Arrow: { speed: 30, survive: 0.7 },
  CrossbowBolt: { speed: 40, survive: 0.8 },
  SpearDart: { speed: 25, survive: 0.85 },
};

/** Cartridge ammo: leaves an Empty Casing per shot and can jam a worn gun. */
export const CARTRIDGE_AMMO: ReadonlySet<string> = new Set(['Ammo9mm', 'ShotgunShells', 'RifleAmmo', 'MagnumAmmo', 'Ammo22']);

/** Items that repair firearms (Duct Tape / Wood Glue only fix melee weapons). */
export const GUN_CLEANERS: ReadonlySet<string> = new Set(['GunOil', 'GunCleaningKit']);

/** Durability (shots) of a cartridge firearm with no explicit maxCondition. */
export const FIREARM_DEFAULT_CONDITION = 150;
