import { WallMat } from './materials';
import type { BuildingDef } from './buildings_registry';

/**
 * World-content building archetypes for the county towns: hospital, strip
 * mall, library, bar and gun store (warehouse, fire station and motel already
 * exist and are now placed in town lots too).
 */

export type WorldBuildingKind = 'HOSPITAL' | 'STRIP_MALL' | 'LIBRARY' | 'BAR' | 'GUN_STORE';

export const WORLD_BUILDINGS: Record<WorldBuildingKind, BuildingDef> = {
  HOSPITAL: { kind: 'HOSPITAL', name: 'County Hospital', floors: 2, width: [14, 16], height: [13, 15], wall: WallMat.CONCRETE,
    rooms: [['EMERGENCY', 'PHARMACY', 'RECEPTION', 'WARD'], ['WARD', 'WARD', 'OFFICE', 'STORAGE']],
    guaranteed: [{ room: 'PHARMACY', items: [{ itemId: 'Bandage', count: 6 }, { itemId: 'Disinfectant', count: 3 }, { itemId: 'SutureNeedle', count: 3 },
      { itemId: 'Splint', count: 2 }, { itemId: 'Painkillers', count: 4 }] },
    { room: 'EMERGENCY', items: [{ itemId: 'Scrubs', count: 1 }, { itemId: 'SutureNeedle', count: 1 }] }] },
  STRIP_MALL: { kind: 'STRIP_MALL', name: 'Strip Mall', floors: 1, width: [15, 16], height: [10, 12], wall: WallMat.BRICK,
    rooms: [['BOUTIQUE', 'ELECTRONICS', 'PHARMACY', 'STORAGE']],
    guaranteed: [{ room: 'ELECTRONICS', items: [{ itemId: 'Battery', count: 4 }, { itemId: 'EmergencyRadio', count: 1 }] }] },
  LIBRARY: { kind: 'LIBRARY', name: 'Public Library', floors: 2, width: [13, 15], height: [11, 13], wall: WallMat.BRICK,
    rooms: [['LIBRARY', 'RECEPTION', 'OFFICE'], ['LIBRARY', 'LIBRARY']],
    guaranteed: [{ room: 'LIBRARY', items: [{ itemId: 'BookCarpentry1', count: 1 }, { itemId: 'BookFirstAid1', count: 1 }, { itemId: 'BookMechanics1', count: 1 },
      { itemId: 'BookFarming1', count: 1 }, { itemId: 'ComicBook', count: 2 }, { itemId: 'AnnotatedMap', count: 1 }] }] },
  BAR: { kind: 'BAR', name: 'Roadhouse Bar', floors: 1, width: [11, 13], height: [9, 11], wall: WallMat.SIDING,
    rooms: [['BAR', 'KITCHEN', 'BATHROOM', 'STORAGE']],
    guaranteed: [{ room: 'BAR', items: [{ itemId: 'Whiskey', count: 2 }, { itemId: 'Cigarettes', count: 2 }] }] },
  GUN_STORE: { kind: 'GUN_STORE', name: 'Guns & Sporting Goods', floors: 1, width: [11, 13], height: [9, 11], wall: WallMat.BRICK,
    rooms: [['GUN_SHOP', 'STORAGE', 'OFFICE']],
    guaranteed: [{ room: 'GUN_SHOP', items: [{ itemId: 'HuntingRifle', count: 1 }, { itemId: 'RifleAmmo', count: 20 }, { itemId: 'ShotgunShells', count: 12 },
      { itemId: 'HuntingKnife', count: 1 }, { itemId: 'HuntingBow', count: 1 }, { itemId: 'Arrow', count: 10 }, { itemId: 'GunCleaningKit', count: 1 }] }] },
};
