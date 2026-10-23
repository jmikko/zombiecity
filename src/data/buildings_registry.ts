import { FloorMat, WallMat } from './materials';
import type { ItemStack } from '../sim/entities/inventory';

/** Procedural building archetypes, room programs, furniture rules and loot tables. */

export type RoomType =
  | 'LIVING_ROOM' | 'KITCHEN' | 'BEDROOM' | 'BATHROOM' | 'CLINIC' | 'PHARMACY'
  | 'HARDWARE' | 'STORAGE' | 'GROCERY' | 'OFFICE' | 'RECEPTION';

export interface FurnitureRule { key: string; min: number; max: number; }
export interface LootEntry { itemId: string; weight: number; min: number; max: number; }
export interface LootTable { rolls: [number, number]; entries: LootEntry[]; }

export interface RoomDef { type: RoomType; name: string; floor: number; furniture: FurnitureRule[]; loot: LootTable; }

const L = (itemId: string, weight: number, min = 1, max = 1): LootEntry => ({ itemId, weight, min, max });

export const ROOMS: Record<RoomType, RoomDef> = {
  LIVING_ROOM: { type: 'LIVING_ROOM', name: 'Living Room', floor: FloorMat.WOOD,
    furniture: [{ key: 'SOFA', min: 1, max: 1 }, { key: 'TV_STAND', min: 1, max: 1 }, { key: 'BOOKSHELF', min: 0, max: 1 }, { key: 'TABLE', min: 0, max: 1 }],
    loot: { rolls: [0, 2], entries: [L('Chips', 3), L('Soda', 2), L('Painkillers', 1), L('RippedSheet', 2), L('Screwdriver', 1), L('Battery', 1)] } },
  KITCHEN: { type: 'KITCHEN', name: 'Kitchen', floor: FloorMat.TILE,
    furniture: [{ key: 'COUNTER', min: 2, max: 3 }, { key: 'FRIDGE', min: 1, max: 1 }, { key: 'STOVE', min: 1, max: 1 }],
    loot: { rolls: [1, 3], entries: [L('CannedBeans', 4, 1, 2), L('WaterBottle', 3), L('Soda', 2), L('Apple', 3, 1, 3), L('Bread', 2), L('KitchenKnife', 2), L('Battery', 1)] } },
  BEDROOM: { type: 'BEDROOM', name: 'Bedroom', floor: FloorMat.CARPET,
    furniture: [{ key: 'BED', min: 1, max: 1 }, { key: 'DRESSER', min: 1, max: 1 }, { key: 'WARDROBE', min: 0, max: 1 }],
    loot: { rolls: [0, 2], entries: [L('RippedSheet', 4, 1, 2), L('Painkillers', 1), L('BaseballBat', 1), L('Ammo9mm', 1, 4, 10), L('Pistol9mm', 0.3), L('Flashlight', 0.5)] } },
  BATHROOM: { type: 'BATHROOM', name: 'Bathroom', floor: FloorMat.LINOLEUM,
    furniture: [{ key: 'TOILET', min: 1, max: 1 }, { key: 'MED_CABINET', min: 1, max: 1 }],
    loot: { rolls: [1, 2], entries: [L('Bandage', 3), L('Disinfectant', 2), L('Painkillers', 2), L('RippedSheet', 2)] } },
  CLINIC: { type: 'CLINIC', name: 'Exam Room', floor: FloorMat.LINOLEUM,
    furniture: [{ key: 'HOSPITAL_BED', min: 1, max: 2 }, { key: 'MED_CABINET', min: 1, max: 2 }, { key: 'DESK', min: 0, max: 1 }],
    loot: { rolls: [1, 3], entries: [L('Bandage', 4, 1, 2), L('Disinfectant', 3), L('SutureNeedle', 2), L('Splint', 2), L('Painkillers', 2)] } },
  PHARMACY: { type: 'PHARMACY', name: 'Pharmacy', floor: FloorMat.TILE,
    furniture: [{ key: 'PHARMACY_SHELF', min: 2, max: 4 }, { key: 'CHECKOUT', min: 0, max: 1 }],
    loot: { rolls: [2, 3], entries: [L('Bandage', 5, 1, 3), L('Disinfectant', 3), L('SutureNeedle', 2), L('Painkillers', 3, 1, 2), L('Splint', 2)] } },
  RECEPTION: { type: 'RECEPTION', name: 'Reception', floor: FloorMat.TILE,
    furniture: [{ key: 'DESK', min: 1, max: 1 }, { key: 'FILING_CABINET', min: 1, max: 1 }, { key: 'SOFA', min: 0, max: 1 }],
    loot: { rolls: [0, 2], entries: [L('Painkillers', 2), L('Bandage', 2), L('Soda', 1)] } },
  HARDWARE: { type: 'HARDWARE', name: 'Hardware Floor', floor: FloorMat.CONCRETE,
    furniture: [{ key: 'TOOL_RACK', min: 2, max: 3 }, { key: 'SHELF', min: 1, max: 2 }, { key: 'WORKBENCH', min: 1, max: 1 }, { key: 'CRATE', min: 1, max: 2 }],
    loot: { rolls: [1, 3], entries: [L('Hammer', 3), L('Nails', 5, 4, 12), L('WoodenPlank', 5, 2, 4), L('Crowbar', 1), L('Screwdriver', 2), L('FireAxe', 0.5), L('Flashlight', 1), L('Battery', 2, 1, 3)] } },
  STORAGE: { type: 'STORAGE', name: 'Storage', floor: FloorMat.CONCRETE,
    furniture: [{ key: 'CRATE', min: 2, max: 4 }, { key: 'SHELF', min: 1, max: 2 }],
    loot: { rolls: [0, 2], entries: [L('WoodenPlank', 3, 1, 3), L('Nails', 3, 2, 8), L('CannedBeans', 2), L('WaterBottle', 2), L('RippedSheet', 1), L('Battery', 1)] } },
  GROCERY: { type: 'GROCERY', name: 'Grocery Aisles', floor: FloorMat.LINOLEUM,
    furniture: [{ key: 'SHELF', min: 3, max: 5 }, { key: 'FREEZER', min: 1, max: 2 }, { key: 'CHECKOUT', min: 1, max: 1 }],
    loot: { rolls: [1, 3], entries: [L('CannedBeans', 4, 1, 3), L('Chips', 4, 1, 3), L('Bread', 3), L('WaterBottle', 4, 1, 2), L('Soda', 3, 1, 3), L('Apple', 2, 1, 4)] } },
  OFFICE: { type: 'OFFICE', name: 'Office', floor: FloorMat.CARPET,
    furniture: [{ key: 'DESK', min: 1, max: 2 }, { key: 'FILING_CABINET', min: 1, max: 1 }, { key: 'LOCKER', min: 0, max: 1 }],
    loot: { rolls: [0, 2], entries: [L('Soda', 2), L('Painkillers', 1), L('Ammo9mm', 0.5, 3, 8), L('Screwdriver', 1), L('Battery', 1)] } },
};

