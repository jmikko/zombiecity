import { WallMat } from './materials';
import type { BuildingDef } from './buildings_registry';

/**
 * County landmark buildings: the prison (cell blocks, administration with the
 * armory and warden's office, mess hall + infirmary) and the farm co-op store.
 * Cell blocks are carved by `world/county/prison_blocks.ts` (rows of barred
 * cells); the rest use the regular BSP building generator.
 */

export type CountyBuildingKind = 'CELL_BLOCK' | 'PRISON_ADMIN' | 'PRISON_SERVICES' | 'FARM_COOP';

export const COUNTY_BUILDINGS: Record<CountyBuildingKind, BuildingDef> = {
  CELL_BLOCK: { kind: 'CELL_BLOCK', name: 'Cell Block', floors: 1, width: [22, 26], height: [10, 10], wall: WallMat.CONCRETE,
    rooms: [['CELL_BLOCK']], guaranteed: [] },
  PRISON_ADMIN: { kind: 'PRISON_ADMIN', name: 'Prison Administration', floors: 2, width: [13, 15], height: [11, 13], wall: WallMat.CONCRETE,
    rooms: [['RECEPTION', 'ARMORY', 'LOCKER_ROOM'], ['WARDEN', 'OFFICE', 'STORAGE']],
    guaranteed: [{ room: 'ARMORY', items: [{ itemId: 'Shotgun', count: 1 }, { itemId: 'ShotgunShells', count: 16 }, { itemId: 'Ammo9mm', count: 24 },
      { itemId: 'RiotHelmet', count: 2 }, { itemId: 'PoliceVest', count: 2 }, { itemId: 'RiotBaton', count: 1 }] },
    { room: 'WARDEN', items: [{ itemId: 'CarKey', count: 1 }, { itemId: 'Whiskey', count: 1 }] }] },
  PRISON_SERVICES: { kind: 'PRISON_SERVICES', name: 'Mess Hall & Infirmary', floors: 1, width: [15, 16], height: [12, 14], wall: WallMat.CONCRETE,
    rooms: [['CANTEEN', 'INFIRMARY', 'KITCHEN', 'STORAGE']],
    guaranteed: [{ room: 'INFIRMARY', items: [{ itemId: 'Bandage', count: 4 }, { itemId: 'Disinfectant', count: 2 }, { itemId: 'SutureNeedle', count: 2 },
      { itemId: 'Antibiotics', count: 1 }] }] },
  FARM_COOP: { kind: 'FARM_COOP', name: 'Farm Co-op', floors: 1, width: [15, 16], height: [11, 13], wall: WallMat.LOG,
    rooms: [['COOP_STORE', 'FEED_STORE', 'OFFICE']],
    guaranteed: [{ room: 'COOP_STORE', items: [{ itemId: 'SeedsCarrot', count: 3 }, { itemId: 'SeedsPotato', count: 3 }, { itemId: 'SeedsCabbage', count: 3 },
      { itemId: 'SeedsTomato', count: 3 }, { itemId: 'Twine', count: 4 }, { itemId: 'WateringCan', count: 1 }, { itemId: 'Trowel', count: 1 }] },
    { room: 'FEED_STORE', items: [{ itemId: 'Shovel', count: 1 }, { itemId: 'Pitchfork', count: 1 }, { itemId: 'GardenHoe', count: 1 }] }] },
};
