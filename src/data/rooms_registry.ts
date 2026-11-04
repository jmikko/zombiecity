import { FloorMat } from './materials';
import { magazineLoot, skillBookLoot } from './books_registry';
import { weaponLootFor } from './rooms_weapons_loot';
import { WORLD_ROOMS, type WorldRoomType } from './rooms_world';
import { COUNTY_ROOMS, type CountyRoomType } from './rooms_county';
import { medicineLootFor } from './items_medicine';

/** Room programs: floor material, furniture rules and loot tables per room type. */

export type RoomType =
  | 'LIVING_ROOM' | 'KITCHEN' | 'BEDROOM' | 'BATHROOM' | 'CLINIC' | 'PHARMACY'
  | 'HARDWARE' | 'STORAGE' | 'GROCERY' | 'OFFICE' | 'RECEPTION'
  | 'ARMORY' | 'LOCKER_ROOM' | 'BREAK_ROOM' | 'CLASSROOM' | 'CAFETERIA' | 'NURSE'
  | 'NAVE' | 'GAS_SHOP' | 'GARAGE'
  | 'DORM' | 'DINING' | 'BARN' | 'WAREHOUSE' | 'WORKSHOP' | 'MESS_HALL' | 'BROADCAST' | 'CABIN' | 'MOTEL_ROOM' | 'ARSENAL'
  | WorldRoomType | CountyRoomType;

export interface FurnitureRule { key: string; min: number; max: number; }
export interface LootEntry { itemId: string; weight: number; min: number; max: number; }
export interface LootTable { rolls: [number, number]; entries: LootEntry[]; }

export interface RoomDef { type: RoomType; name: string; floor: number; furniture: FurnitureRule[]; loot: LootTable; }

export const L = (itemId: string, weight: number, min = 1, max = 1): LootEntry => ({ itemId, weight, min, max });
const F = (key: string, min: number, max: number): FurnitureRule => ({ key, min, max });
const room = (type: RoomType, name: string, floor: number, furniture: FurnitureRule[], rolls: [number, number], entries: LootEntry[]): RoomDef =>
  ({ type, name, floor, furniture, loot: { rolls, entries: [...entries, ...weaponLootFor(type), ...medicineLootFor(type)] } });

