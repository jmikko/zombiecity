import { FloorMat } from './materials';
import { magazineLoot, skillBookLoot } from './books_registry';
import type { FurnitureRule, LootEntry, RoomDef } from './rooms_registry';

/**
 * Room programs of the county landmarks: the prison (cells, cell-block
 * corridor, warden's office, canteen, infirmary) and the farm co-op (feed &
 * seed store, back stockroom).
 */

export type CountyRoomType = 'CELL' | 'CELL_BLOCK' | 'WARDEN' | 'CANTEEN' | 'INFIRMARY' | 'COOP_STORE' | 'FEED_STORE';

const L = (itemId: string, weight: number, min = 1, max = 1): LootEntry => ({ itemId, weight, min, max });
const F = (key: string, min: number, max: number): FurnitureRule => ({ key, min, max });
const room = (type: CountyRoomType, name: string, floor: number, furniture: FurnitureRule[], rolls: [number, number], entries: LootEntry[]): RoomDef =>
  ({ type, name, floor, furniture, loot: { rolls, entries } });

export const COUNTY_ROOMS: Record<CountyRoomType, RoomDef> = {
  CELL: room('CELL', 'Cell', FloorMat.CONCRETE, [F('BUNK_BED', 1, 1), F('TOILET', 1, 1), F('LOCKER', 0, 1)], [0, 2],
    [L('Cigarettes', 4, 1, 3), L('ShatteredBottle', 1.5), L('StraightRazor', 1), L('Screwdriver', 0.8), L('Lighter', 1.5), L('Note', 1.2),
      L('Diary', 0.6), L('Painkillers', 1), L('Crackers', 1.5), L('Chips', 1.5), ...magazineLoot(1)]),
  CELL_BLOCK: room('CELL_BLOCK', 'Cell Block', FloorMat.CONCRETE, [F('TABLE', 0, 1)], [0, 0], []),
  WARDEN: room('WARDEN', "Warden's Office", FloorMat.CARPET, [F('DESK', 1, 1), F('FILING_CABINET', 1, 1), F('BOOKSHELF', 0, 1), F('GUN_LOCKER', 0, 1)], [2, 3],
    [L('Whiskey', 2), L('Cigarettes', 2, 1, 2), L('CarKey', 2), L('Pistol9mm', 0.8), L('Ammo9mm', 2, 6, 15), L('AnnotatedMap', 1), L('Note', 1.5),
      L('Painkillers', 1), L('Battery', 1), ...magazineLoot(0.8), ...skillBookLoot(2, 0.5)]),
  CANTEEN: room('CANTEEN', 'Canteen', FloorMat.TILE, [F('TABLE', 2, 4), F('COUNTER', 1, 2), F('FRIDGE', 1, 1), F('SINK', 0, 1)], [1, 3],
    [L('CannedBeans', 3, 1, 3), L('CannedSoup', 3, 1, 2), L('Bread', 2), L('Crackers', 2, 1, 2), L('WaterBottle', 2, 1, 2), L('Milk', 1.5),
      L('CanOpener', 1), L('KitchenKnife', 0.8), L('EmptyCan', 2, 1, 3)]),
  INFIRMARY: room('INFIRMARY', 'Infirmary', FloorMat.LINOLEUM, [F('HOSPITAL_BED', 2, 3), F('MED_CABINET', 1, 2), F('DESK', 0, 1)], [2, 3],
    [L('Bandage', 4, 1, 3), L('Disinfectant', 3), L('SutureNeedle', 2), L('Splint', 1.5), L('Painkillers', 3, 1, 2), L('Antibiotics', 1.2)]),
  COOP_STORE: room('COOP_STORE', 'Feed & Seed Store', FloorMat.WOOD, [F('SHELF', 3, 5), F('TOOL_RACK', 1, 2), F('CHECKOUT', 1, 1)], [2, 4],
    [L('SeedsCarrot', 3, 1, 4), L('SeedsPotato', 3, 1, 4), L('SeedsCabbage', 3, 1, 4), L('SeedsTomato', 3, 1, 4), L('Twine', 3, 1, 3),
      L('WateringCan', 1.5), L('Trowel', 1.5), L('Shovel', 0.8), L('LeatherGloves', 1.5), L('WorkBoots', 1), L('GarbageBag', 2, 1, 2),
      L('Raincoat', 0.8), L('BookFarming1', 0.6), L('Pitchfork', 0.8), L('GardenHoe', 1)]),
  FEED_STORE: room('FEED_STORE', 'Stockroom', FloorMat.CONCRETE, [F('HAY_BALE', 2, 4), F('CRATE', 2, 3), F('SHELF', 1, 2)], [1, 3],
    [L('SeedsPotato', 2, 2, 5), L('SeedsCarrot', 2, 2, 5), L('Twine', 2, 1, 4), L('Gasoline', 1.5), L('WoodenPlank', 2, 2, 4), L('Nails', 2, 4, 10),
      L('DuctTape', 1), L('Hammer', 0.8), L('HayHook', 1), L('Billhook', 0.6), L('Lighter', 1)]),
};
