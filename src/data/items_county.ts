import { BodyRegionId as R } from '../core/types';
import type { ItemDef } from './item_types';

/** County-scale additions: hunting, military, cold-weather gear, utilities and the campaign radio. */

const TORSO_ARMS = [R.TorsoUpper, R.TorsoLower, R.ArmLeft, R.ArmRight];
const FEET = [R.FootLeft, R.FootRight];

export const COUNTY_ITEMS: ItemDef[] = [
  // ---- Hunting & military weapons ----
  { id: 'HuntingRifle', name: 'Hunting Rifle', category: 'FIREARM', weight: 3.8, value: 70, stackable: false,
    weapon: { kind: 'FIREARM', damage: 4.0, range: 32, arcDeg: 0, swingTime: 1.3, maxHits: 1, knockdown: 0.5, soundRadius: 100, ammoItem: 'RifleAmmo', magazine: 5, spreadDeg: 2.5 },
    description: 'Bolt action. Accurate at long range, kills almost anything in one hit — and the whole valley hears it.' },
  { id: 'RifleAmmo', name: '.308 Rounds', category: 'AMMO', weight: 0.02, value: 2, stackable: true, description: 'Rifle ammunition.' },
  { id: 'HuntingKnife', name: 'Hunting Knife', category: 'WEAPON', weight: 0.4, value: 12, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.0, range: 0.95, arcDeg: 60, swingTime: 0.45, maxHits: 1, knockdown: 0.05, soundRadius: 6 },
    maxCondition: 60, description: 'Quick, quiet and tough. Opens cans too.' },
  { id: 'Sledgehammer', name: 'Sledgehammer', category: 'WEAPON', weight: 5.0, value: 20, stackable: false,
    weapon: { kind: 'BLUNT', damage: 2.8, range: 1.45, arcDeg: 95, swingTime: 1.45, maxHits: 3, knockdown: 0.8, soundRadius: 10 },
    maxCondition: 120, description: 'Crushes skulls and doors alike. Very tiring.' },
  // ---- Food ----
  { id: 'MRE', name: 'MRE Ration', category: 'FOOD', weight: 0.5, value: 10, stackable: true, food: { hunger: -45, thirst: 5 }, description: 'Military meal. Self-heating, keeps for years.' },
  { id: 'TaintedWater', name: 'Tainted Water', category: 'DRINK', weight: 0.6, value: 1, stackable: true, food: { hunger: 0, thirst: -40 },
    emptyInto: 'EmptyBottle', cookInto: 'WaterBottle', description: 'From a river, lake or rain barrel. Boil it first or risk getting sick.' },
  // ---- Clothing ----
  { id: 'WinterCoat', name: 'Winter Coat', category: 'CLOTHING', weight: 1.8, value: 16, stackable: false,
    wear: { slot: 'TORSO', covers: TORSO_ARMS, bite: 0.3, scratch: 0.55, maxCondition: 70, insulation: 0.5 }, description: 'Thick padding. Warm even when wet.' },
  { id: 'Raincoat', name: 'Raincoat', category: 'CLOTHING', weight: 0.7, value: 8, stackable: false,
    wear: { slot: 'TORSO', covers: TORSO_ARMS, bite: 0.08, scratch: 0.25, maxCondition: 35, insulation: 0.15, waterproof: true }, description: 'Keeps you dry in the rain.' },
  { id: 'WoolHat', name: 'Wool Hat', category: 'CLOTHING', weight: 0.1, value: 3, stackable: false,
    wear: { slot: 'HEAD', covers: [R.Head], bite: 0.05, scratch: 0.2, maxCondition: 25, insulation: 0.2, tearable: true }, description: 'Most heat leaves through the head.' },
  { id: 'CamoJacket', name: 'Camo Jacket', category: 'CLOTHING', weight: 1.4, value: 18, stackable: false,
    wear: { slot: 'TORSO', covers: TORSO_ARMS, bite: 0.4, scratch: 0.65, maxCondition: 80, insulation: 0.3 }, description: 'Military issue. Tough weave.' },
  { id: 'MilitaryHelmet', name: 'Military Helmet', category: 'CLOTHING', weight: 1.2, value: 22, stackable: false,
    wear: { slot: 'HEAD', covers: [R.Head], bite: 0.75, scratch: 0.9, maxCondition: 140 }, description: 'Kevlar helmet. No visor.' },
  { id: 'CombatBoots', name: 'Combat Boots', category: 'CLOTHING', weight: 1.3, value: 16, stackable: false,
    wear: { slot: 'FEET', covers: FEET, bite: 0.6, scratch: 0.85, maxCondition: 110, insulation: 0.1 }, description: 'Laced to the shin.' },
  // ---- Tools & utilities ----
  { id: 'Lighter', name: 'Lighter', category: 'TOOL', weight: 0.05, value: 6, stackable: false, description: 'Lights campfires.' },
  { id: 'Generator', name: 'Generator', category: 'TOOL', weight: 22, value: 60, stackable: false,
    description: 'Use to set it down on the tile you face. Fuel it with gasoline to power fridges, stoves and lights nearby. Loud.' },
  { id: 'EmergencyRadio', name: 'Emergency Radio', category: 'TOOL', weight: 0.8, value: 25, stackable: false,
    description: 'Hand-crank band radio. Use it to listen for broadcasts.' },
  // ---- Wilderness, Fishing, Hunting & Foraging ----
  { id: 'FishingRod', name: 'Fishing Rod', category: 'TOOL', weight: 0.8, value: 12, stackable: false, description: 'Rod and reel for catching fish in rivers and lakes.' },
  { id: 'BaitWorm', name: 'Bait Worm', category: 'MATERIAL', weight: 0.01, value: 1, stackable: true, description: 'Live earthworm. Foraged from damp soil, used as fishing bait.' },
  { id: 'RawFish', name: 'Raw Fish', category: 'FOOD', weight: 0.4, value: 4, stackable: true, food: { hunger: -25, thirst: 1 },
    perishable: { freshHours: 12, rotHours: 24 }, cookInto: 'CookedFish', description: 'Fresh river catch. Needs cooking.' },
  { id: 'CookedFish', name: 'Cooked Fish', category: 'FOOD', weight: 0.4, value: 8, stackable: true, food: { hunger: -38, thirst: 3 },
    perishable: { freshHours: 24, rotHours: 48 }, description: 'Flaky cooked fish.' },
  { id: 'RawVenison', name: 'Raw Venison', category: 'FOOD', weight: 0.8, value: 8, stackable: true, food: { hunger: -35, thirst: 2 },
    perishable: { freshHours: 16, rotHours: 36 }, cookInto: 'CookedVenison', description: 'Lean venison meat. Cook before eating.' },
  { id: 'CookedVenison', name: 'Cooked Venison', category: 'FOOD', weight: 0.8, value: 14, stackable: true, food: { hunger: -55, thirst: 4 },
    perishable: { freshHours: 36, rotHours: 72 }, description: 'Rich roasted venison steak.' },
  { id: 'RawRabbit', name: 'Raw Rabbit', category: 'FOOD', weight: 0.3, value: 4, stackable: true, food: { hunger: -20, thirst: 1 },
    perishable: { freshHours: 14, rotHours: 30 }, cookInto: 'CookedRabbit', description: 'Small game meat.' },
  { id: 'CookedRabbit', name: 'Cooked Rabbit', category: 'FOOD', weight: 0.3, value: 7, stackable: true, food: { hunger: -32, thirst: 2 },
    perishable: { freshHours: 28, rotHours: 60 }, description: 'Tender cooked rabbit.' },
  { id: 'WildBerries', name: 'Wild Berries', category: 'FOOD', weight: 0.1, value: 2, stackable: true, food: { hunger: -8, thirst: -4 },
    perishable: { freshHours: 48, rotHours: 96 }, description: 'Sweet wild blackberries.' },
  { id: 'WildMushrooms', name: 'Wild Mushrooms', category: 'FOOD', weight: 0.15, value: 3, stackable: true, food: { hunger: -14, thirst: 0 },
    perishable: { freshHours: 36, rotHours: 84 }, description: 'Edible forest mushrooms.' },
  { id: 'PoisonousMushrooms', name: 'Poisonous Mushrooms', category: 'FOOD', weight: 0.15, value: 1, stackable: true, food: { hunger: -5, thirst: 0 },
    perishable: { freshHours: 36, rotHours: 84 }, description: 'Toxic red-capped mushrooms. Causes illness if eaten.' },
  { id: 'AnimalHide', name: 'Animal Hide', category: 'MATERIAL', weight: 0.6, value: 6, stackable: true, description: 'Tough raw animal pelt.' },
  { id: 'TreeBranch', name: 'Tree Branch', category: 'MATERIAL', weight: 0.4, value: 1, stackable: true,
    weapon: { kind: 'BLUNT', damage: 0.5, range: 0.9, arcDeg: 60, swingTime: 0.6, maxHits: 1, knockdown: 0.1, soundRadius: 6 },
    description: 'Sturdy fallen branch for kindling or improvised club.' },
  { id: 'SharpStone', name: 'Sharp Stone', category: 'MATERIAL', weight: 0.3, value: 1, stackable: true, description: 'Sharp flint stone found while foraging.' },
];
