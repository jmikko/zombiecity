import { WallMat } from './materials';
import { L, type LootTable, type RoomType } from './rooms_registry';
import type { ItemStack } from '../sim/entities/inventory';
import { WORLD_BUILDINGS, type WorldBuildingKind } from './buildings_world';
import { COUNTY_BUILDINGS, type CountyBuildingKind } from './buildings_county';

/** Procedural building archetypes, room programs, furniture rules and loot tables. */

export { ROOMS } from './rooms_registry';
export type { RoomType, RoomDef, FurnitureRule, LootEntry, LootTable } from './rooms_registry';

export type BuildingKind =
  | 'HOUSE' | 'CLINIC' | 'HARDWARE_STORE' | 'GROCERY' | 'POLICE_STATION' | 'GAS_STATION' | 'SCHOOL' | 'CHURCH'
  | 'FIRE_STATION' | 'OFFICE' | 'APARTMENTS' | 'DINER' | 'MOTEL' | 'FARMHOUSE' | 'BARN' | 'CABIN' | 'WAREHOUSE' | 'FACTORY'
  | 'TRAILER' | 'BARRACKS' | 'MILITARY_HQ' | 'RADIO_STATION' | WorldBuildingKind | CountyBuildingKind;

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  floors: number;
  width: [number, number];
  height: [number, number];
  wall: number;
  /** Room program per floor, largest rooms first. */
  rooms: RoomType[][];
  /** Items guaranteed in the first container of a room type. */
  guaranteed: { room: RoomType; items: ItemStack[] }[];
}

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  HOUSE: { kind: 'HOUSE', name: 'Two-Story House', floors: 2, width: [10, 12], height: [9, 11], wall: WallMat.SIDING,
    rooms: [['LIVING_ROOM', 'KITCHEN', 'BATHROOM'], ['BEDROOM', 'BEDROOM', 'BATHROOM']],
    guaranteed: [{ room: 'KITCHEN', items: [{ itemId: 'CookingPot', count: 1 }] }] },
  CLINIC: { kind: 'CLINIC', name: 'Medical Clinic', floors: 2, width: [12, 14], height: [11, 13], wall: WallMat.PLASTER,
    rooms: [['RECEPTION', 'PHARMACY', 'CLINIC'], ['CLINIC', 'OFFICE', 'STORAGE']],
    guaranteed: [{ room: 'PHARMACY', items: [{ itemId: 'Bandage', count: 3 }, { itemId: 'Disinfectant', count: 2 }, { itemId: 'SutureNeedle', count: 2 }, { itemId: 'Splint', count: 1 }] }] },
  HARDWARE_STORE: { kind: 'HARDWARE_STORE', name: 'Hardware Store', floors: 2, width: [11, 13], height: [10, 12], wall: WallMat.BRICK,
    rooms: [['HARDWARE', 'STORAGE'], ['STORAGE', 'OFFICE']],
    guaranteed: [{ room: 'HARDWARE', items: [{ itemId: 'Hammer', count: 1 }, { itemId: 'Nails', count: 12 }, { itemId: 'WoodenPlank', count: 6 }, { itemId: 'CopperWire', count: 2 }, { itemId: 'SolarPanel', count: 1 }, { itemId: 'Shovel', count: 1 }] }] },
  GROCERY: { kind: 'GROCERY', name: 'Corner Grocery', floors: 1, width: [12, 14], height: [10, 12], wall: WallMat.BRICK,
    rooms: [['GROCERY', 'STORAGE']], guaranteed: [] },
  POLICE_STATION: { kind: 'POLICE_STATION', name: 'Police Station', floors: 2, width: [13, 15], height: [11, 13], wall: WallMat.CONCRETE,
    rooms: [['RECEPTION', 'LOCKER_ROOM', 'ARMORY'], ['OFFICE', 'BREAK_ROOM', 'STORAGE']],
    guaranteed: [{ room: 'ARMORY', items: [{ itemId: 'Pistol9mm', count: 1 }, { itemId: 'Ammo9mm', count: 30 }, { itemId: 'PoliceVest', count: 1 }, { itemId: 'RiotHelmet', count: 1 }] }] },
  GAS_STATION: { kind: 'GAS_STATION', name: 'Gas Station', floors: 1, width: [11, 13], height: [8, 10], wall: WallMat.PLASTER,
    rooms: [['GAS_SHOP', 'GARAGE']],
    guaranteed: [{ room: 'GARAGE', items: [{ itemId: 'Gasoline', count: 2 }, { itemId: 'EmptyBottle', count: 2 }, { itemId: 'DuctTape', count: 1 }, { itemId: 'SiphonHose', count: 1 }, { itemId: 'JumperCables', count: 1 }] }] },
  SCHOOL: { kind: 'SCHOOL', name: 'School', floors: 2, width: [14, 16], height: [12, 14], wall: WallMat.BRICK,
    rooms: [['CAFETERIA', 'CLASSROOM', 'NURSE'], ['CLASSROOM', 'CLASSROOM', 'OFFICE']],
    guaranteed: [{ room: 'CLASSROOM', items: [{ itemId: 'SchoolBag', count: 1 }] }] },
  CHURCH: { kind: 'CHURCH', name: 'Church', floors: 1, width: [12, 14], height: [11, 13], wall: WallMat.PLASTER,
    rooms: [['NAVE', 'OFFICE']], guaranteed: [] },
  FIRE_STATION: { kind: 'FIRE_STATION', name: 'Fire Station', floors: 2, width: [13, 15], height: [11, 13], wall: WallMat.BRICK,
    rooms: [['GARAGE', 'FIRE_GEAR', 'BREAK_ROOM'], ['DORM', 'OFFICE']],
    guaranteed: [{ room: 'GARAGE', items: [{ itemId: 'FireAxe', count: 2 }, { itemId: 'Raincoat', count: 1 }] },
      { room: 'FIRE_GEAR', items: [{ itemId: 'TurnoutCoat', count: 1 }, { itemId: 'FireHelmet', count: 1 }] }] },
  OFFICE: { kind: 'OFFICE', name: 'Office Building', floors: 2, width: [12, 15], height: [10, 13], wall: WallMat.CONCRETE,
    rooms: [['RECEPTION', 'OFFICE', 'OFFICE'], ['OFFICE', 'OFFICE', 'BREAK_ROOM']], guaranteed: [] },
  APARTMENTS: { kind: 'APARTMENTS', name: 'Apartment Block', floors: 2, width: [13, 16], height: [12, 14], wall: WallMat.BRICK,
    rooms: [['LIVING_ROOM', 'BEDROOM', 'KITCHEN', 'BATHROOM', 'BEDROOM'], ['LIVING_ROOM', 'BEDROOM', 'KITCHEN', 'BEDROOM', 'BATHROOM']], guaranteed: [] },
  DINER: { kind: 'DINER', name: 'Diner', floors: 1, width: [11, 13], height: [8, 10], wall: WallMat.PLASTER,
    rooms: [['DINING', 'KITCHEN', 'STORAGE']], guaranteed: [] },
  MOTEL: { kind: 'MOTEL', name: 'Motel', floors: 1, width: [15, 16], height: [10, 12], wall: WallMat.SIDING,
    rooms: [['RECEPTION', 'MOTEL_ROOM', 'MOTEL_ROOM', 'MOTEL_ROOM', 'MOTEL_ROOM', 'BATHROOM']], guaranteed: [] },
  FARMHOUSE: { kind: 'FARMHOUSE', name: 'Farmhouse', floors: 2, width: [10, 12], height: [9, 11], wall: WallMat.SIDING,
    rooms: [['KITCHEN', 'LIVING_ROOM', 'BATHROOM'], ['BEDROOM', 'BEDROOM', 'STORAGE']], guaranteed: [] },
  BARN: { kind: 'BARN', name: 'Barn', floors: 1, width: [12, 14], height: [9, 11], wall: WallMat.LOG,
    rooms: [['BARN', 'STORAGE']], guaranteed: [] },
  CABIN: { kind: 'CABIN', name: 'Cabin', floors: 1, width: [7, 9], height: [6, 8], wall: WallMat.LOG,
    rooms: [['CABIN', 'BATHROOM']], guaranteed: [] },
  WAREHOUSE: { kind: 'WAREHOUSE', name: 'Warehouse', floors: 1, width: [15, 16], height: [12, 14], wall: WallMat.METAL,
    rooms: [['WAREHOUSE', 'WAREHOUSE', 'OFFICE']], guaranteed: [] },
  FACTORY: { kind: 'FACTORY', name: 'Factory', floors: 1, width: [15, 16], height: [12, 14], wall: WallMat.METAL,
    rooms: [['WORKSHOP', 'WORKSHOP', 'STORAGE', 'OFFICE']], guaranteed: [{ room: 'WORKSHOP', items: [{ itemId: 'Generator', count: 1 }] }] },
  TRAILER: { kind: 'TRAILER', name: 'Trailer', floors: 1, width: [8, 9], height: [4, 5], wall: WallMat.METAL,
    rooms: [['LIVING_ROOM', 'BEDROOM']], guaranteed: [] },
  BARRACKS: { kind: 'BARRACKS', name: 'Barracks', floors: 1, width: [14, 16], height: [9, 11], wall: WallMat.CONCRETE,
    rooms: [['DORM', 'DORM', 'BATHROOM']], guaranteed: [] },
  MILITARY_HQ: { kind: 'MILITARY_HQ', name: 'Base Headquarters', floors: 2, width: [13, 15], height: [11, 13], wall: WallMat.CONCRETE,
    rooms: [['RECEPTION', 'ARSENAL', 'MESS_HALL'], ['OFFICE', 'BROADCAST', 'OFFICE']],
    guaranteed: [{ room: 'ARSENAL', items: [{ itemId: 'HuntingRifle', count: 1 }, { itemId: 'RifleAmmo', count: 20 }, { itemId: 'MilitaryHelmet', count: 1 }] }] },
  RADIO_STATION: { kind: 'RADIO_STATION', name: 'Radio Station', floors: 1, width: [11, 13], height: [8, 10], wall: WallMat.CONCRETE,
    rooms: [['BROADCAST', 'OFFICE', 'STORAGE']], guaranteed: [{ room: 'STORAGE', items: [{ itemId: 'Gasoline', count: 1 }] }] },
  ...WORLD_BUILDINGS,
  ...COUNTY_BUILDINGS,
};

/** Lot assignment for the 16-lot neighbourhood (EMPTY = park / parking). */
export const NEIGHBORHOOD_LOTS: (BuildingKind | 'EMPTY')[] = [
  'CLINIC', 'HARDWARE_STORE', 'GROCERY', 'POLICE_STATION', 'GAS_STATION', 'SCHOOL', 'CHURCH',
  'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE',
  'EMPTY', 'EMPTY', 'EMPTY',
];

/** Generic loot for outdoor containers (car trunks). */
export const CAR_LOOT: LootTable = {
  rolls: [0, 2], entries: [L('WaterBottle', 2), L('Crowbar', 1), L('Flashlight', 0.6), L('Battery', 1), L('Chips', 2), L('Bandage', 1),
    L('ShotgunShells', 0.5, 2, 6), L('Gasoline', 1), L('DuctTape', 0.5), L('HikingBag', 0.3), L('LeatherJacket', 0.3), L('CarKey', 0.5), L('OilFilter', 0.5),
    L('SiphonHose', 0.4), L('JumperCables', 0.4), L('TowStrap', 0.3)],
};