export type BuildingKind = 'HOUSE' | 'CLINIC' | 'HARDWARE_STORE' | 'GROCERY';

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
    rooms: [['LIVING_ROOM', 'KITCHEN', 'BATHROOM'], ['BEDROOM', 'BEDROOM', 'BATHROOM']], guaranteed: [] },
  CLINIC: { kind: 'CLINIC', name: 'Medical Clinic', floors: 2, width: [12, 14], height: [11, 13], wall: WallMat.PLASTER,
    rooms: [['RECEPTION', 'PHARMACY', 'CLINIC'], ['CLINIC', 'OFFICE', 'STORAGE']],
    guaranteed: [{ room: 'PHARMACY', items: [{ itemId: 'Bandage', count: 3 }, { itemId: 'Disinfectant', count: 2 }, { itemId: 'SutureNeedle', count: 2 }, { itemId: 'Splint', count: 1 }] }] },
  HARDWARE_STORE: { kind: 'HARDWARE_STORE', name: 'Hardware Store', floors: 2, width: [11, 13], height: [10, 12], wall: WallMat.BRICK,
    rooms: [['HARDWARE', 'STORAGE'], ['STORAGE', 'OFFICE']],
    guaranteed: [{ room: 'HARDWARE', items: [{ itemId: 'Hammer', count: 1 }, { itemId: 'Nails', count: 12 }, { itemId: 'WoodenPlank', count: 6 }] }] },
  GROCERY: { kind: 'GROCERY', name: 'Corner Grocery', floors: 1, width: [12, 14], height: [10, 12], wall: WallMat.BRICK,
    rooms: [['GROCERY', 'STORAGE']], guaranteed: [] },
};

/** Lot assignment for the 16-lot neighbourhood (EMPTY = park / parking). */
export const NEIGHBORHOOD_LOTS: (BuildingKind | 'EMPTY')[] = [
  'CLINIC', 'HARDWARE_STORE', 'GROCERY',
  'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE', 'HOUSE',
  'EMPTY', 'EMPTY', 'EMPTY', 'EMPTY',
];

/** Generic loot for outdoor containers (car trunks). */
export const CAR_LOOT: LootTable = {
  rolls: [0, 2], entries: [L('WaterBottle', 2), L('Crowbar', 1), L('Flashlight', 0.6), L('Battery', 1), L('Chips', 2), L('Bandage', 1), L('ShotgunShells', 0.5, 2, 6)],
};
