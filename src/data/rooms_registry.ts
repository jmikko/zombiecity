import { FloorMat } from './materials';
import { type LootEntry, type LootTable } from './buildings_registry';
import { magazineLoot, skillBookLoot } from './books_registry';

/**
 * Procedural room archetypes: floor materials, required / optional furniture,
 * and per-room loot tables. When proc-gen places a room of this type, it
 * draws from these defs.
 */

export type RoomType =
  | 'LIVING_ROOM' | 'KITCHEN' | 'BEDROOM' | 'BATHROOM' | 'GARAGE' | 'OFFICE'
  | 'STORAGE' | 'SHED' | 'STORE_FLOOR' | 'PHARMACY' | 'EXAM_ROOM'
  | 'GROCERY_FLOOR' | 'GAS_FLOOR' | 'HARDWARE_FLOOR' | 'POLICE_OFFICE'
  | 'ARMORY' | 'CELL' | 'BROADCAST';

export interface FurnitureRule { key: string; min: number; max: number; }
export interface RoomDef {
  type: RoomType; name: string; floor: number; furniture: FurnitureRule[]; loot: LootTable;
}

const L = (itemId: string, weight: number, min = 1, max = 1): LootEntry => ({ itemId, weight, count: [min, max] });
const F = (key: string, min: number, max: number): FurnitureRule => ({ key, min, max });
const room = (type: RoomType, name: string, floor: number, furniture: FurnitureRule[], rolls: [number, number], entries: LootEntry[]): RoomDef =>
  ({ type, name, floor, furniture, loot: { rolls, entries } });

