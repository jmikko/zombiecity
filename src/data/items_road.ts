import type { ItemDef } from './item_types';

/** Road logistics: towing gear (vehicle_tow.ts). */
export const ROAD_ITEMS: ItemDef[] = [
  { id: 'TowStrap', name: 'Tow Strap', category: 'TOOL', weight: 1.5, value: 12, stackable: true,
    description: 'Heavy ratchet strap. At a vehicle: hitch it behind the nearest other car and drag it along. Z while driving detaches it.' },
];
