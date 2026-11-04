import type { FurnitureDef } from './furniture_registry';

/** Furniture for the world-content buildings: gun store cases, bar, boutique racks, pool table; prison towers, farm silos. */
export const WORLD_FURNITURE: FurnitureDef[] = [
  { id: 61, key: 'DISPLAY_CASE', name: 'Glass Display Case', color: 0x6a7480, height: 24, blocksVision: false, container: 'Display Case', fixed: true },
  { id: 62, key: 'BAR_COUNTER', name: 'Bar Counter', color: 0x5a3820, height: 24, blocksVision: false, container: 'Bar Shelf', fixed: true },
  { id: 63, key: 'CLOTHES_RACK', name: 'Clothes Rack', color: 0x8a8f96, height: 40, blocksVision: false, container: 'Clothes Rack' },
  { id: 64, key: 'POOL_TABLE', name: 'Pool Table', color: 0x2e6a3a, height: 18, blocksVision: false, container: null },
  { id: 65, key: 'GUARD_TOWER', name: 'Guard Tower', color: 0x8a8a84, height: 120, blocksVision: false, container: 'Tower Lockbox', outdoor: true, fixed: true },
  { id: 66, key: 'SILO', name: 'Grain Silo', color: 0xa8aeb0, height: 132, blocksVision: true, container: null, outdoor: true, fixed: true },
];
