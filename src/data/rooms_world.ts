import { FloorMat } from './materials';
import { magazineLoot, skillBookLoot } from './books_registry';
import type { FurnitureRule, LootEntry, RoomDef } from './rooms_registry';

/**
 * Room programs of the world-content buildings: hospital wards and ER, the
 * library stacks, strip-mall shops, the bar and the gun store.
 */

export type WorldRoomType = 'WARD' | 'EMERGENCY' | 'LIBRARY' | 'BOUTIQUE' | 'ELECTRONICS' | 'BAR' | 'GUN_SHOP' | 'FIRE_GEAR';

const L = (itemId: string, weight: number, min = 1, max = 1): LootEntry => ({ itemId, weight, min, max });
const F = (key: string, min: number, max: number): FurnitureRule => ({ key, min, max });
const room = (type: WorldRoomType, name: string, floor: number, furniture: FurnitureRule[], rolls: [number, number], entries: LootEntry[]): RoomDef =>
  ({ type, name, floor, furniture, loot: { rolls, entries } });

export const WORLD_ROOMS: Record<WorldRoomType, RoomDef> = {
  WARD: room('WARD', 'Hospital Ward', FloorMat.LINOLEUM, [F('HOSPITAL_BED', 2, 4), F('MED_CABINET', 1, 2)], [1, 3],
    [L('Bandage', 4, 1, 2), L('Painkillers', 3), L('Disinfectant', 2), L('Scrubs', 2), L('Splint', 1), L('LastMessage', 0.6), L('IdBadge', 0.8)]),
  EMERGENCY: room('EMERGENCY', 'Emergency Room', FloorMat.TILE, [F('HOSPITAL_BED', 1, 3), F('MED_CABINET', 2, 3), F('DESK', 0, 1)], [2, 3],
    [L('Bandage', 4, 1, 3), L('SutureNeedle', 3, 1, 2), L('Splint', 2), L('Disinfectant', 3), L('Painkillers', 2), L('Scrubs', 1)]),
  LIBRARY: room('LIBRARY', 'Library Stacks', FloorMat.CARPET, [F('BOOKSHELF', 3, 6), F('DESK', 1, 1), F('TABLE', 0, 2)], [2, 4],
    [...skillBookLoot(1, 1), ...skillBookLoot(2, 0.7), ...skillBookLoot(3, 0.4), ...magazineLoot(1.5), L('Diary', 0.8), L('AnnotatedMap', 0.4)]),
  BOUTIQUE: room('BOUTIQUE', 'Clothing Store', FloorMat.WOOD, [F('CLOTHES_RACK', 2, 4), F('CHECKOUT', 1, 1)], [1, 3],
    [L('Hoodie', 3), L('Jeans', 3), L('LeatherJacket', 1.2), L('WinterCoat', 1.2), L('Raincoat', 1.2), L('Scarf', 2), L('WoolHat', 2),
      L('Sneakers', 2), L('WorkBoots', 1), L('LeatherGloves', 1), L('CargoPants', 2), L('DuffelBag', 0.8), L('HikingBag', 0.5)]),
  ELECTRONICS: room('ELECTRONICS', 'Electronics Store', FloorMat.LINOLEUM, [F('SHELF', 2, 3), F('CHECKOUT', 1, 1)], [1, 3],
    [L('Battery', 4, 2, 4), L('Flashlight', 2), L('EmergencyRadio', 1.2), L('AlarmClock', 2), L('CopperWire', 1.5), L('CarBattery', 0.5), L('JumperCables', 0.6)]),
  BAR: room('BAR', 'Bar', FloorMat.WOOD, [F('BAR_COUNTER', 2, 3), F('POOL_TABLE', 0, 1), F('TABLE', 1, 2)], [1, 3],
    [L('Whiskey', 4, 1, 2), L('Soda', 2), L('Chips', 2), L('Cigarettes', 3, 1, 3), L('Lighter', 1), L('BaseballBat', 0.5), L('Note', 0.6), L('EmptyBottle', 2), L('DogTags', 0.3)]),
  GUN_SHOP: room('GUN_SHOP', 'Gun Counter', FloorMat.CONCRETE, [F('DISPLAY_CASE', 2, 3), F('GUN_RACK', 1, 2), F('CHECKOUT', 1, 1)], [2, 4],
    [L('Ammo9mm', 4, 8, 20), L('ShotgunShells', 3, 6, 12), L('RifleAmmo', 3, 6, 15), L('HuntingKnife', 2), L('HuntingRifle', 0.8), L('Shotgun', 0.6),
      L('Pistol9mm', 0.8), L('CamoJacket', 1), L('CombatBoots', 1), L('TrapBear', 1), L('FishingRod', 1), L('BaitWorm', 1, 2, 5),
      L('HuntingBow', 1), L('Crossbow', 0.6), L('Arrow', 2, 4, 12), L('CrossbowBolt', 1.5, 3, 10), L('GunOil', 1.5), L('GunCleaningKit', 1),
      L('Gunpowder', 1), L('EmptyCasing', 1, 10, 30), L('MagnumAmmo', 1, 6, 12), L('Ammo22', 1.5, 10, 30), L('LeverActionRifle', 0.4)]),
  FIRE_GEAR: room('FIRE_GEAR', 'Turnout Room', FloorMat.CONCRETE, [F('LOCKER', 3, 4), F('TOOL_RACK', 1, 1)], [1, 2],
    [L('TurnoutCoat', 2), L('FireHelmet', 2), L('WorkBoots', 2), L('LeatherGloves', 2), L('FireAxe', 1), L('Crowbar', 1), L('IdBadge', 1)]),
};