export const ROOMS: Record<RoomType, RoomDef> = {
  LIVING_ROOM: room('LIVING_ROOM', 'Living Room', FloorMat.WOOD, [F('SOFA', 1, 1), F('TV_STAND', 1, 1), F('BOOKSHELF', 0, 1), F('TABLE', 0, 1)], [0, 2],
    [L('Chips', 3), L('Soda', 2), L('Painkillers', 1), L('RippedSheet', 2), L('Screwdriver', 1), L('Battery', 1), L('AlarmClock', 0.6), L('DuctTape', 0.5),
      L('Cigarettes', 1.5, 1, 2), ...magazineLoot(1), ...skillBookLoot(1, 0.4)]),
  KITCHEN: room('KITCHEN', 'Kitchen', FloorMat.TILE, [F('COUNTER', 2, 3), F('FRIDGE', 1, 1), F('STOVE', 1, 1)], [0, 2],
    [L('CannedBeans', 3, 1, 2), L('WaterBottle', 3), L('Soda', 2), L('Apple', 3, 1, 3), L('Bread', 2), L('KitchenKnife', 2), L('Battery', 1),
      L('CanOpener', 1.5), L('RawMeat', 1.2), L('Milk', 1.5), L('CannedSoup', 1.5), L('CannedTuna', 1), L('Crackers', 1), L('EmptyCan', 2, 1, 2),
      L('GarbageBag', 1.5), L('Carrot', 1), L('Tomato', 1)]),
  BEDROOM: room('BEDROOM', 'Bedroom', FloorMat.CARPET, [F('BED', 1, 1), F('DRESSER', 1, 1), F('WARDROBE', 0, 1)], [1, 3],
    [L('RippedSheet', 3, 1, 2), L('Painkillers', 1), L('BaseballBat', 1), L('Ammo9mm', 1, 4, 10), L('Pistol9mm', 0.3), L('Flashlight', 0.5),
      L('AlarmClock', 0.6), L('HikingBag', 0.3), L('DuctTape', 0.5), L('Sweater', 0.5), L('Raincoat', 0.5), L('LeatherJacket', 0.3),
      L('Cigarettes', 1.5, 1, 2), ...magazineLoot(1), ...skillBookLoot(1, 0.5)]),
  BATHROOM: room('BATHROOM', 'Bathroom', FloorMat.TILE, [F('TOILET', 1, 1), F('SINK', 1, 1), F('BATH', 0, 1)], [1, 2],
    [L('Bandage', 3, 1, 3), L('Painkillers', 2), L('Disinfectant', 2), L('Antibiotics', 1), L('RippedSheet', 2, 1, 3),
      L('Splint', 1), L('SutureNeedle', 1)]),
  GARAGE: room('GARAGE', 'Garage', FloorMat.CONCRETE, [F('SHELVES', 1, 2), F('CRATE', 1, 2)], [2, 4],
    [L('Hammer', 2), L('Nails', 3, 5, 15), L('WoodenPlank', 3, 2, 5), L('Crowbar', 1), L('BaseballBat', 1), L('Flashlight', 1),
      L('Battery', 2, 1, 3), L('DuctTape', 2), L('WoodGlue', 2), L('WorkBoots', 1), L('LeatherGloves', 1), L('Gasoline', 1),
      L('Wrench', 1.5), L('Screwdriver', 2), L('Tarp', 1), L('CarBattery', 0.8), L('CarTire', 1), L('EngineParts', 0.8),
      ...skillBookLoot(1, 0.6)]),
  SHED: room('SHED', 'Shed', FloorMat.CONCRETE, [F('SHELVES', 1, 2)], [1, 3],
    [L('WoodenPlank', 3, 1, 3), L('Nails', 3, 2, 8), L('CannedBeans', 2), L('WaterBottle', 2), L('RippedSheet', 1), L('Battery', 1),
      L('DuctTape', 0.5), L('EmptyBottle', 1), L('Gasoline', 0.5), L('EmptyCan', 3, 1, 3), L('Twine', 1.5), L('Hinge', 1.5)]),
  OFFICE: room('OFFICE', 'Office', FloorMat.CARPET, [F('DESK', 1, 2), F('BOOKSHELF', 1, 2), F('CHAIR', 1, 2)], [1, 3],
    [L('Painkillers', 1), L('Ammo9mm', 0.5, 2, 6), L('Flashlight', 0.5), L('Battery', 1), L('DuctTape', 1),
      L('Cigarettes', 1.5, 1, 2), ...magazineLoot(2), ...skillBookLoot(1, 0.8)]),
  STORAGE: room('STORAGE', 'Storage', FloorMat.CONCRETE, [F('SHELVES', 2, 4), F('CRATE', 1, 3)], [2, 5],
    [L('CannedSoup', 3), L('CannedTuna', 3), L('Crackers', 3), L('Milk', 2), L('RawMeat', 2), L('CanOpener', 1), L('Firecrackers', 0.5), L('Battery', 1),
      L('WoodenPlank', 2, 2, 4), L('Nails', 2, 4, 10), L('GarbageBag', 2, 1, 3), L('WireTrapKit', 0.6), L('TrapLurePost', 0.6)]),
  STORE_FLOOR: room('STORE_FLOOR', 'Shop', FloorMat.TILE, [F('SHELVES', 2, 4), F('COUNTER', 1, 1)], [2, 4],
    [L('Soda', 2), L('Painkillers', 1), L('Ammo9mm', 0.5, 3, 8), L('Screwdriver', 1), L('Battery', 1), L('AlarmClock', 1), L('DuctTape', 0.5),
      L('Cigarettes', 2, 1, 3), ...magazineLoot(1.5), ...skillBookLoot(1, 0.4)]),
  PHARMACY: room('PHARMACY', 'Pharmacy', FloorMat.TILE, [F('SHELVES', 2, 3), F('COUNTER', 1, 1)], [2, 4],
    [L('Bandage', 3, 2, 4), L('Painkillers', 3, 1, 3), L('Antibiotics', 2, 1, 2), L('Disinfectant', 2, 1, 2),
      L('Splint', 2), L('SutureNeedle', 2), L('RippedSheet', 2, 2, 4), ...skillBookLoot(1, 0.5)]),
  EXAM_ROOM: room('EXAM_ROOM', 'Exam Room', FloorMat.TILE, [F('DESK', 1, 1), F('SHELVES', 1, 2)], [1, 3],
    [L('Bandage', 2, 1, 2), L('Disinfectant', 2), L('Painkillers', 1), L('Antibiotics', 1), L('Splint', 1), L('SutureNeedle', 1)]),
  GROCERY_FLOOR: room('GROCERY_FLOOR', 'Grocery', FloorMat.TILE, [F('SHELVES', 3, 6), F('COUNTER', 1, 2), F('FRIDGE', 1, 2)], [3, 6],
    [L('CannedBeans', 3, 1, 3), L('CannedSoup', 3, 1, 3), L('CannedTuna', 3, 1, 3), L('Chips', 3, 1, 2), L('Soda', 3, 1, 3),
      L('WaterBottle', 3, 1, 3), L('Crackers', 3, 1, 3), L('Apple', 2, 1, 3), L('Bread', 2, 1, 2), L('Milk', 2, 1, 2),
      L('RawMeat', 1.5, 1, 2), L('CanOpener', 1), L('GarbageBag', 1.5, 1, 2), L('Carrot', 2, 1, 3), L('Potato', 2, 1, 3),
      L('Tomato', 2, 1, 3), L('Cabbage', 2, 1, 3), L('Cigarettes', 2, 1, 3)]),
  GAS_FLOOR: room('GAS_FLOOR', 'Gas Station', FloorMat.TILE, [F('SHELVES', 2, 4), F('COUNTER', 1, 1), F('FRIDGE', 1, 2)], [2, 4],
    [L('Chips', 3), L('Soda', 3), L('Crackers', 2), L('Firecrackers', 2, 1, 3), L('Gasoline', 1), L('CannedTuna', 1), L('DuctTape', 1), L('Battery', 1),
      L('Cigarettes', 3, 1, 4), ...magazineLoot(2)]),
  HARDWARE_FLOOR: room('HARDWARE_FLOOR', 'Hardware Store', FloorMat.CONCRETE, [F('SHELVES', 3, 6), F('COUNTER', 1, 1)], [3, 6],
    [L('Gasoline', 3, 1, 2), L('DuctTape', 2), L('WoodGlue', 1), L('EmptyBottle', 2, 1, 3), L('Crowbar', 1), L('Machete', 0.5), L('WorkBoots', 1), L('LeatherGloves', 1),
      L('Hammer', 2), L('Nails', 3, 6, 20), L('WoodenPlank', 3, 3, 6), L('Sledgehammer', 0.5), L('Generator', 0.4),
      L('TrapLurePost', 0.5), L('Twine', 1.5), L('Wrench', 1.5), L('CarBattery', 1), L('CarTire', 1.5), L('EngineParts', 1.2), L('ScrapMetal', 2, 1, 3)]),
  POLICE_OFFICE: room('POLICE_OFFICE', 'Police Office', FloorMat.CARPET, [F('DESK', 1, 2), F('CHAIR', 1, 2), F('SHELVES', 1, 2)], [1, 3],
    [L('Painkillers', 1), L('Ammo9mm', 1.5, 3, 8), L('Flashlight', 1), L('Battery', 1.5), L('PoliceVest', 0.5), L('Nightstick', 1), L('RiotHelmet', 0.3),
      L('Cigarettes', 1.5, 1, 2), ...magazineLoot(1)]),
  ARMORY: room('ARMORY', 'Armory', FloorMat.CONCRETE, [F('SHELVES', 2, 4), F('CRATE', 1, 2)], [3, 5],
    [L('Pistol9mm', 2), L('Shotgun', 1), L('Ammo9mm', 3, 6, 18), L('ShotgunShells', 2.5, 4, 12), L('PoliceVest', 1), L('RiotHelmet', 1),
      L('Nightstick', 1.5), L('Firecrackers', 1, 2, 4)]),
  CELL: room('CELL', 'Cell', FloorMat.CONCRETE, [F('BED', 1, 1), F('TOILET', 1, 1)], [0, 1],
    [L('RippedSheet', 2), L('EmptyBottle', 1), L('Chips', 0.5), L('Cigarettes', 1)]),
  BROADCAST: room('BROADCAST', 'Broadcast Room', FloorMat.TILE, [F('RADIO_CONSOLE', 1, 1), F('DESK', 1, 1), F('SHELVES', 1, 2)], [1, 2],
    [L('Battery', 3, 1, 3), L('Soda', 2), L('EmergencyRadio', 1), L('Flashlight', 1)]),
};