export const ROOMS: Record<RoomType, RoomDef> = {
  LIVING_ROOM: room('LIVING_ROOM', 'Living Room', FloorMat.WOOD, [F('SOFA', 1, 1), F('TV_STAND', 1, 1), F('BOOKSHELF', 0, 1), F('TABLE', 0, 1)], [0, 2],
    [L('Chips', 3), L('Soda', 2), L('Painkillers', 1), L('RippedSheet', 2), L('Screwdriver', 1), L('Battery', 1), L('AlarmClock', 0.6), L('DuctTape', 0.5),
      L('Cigarettes', 1.5, 1, 2), ...magazineLoot(1), ...skillBookLoot(1, 0.4)]),
  KITCHEN: room('KITCHEN', 'Kitchen', FloorMat.TILE, [F('SINK', 1, 1), F('COUNTER', 1, 2), F('FRIDGE', 1, 1), F('STOVE', 1, 1)], [0, 2],
    [L('CannedBeans', 3, 1, 2), L('WaterBottle', 3), L('Soda', 2), L('Apple', 3, 1, 3), L('Bread', 2), L('KitchenKnife', 2), L('Battery', 1),
      L('CanOpener', 1.5), L('RawMeat', 1.2), L('Milk', 1.5), L('CannedSoup', 1.5), L('CannedTuna', 1), L('Crackers', 1), L('EmptyCan', 2, 1, 2),
      L('GarbageBag', 1.5), L('Carrot', 1), L('Tomato', 1)]),
  BEDROOM: room('BEDROOM', 'Bedroom', FloorMat.CARPET, [F('BED', 1, 1), F('DRESSER', 1, 1), F('WARDROBE', 0, 1)], [1, 3],
    [L('RippedSheet', 3, 1, 2), L('Painkillers', 1), L('BaseballBat', 1), L('Ammo9mm', 1, 4, 10), L('Pistol9mm', 0.3), L('Flashlight', 0.5),
      L('Hoodie', 2), L('Jeans', 2), L('Sneakers', 1.5), L('Scarf', 1), L('LeatherJacket', 0.5), L('BikerHelmet', 0.3), L('SchoolBag', 0.4), L('AlarmClock', 1),
      L('Cigarettes', 1, 1, 2), ...magazineLoot(0.8)]),
  BATHROOM: room('BATHROOM', 'Bathroom', FloorMat.LINOLEUM, [F('TOILET', 1, 1), F('MED_CABINET', 1, 1)], [1, 2],
    [L('Bandage', 3), L('Disinfectant', 2), L('Painkillers', 2), L('RippedSheet', 2)]),
  CLINIC: room('CLINIC', 'Exam Room', FloorMat.LINOLEUM, [F('HOSPITAL_BED', 1, 2), F('MED_CABINET', 1, 2), F('DESK', 0, 1)], [1, 3],
    [L('Bandage', 4, 1, 2), L('Disinfectant', 3), L('SutureNeedle', 2), L('Splint', 2), L('Painkillers', 2)]),
  PHARMACY: room('PHARMACY', 'Pharmacy', FloorMat.TILE, [F('PHARMACY_SHELF', 2, 4), F('CHECKOUT', 0, 1)], [2, 3],
    [L('Bandage', 5, 1, 3), L('Disinfectant', 3), L('SutureNeedle', 2), L('Painkillers', 3, 1, 2), L('Splint', 2)]),
  RECEPTION: room('RECEPTION', 'Reception', FloorMat.TILE, [F('DESK', 1, 1), F('FILING_CABINET', 1, 1), F('SOFA', 0, 1)], [0, 2],
    [L('Painkillers', 2), L('Bandage', 2), L('Soda', 1), L('Scarf', 0.5)]),
  HARDWARE: room('HARDWARE', 'Hardware Floor', FloorMat.CONCRETE, [F('TOOL_RACK', 2, 3), F('SHELF', 1, 2), F('WORKBENCH', 1, 1), F('CRATE', 1, 2)], [1, 3],
    [L('Hammer', 3), L('Nails', 5, 4, 12), L('WoodenPlank', 5, 2, 4), L('Crowbar', 1), L('Screwdriver', 2), L('FireAxe', 0.5), L('Flashlight', 1),
      L('Battery', 2, 1, 3), L('DuctTape', 2), L('WoodGlue', 2), L('WorkBoots', 1), L('LeatherGloves', 1), L('Gasoline', 1),
      L('Twine', 2), L('TrapTripwire', 0.5), L('TrapSpikes', 0.5), L('Hinge', 2, 1, 2), L('GarbageBag', 1.5), L('Trowel', 1), L('WateringCan', 0.8), L('FishingRod', 0.8)]),
  STORAGE: room('STORAGE', 'Storage', FloorMat.CONCRETE, [F('CRATE', 2, 4), F('SHELF', 1, 2)], [0, 2],
    [L('WoodenPlank', 3, 1, 3), L('Nails', 3, 2, 8), L('CannedBeans', 2), L('WaterBottle', 2), L('RippedSheet', 1), L('Battery', 1),
      L('DuctTape', 0.5), L('EmptyBottle', 1), L('Gasoline', 0.5), L('EmptyCan', 3, 1, 3), L('Twine', 1.5), L('Hinge', 1.5)]),
  GROCERY: room('GROCERY', 'Grocery Aisles', FloorMat.LINOLEUM, [F('SHELF', 3, 5), F('FREEZER', 1, 2), F('CHECKOUT', 1, 1)], [1, 3],
    [L('CannedBeans', 3, 1, 3), L('Chips', 3, 1, 3), L('Bread', 3), L('WaterBottle', 4, 1, 2), L('Soda', 3, 1, 3), L('Apple', 2, 1, 4),
      L('CannedSoup', 3), L('CannedTuna', 3), L('Crackers', 3), L('Milk', 2), L('RawMeat', 2), L('CanOpener', 1), L('Firecrackers', 0.5), L('Battery', 1),
      L('Potato', 2, 1, 3), L('Cabbage', 1.5, 1, 2)]),
  OFFICE: room('OFFICE', 'Office', FloorMat.CARPET, [F('DESK', 1, 2), F('FILING_CABINET', 1, 1), F('LOCKER', 0, 1)], [0, 2],
    [L('Soda', 2), L('Painkillers', 1), L('Ammo9mm', 0.5, 3, 8), L('Screwdriver', 1), L('Battery', 1), L('AlarmClock', 1), L('DuctTape', 0.5),
      ...magazineLoot(1), ...skillBookLoot(2, 0.4)]),
  ARMORY: room('ARMORY', 'Armory', FloorMat.CONCRETE, [F('GUN_LOCKER', 2, 3), F('LOCKER', 1, 1)], [1, 3],
    [L('Pistol9mm', 2), L('Ammo9mm', 4, 8, 20), L('Shotgun', 1), L('ShotgunShells', 2, 4, 10), L('PoliceVest', 2), L('RiotHelmet', 1.5), L('Nightstick', 2)]),
  LOCKER_ROOM: room('LOCKER_ROOM', 'Locker Room', FloorMat.TILE, [F('LOCKER', 3, 4), F('TABLE', 0, 1)], [1, 2],
    [L('Hoodie', 2), L('CargoPants', 2), L('Sneakers', 1), L('WorkBoots', 1), L('LeatherGloves', 1), L('Nightstick', 1), L('DuffelBag', 1)]),
  BREAK_ROOM: room('BREAK_ROOM', 'Break Room', FloorMat.LINOLEUM, [F('SINK', 1, 1), F('COUNTER', 0, 1), F('FRIDGE', 1, 1), F('TABLE', 1, 1)], [1, 2],
    [L('Crackers', 2), L('Milk', 2), L('CannedTuna', 2), L('Soda', 2), L('CanOpener', 1), L('Cigarettes', 2, 1, 2), ...magazineLoot(1)]),
  CLASSROOM: room('CLASSROOM', 'Classroom', FloorMat.LINOLEUM, [F('DESK', 2, 4), F('LOCKER', 0, 2)], [0, 2],
    [L('SchoolBag', 3), L('Chips', 2), L('Crackers', 2), L('Apple', 1), L('AlarmClock', 1), L('Scarf', 1), L('Hoodie', 1),
      ...magazineLoot(1), ...skillBookLoot(3, 0.4)]),
  CAFETERIA: room('CAFETERIA', 'Cafeteria', FloorMat.TILE, [F('SINK', 1, 1), F('COUNTER', 1, 1), F('FRIDGE', 1, 1), F('FREEZER', 1, 1), F('TABLE', 1, 2)], [1, 3],
    [L('RawMeat', 3, 1, 2), L('Milk', 3), L('CannedSoup', 2), L('Bread', 2), L('CanOpener', 1), L('WaterBottle', 2)]),
  NURSE: room('NURSE', "Nurse's Office", FloorMat.LINOLEUM, [F('HOSPITAL_BED', 1, 1), F('MED_CABINET', 1, 2)], [1, 2],
    [L('Bandage', 3), L('Disinfectant', 2), L('Painkillers', 2), L('Splint', 1)]),
  NAVE: room('NAVE', 'Nave', FloorMat.WOOD, [F('BELL', 1, 1), F('PEW', 3, 6)], [0, 0], []),
  GAS_SHOP: room('GAS_SHOP', 'Gas Station Shop', FloorMat.LINOLEUM, [F('SHELF', 2, 3), F('CHECKOUT', 1, 1), F('FREEZER', 1, 1)], [1, 3],
    [L('Chips', 3), L('Soda', 3), L('Crackers', 2), L('Firecrackers', 2, 1, 3), L('Gasoline', 1), L('CannedTuna', 1), L('DuctTape', 1), L('Battery', 1),
      L('Cigarettes', 3, 1, 3), ...magazineLoot(1.2)]),
  GARAGE: room('GARAGE', 'Garage', FloorMat.CONCRETE, [F('CRATE', 1, 2), F('TOOL_RACK', 1, 1), F('WORKBENCH', 1, 1)], [1, 3],
    [L('Gasoline', 3, 1, 2), L('DuctTape', 2), L('WoodGlue', 1), L('EmptyBottle', 2, 1, 3), L('Crowbar', 1), L('Machete', 0.5), L('WorkBoots', 1), L('LeatherGloves', 1),
      L('TrapLurePost', 0.5), L('Twine', 1.5), L('Wrench', 1.5), L('CarBattery', 1), L('CarTire', 1.5), L('EngineParts', 1.2), L('ScrapMetal', 2, 1, 3),
      L('Ladder', 0.8)]),
  DORM: room('DORM', 'Dormitory', FloorMat.LINOLEUM, [F('BUNK_BED', 2, 4), F('LOCKER', 1, 2)], [1, 2],
    [L('CamoJacket', 1), L('CombatBoots', 1), L('MRE', 2), L('Bandage', 2), L('WoolHat', 1.5), L('RifleAmmo', 0.6, 3, 8), L('Painkillers', 1),
      L('Cigarettes', 1.5, 1, 2), ...magazineLoot(1)]),
  DINING: room('DINING', 'Dining Room', FloorMat.TILE, [F('TABLE', 2, 4), F('SOFA', 0, 1), F('CHECKOUT', 0, 1)], [0, 2],
    [L('Soda', 3), L('Chips', 2), L('Crackers', 2), L('CannedSoup', 1), L('WaterBottle', 1)]),
  BARN: room('BARN', 'Barn', FloorMat.DIRT, [F('HAY_BALE', 2, 5), F('TOOL_RACK', 1, 1), F('CRATE', 1, 2), F('WORKBENCH', 0, 1)], [1, 3],
    [L('Hammer', 1.5), L('Nails', 2, 4, 10), L('WoodenPlank', 2, 2, 4), L('Gasoline', 2), L('Sledgehammer', 0.5), L('Generator', 0.5),
      L('Lighter', 1), L('WorkBoots', 1), L('LeatherGloves', 1), L('RawMeat', 1), L('Apple', 1.5, 2, 5), L('Raincoat', 0.6),
      L('Trowel', 1.5), L('WateringCan', 1.2), L('SeedsCarrot', 2, 1, 3), L('SeedsPotato', 2, 1, 3), L('SeedsCabbage', 2, 1, 3), L('SeedsTomato', 2, 1, 3),
      L('Ladder', 0.8)]),
  WAREHOUSE: room('WAREHOUSE', 'Warehouse Floor', FloorMat.CONCRETE, [F('SHELF', 3, 6), F('CRATE', 2, 4)], [1, 3],
    [L('CannedBeans', 3, 2, 4), L('WaterBottle', 3, 1, 3), L('WoodenPlank', 2, 2, 5), L('Nails', 2, 6, 14), L('Battery', 2, 1, 3),
      L('DuctTape', 1.5), L('Generator', 0.4), L('Gasoline', 1), L('Crackers', 2, 1, 3), L('Raincoat', 0.5)]),
  WORKSHOP: room('WORKSHOP', 'Workshop', FloorMat.CONCRETE, [F('WORKBENCH', 1, 2), F('TOOL_RACK', 1, 2), F('CRATE', 1, 2)], [1, 3],
    [L('Hammer', 2), L('Screwdriver', 2), L('Crowbar', 1), L('Sledgehammer', 0.8), L('DuctTape', 2), L('WoodGlue', 1.5),
      L('Generator', 0.6), L('Gasoline', 1.5), L('LeatherGloves', 1.5), L('WorkBoots', 1)]),
  MESS_HALL: room('MESS_HALL', 'Mess Hall', FloorMat.TILE, [F('TABLE', 2, 4), F('COUNTER', 1, 2), F('FRIDGE', 1, 1)], [1, 3],
    [L('MRE', 4, 1, 3), L('WaterBottle', 3, 1, 2), L('CannedBeans', 2), L('CanOpener', 1)]),
  BROADCAST: room('BROADCAST', 'Broadcast Booth', FloorMat.CARPET, [F('RADIO_CONSOLE', 1, 1), F('DESK', 1, 1), F('FILING_CABINET', 0, 1)], [0, 2],
    [L('Battery', 3, 1, 3), L('Soda', 2), L('EmergencyRadio', 1), L('Flashlight', 1)]),
  CABIN: room('CABIN', 'Cabin', FloorMat.WOOD, [F('BED', 1, 1), F('STOVE', 1, 1), F('GUN_RACK', 0, 1), F('DRESSER', 0, 1), F('TABLE', 0, 1)], [1, 3],
    [L('HuntingRifle', 0.5), L('RifleAmmo', 1.5, 4, 10), L('HuntingKnife', 1.2), L('WinterCoat', 1), L('WoolHat', 1.5), L('CannedBeans', 2),
      L('Lighter', 1.5), L('WaterBottle', 1.5), L('RawMeat', 1), L('Raincoat', 0.6), L('TrapBear', 1.5), L('FishingRod', 1), L('BaitWorm', 2, 1, 3)]),
  MOTEL_ROOM: room('MOTEL_ROOM', 'Motel Room', FloorMat.CARPET, [F('BED', 1, 1), F('DRESSER', 0, 1), F('TV_STAND', 0, 1)], [0, 2],
    [L('Soda', 2), L('Chips', 2), L('Painkillers', 1), L('Hoodie', 1), L('Pistol9mm', 0.15), L('Ammo9mm', 0.4, 3, 8), L('AlarmClock', 1)]),
  ARSENAL: room('ARSENAL', 'Arsenal', FloorMat.CONCRETE, [F('GUN_LOCKER', 2, 3), F('CRATE', 1, 2)], [2, 4],
    [L('HuntingRifle', 1.5), L('RifleAmmo', 4, 10, 25), L('Shotgun', 1), L('ShotgunShells', 2, 6, 12), L('MilitaryHelmet', 1.5),
      L('CamoJacket', 1.5), L('CombatBoots', 1.5), L('PoliceVest', 1), L('MRE', 2, 1, 3)]),
  ...WORLD_ROOMS,
  ...COUNTY_ROOMS,
};
