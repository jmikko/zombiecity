import { BodyRegionId as R } from '../core/types';
import type { ItemDef } from './item_types';

/** Clothing, armour, bags, repair kits, perishable food, distractions and extra weapons. */

const TORSO_ARMS = [R.TorsoUpper, R.TorsoLower, R.ArmLeft, R.ArmRight];
const LEGS = [R.LegLeft, R.LegRight];
const FEET = [R.FootLeft, R.FootRight];
const HANDS = [R.HandLeft, R.HandRight];

export const GEAR_ITEMS: ItemDef[] = [
  // ---- Clothing & armour ----
  { id: 'Hoodie', name: 'Hoodie', category: 'CLOTHING', weight: 0.6, value: 4, stackable: false,
    wear: { slot: 'TORSO', covers: TORSO_ARMS, bite: 0.1, scratch: 0.3, maxCondition: 40, tearable: true, insulation: 0.25 }, description: 'Thin, but better than nothing.' },
  { id: 'LeatherJacket', name: 'Leather Jacket', category: 'CLOTHING', weight: 1.5, value: 18, stackable: false,
    wear: { slot: 'TORSO', covers: TORSO_ARMS, bite: 0.45, scratch: 0.7, maxCondition: 80, insulation: 0.35 }, description: 'Turns most claws, some teeth.' },
  { id: 'PoliceVest', name: 'Police Vest', category: 'CLOTHING', weight: 2.5, value: 30, stackable: false,
    wear: { slot: 'TORSO', covers: [R.TorsoUpper, R.TorsoLower], bite: 0.7, scratch: 0.85, maxCondition: 120, insulation: 0.1 }, description: 'Kevlar torso armour. Arms stay bare.' },
  { id: 'Scarf', name: 'Scarf', category: 'CLOTHING', weight: 0.2, value: 3, stackable: false,
    wear: { slot: 'NECK', covers: [R.Neck], bite: 0.2, scratch: 0.4, maxCondition: 30, tearable: true, insulation: 0.15 }, description: 'Keeps teeth off the jugular. Sometimes.' },
  { id: 'Jeans', name: 'Jeans', category: 'CLOTHING', weight: 0.8, value: 6, stackable: false,
    wear: { slot: 'LEGS', covers: LEGS, bite: 0.25, scratch: 0.45, maxCondition: 60, tearable: true, insulation: 0.15 }, description: 'Sturdy denim.' },
  { id: 'CargoPants', name: 'Cargo Pants', category: 'CLOTHING', weight: 0.7, value: 5, stackable: false,
    wear: { slot: 'LEGS', covers: LEGS, bite: 0.2, scratch: 0.4, maxCondition: 50, tearable: true, insulation: 0.15 }, description: 'Lots of pockets.' },
  { id: 'Sneakers', name: 'Sneakers', category: 'CLOTHING', weight: 0.6, value: 4, stackable: false,
    wear: { slot: 'FEET', covers: FEET, bite: 0.15, scratch: 0.35, maxCondition: 40, insulation: 0.05 }, description: 'Quiet and light.' },
  { id: 'WorkBoots', name: 'Work Boots', category: 'CLOTHING', weight: 1.4, value: 12, stackable: false,
    wear: { slot: 'FEET', covers: FEET, bite: 0.55, scratch: 0.8, maxCondition: 90, insulation: 0.12 }, description: 'Crawlers hate these.' },
  { id: 'LeatherGloves', name: 'Leather Gloves', category: 'CLOTHING', weight: 0.2, value: 8, stackable: false,
    wear: { slot: 'HANDS', covers: HANDS, bite: 0.4, scratch: 0.65, maxCondition: 50, insulation: 0.1 }, description: 'Protects hands from teeth and glass.' },
  { id: 'BikerHelmet', name: 'Biker Helmet', category: 'CLOTHING', weight: 1.2, value: 15, stackable: false,
    wear: { slot: 'HEAD', covers: [R.Head], bite: 0.7, scratch: 0.9, maxCondition: 100, faceGuard: true, insulation: 0.1 }, description: 'Full face visor.' },
  { id: 'RiotHelmet', name: 'Riot Helmet', category: 'CLOTHING', weight: 1.8, value: 25, stackable: false,
    wear: { slot: 'HEAD', covers: [R.Head, R.Neck], bite: 0.85, scratch: 0.95, maxCondition: 150, faceGuard: true, insulation: 0.1 }, description: 'Visor and neck guard.' },
  // ---- Bags ----
  { id: 'SchoolBag', name: 'School Bag', category: 'BAG', weight: 0.5, value: 8, stackable: false,
    wear: { slot: 'BACK', covers: [], bite: 0, scratch: 0, maxCondition: 1000, capacity: 6 }, description: '+6 carry weight.' },
  { id: 'DuffelBag', name: 'Duffel Bag', category: 'BAG', weight: 0.9, value: 12, stackable: false,
    wear: { slot: 'BACK', covers: [], bite: 0, scratch: 0, maxCondition: 1000, capacity: 10 }, description: '+10 carry weight.' },
  { id: 'HikingBag', name: 'Hiking Bag', category: 'BAG', weight: 1.2, value: 20, stackable: false,
    wear: { slot: 'BACK', covers: [], bite: 0, scratch: 0, maxCondition: 1000, capacity: 15 }, description: '+15 carry weight.' },
  // ---- Repair, tools, materials ----
  { id: 'DuctTape', name: 'Duct Tape', category: 'MATERIAL', weight: 0.2, value: 6, stackable: true, repair: 0.4, description: 'Repairs the held weapon (+40%).' },
  { id: 'WoodGlue', name: 'Wood Glue', category: 'MATERIAL', weight: 0.2, value: 5, stackable: true, repair: 0.3, description: 'Repairs the held weapon (+30%).' },
  { id: 'CanOpener', name: 'Can Opener', category: 'TOOL', weight: 0.1, value: 4, stackable: false, opener: true, description: 'Opens cans safely.' },
  { id: 'EmptyBottle', name: 'Empty Bottle', category: 'MATERIAL', weight: 0.1, value: 1, stackable: true, description: 'Refill at a toilet tank, or make a Molotov.' },
  { id: 'Gasoline', name: 'Gasoline Can', category: 'MATERIAL', weight: 0.8, value: 6, stackable: true, description: 'Fuel for Molotov cocktails.' },
  // ---- Food ----
  { id: 'RawMeat', name: 'Raw Meat', category: 'FOOD', weight: 0.5, value: 5, stackable: true, food: { hunger: -30, thirst: 2 },
    perishable: { freshHours: 12, rotHours: 30 }, cookInto: 'CookedMeat', description: 'Cook it on a stove. Raw meat can make you sick.' },
  { id: 'CookedMeat', name: 'Cooked Meat', category: 'FOOD', weight: 0.5, value: 8, stackable: true, food: { hunger: -45, thirst: 4 },
    perishable: { freshHours: 24, rotHours: 60 }, description: 'Hot meal.' },
  { id: 'CannedSoup', name: 'Canned Soup', category: 'FOOD', weight: 0.5, value: 6, stackable: true, food: { hunger: -25, thirst: -10 }, needsOpener: true, description: 'Needs a can opener.' },
  { id: 'CannedTuna', name: 'Canned Tuna', category: 'FOOD', weight: 0.3, value: 6, stackable: true, food: { hunger: -22, thirst: 3 }, needsOpener: true, description: 'Needs a can opener.' },
  { id: 'Crackers', name: 'Crackers', category: 'FOOD', weight: 0.2, value: 3, stackable: true, food: { hunger: -10, thirst: 6 }, description: 'Keeps forever.' },
  { id: 'Milk', name: 'Milk Carton', category: 'DRINK', weight: 1.0, value: 5, stackable: true, food: { hunger: -8, thirst: -30 },
    perishable: { freshHours: 12, rotHours: 36 }, description: 'Drink it while it lasts.' },
  // ---- Distractions ----
  { id: 'AlarmClock', name: 'Alarm Clock', category: 'THROWABLE', weight: 0.4, value: 6, stackable: false,
    throwable: { kind: 'ALARM', range: 8 }, description: 'Throw it (aim + click): rings after 10 s, drawing zombies.' },
  { id: 'Firecrackers', name: 'Firecrackers', category: 'THROWABLE', weight: 0.1, value: 4, stackable: true,
    throwable: { kind: 'FIRECRACKER', range: 12 }, description: 'Loud enough to pull hordes. Throw far away.' },
  { id: 'Molotov', name: 'Molotov Cocktail', category: 'THROWABLE', weight: 0.6, value: 12, stackable: true,
    throwable: { kind: 'MOLOTOV', range: 10 }, description: 'Sets a 3x3 area ablaze for 10 s.' },
  // ---- Weapons ----
  { id: 'Nightstick', name: 'Nightstick', category: 'WEAPON', weight: 0.8, value: 12, stackable: false,
    weapon: { kind: 'BLUNT', damage: 0.9, range: 1.1, arcDeg: 80, swingTime: 0.6, maxHits: 1, knockdown: 0.35, soundRadius: 8 },
    maxCondition: 70, description: 'Police baton. Quick and durable.' },
  { id: 'Machete', name: 'Machete', category: 'WEAPON', weight: 1.1, value: 18, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.5, range: 1.25, arcDeg: 90, swingTime: 0.75, maxHits: 2, knockdown: 0.15, soundRadius: 8 },
    maxCondition: 50, description: 'Wide cleaving arc.' },
];
