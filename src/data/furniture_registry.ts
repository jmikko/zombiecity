import { WORLD_FURNITURE } from './furniture_world';

/**
 * Furniture definitions. All furniture occupies exactly one tile and blocks
 * movement; tall pieces also block vision. `container` names the loot
 * container a piece provides (null = decorative).
 */
export interface FurnitureDef {
  id: number;
  key: string;
  name: string;
  color: number;
  height: number;          // render height in pixels
  blocksVision: boolean;
  container: string | null;
  outdoor?: boolean;
  fixed?: boolean;         // bolted down: cannot be lifted or smashed
  vehicle?: boolean;
  burntOf?: string;        // burnt-out wreck of this vehicle key: same model, charred
}

const defs: FurnitureDef[] = [
  { id: 1, key: 'COUNTER', name: 'Kitchen Counter', color: 0x9c8b70, height: 22, blocksVision: false, container: 'Counter Cupboard' },
  { id: 2, key: 'FRIDGE', name: 'Fridge', color: 0xd9dcd6, height: 46, blocksVision: false, container: 'Fridge' },
  { id: 3, key: 'STOVE', name: 'Stove', color: 0x55585c, height: 22, blocksVision: false, container: 'Oven' },
  { id: 4, key: 'TABLE', name: 'Table', color: 0x7b5634, height: 18, blocksVision: false, container: null },
  { id: 5, key: 'SOFA', name: 'Sofa', color: 0x56607a, height: 18, blocksVision: false, container: null },
  { id: 6, key: 'TV_STAND', name: 'TV Stand', color: 0x2b2b2e, height: 26, blocksVision: false, container: 'TV Cabinet' },
  { id: 7, key: 'BOOKSHELF', name: 'Bookshelf', color: 0x6a4626, height: 48, blocksVision: false, container: 'Bookshelf' },
  { id: 8, key: 'BED', name: 'Bed', color: 0x9aa7b8, height: 14, blocksVision: false, container: null },
  { id: 9, key: 'DRESSER', name: 'Dresser', color: 0x7f5a38, height: 26, blocksVision: false, container: 'Dresser' },
  { id: 10, key: 'WARDROBE', name: 'Wardrobe', color: 0x5f4128, height: 50, blocksVision: false, container: 'Wardrobe' },
  { id: 11, key: 'TOILET', name: 'Toilet', color: 0xe6e6e0, height: 16, blocksVision: false, container: null },
  { id: 12, key: 'MED_CABINET', name: 'Medicine Cabinet', color: 0xcfd8d2, height: 34, blocksVision: false, container: 'Medicine Cabinet' },
  { id: 13, key: 'SHELF', name: 'Store Shelf', color: 0x8a8f96, height: 44, blocksVision: false, container: 'Shelf' },
  { id: 14, key: 'CRATE', name: 'Wooden Crate', color: 0x8b6a3e, height: 22, blocksVision: false, container: 'Crate' },
  { id: 15, key: 'TOOL_RACK', name: 'Tool Rack', color: 0x6b5a48, height: 44, blocksVision: false, container: 'Tool Rack' },
  { id: 16, key: 'WORKBENCH', name: 'Workbench', color: 0x8a6a40, height: 22, blocksVision: false, container: 'Workbench Drawer' },
  { id: 17, key: 'CHECKOUT', name: 'Checkout Counter', color: 0x5e6f7d, height: 22, blocksVision: false, container: 'Register' },
  { id: 18, key: 'HOSPITAL_BED', name: 'Hospital Bed', color: 0xdfe6ea, height: 16, blocksVision: false, container: null },
  { id: 19, key: 'DESK', name: 'Desk', color: 0x6e5236, height: 20, blocksVision: false, container: 'Desk Drawer' },
  { id: 20, key: 'FILING_CABINET', name: 'Filing Cabinet', color: 0x7d858c, height: 34, blocksVision: false, container: 'Filing Cabinet' },
  { id: 21, key: 'PHARMACY_SHELF', name: 'Pharmacy Shelf', color: 0xe2e8e4, height: 44, blocksVision: false, container: 'Pharmacy Shelf' },
  { id: 22, key: 'FREEZER', name: 'Freezer', color: 0xc8d4dc, height: 26, blocksVision: false, container: 'Freezer' },
  { id: 23, key: 'TREE', name: 'Tree', color: 0x2f5a2a, height: 70, blocksVision: false, container: null, outdoor: true },
  { id: 24, key: 'CAR', name: 'Wrecked Sedan', color: 0x3b5a82, height: 34, blocksVision: false, container: 'Car Trunk', outdoor: true, vehicle: true },
  { id: 25, key: 'BUSH', name: 'Bush', color: 0x3d6b33, height: 18, blocksVision: false, container: null, outdoor: true },
  { id: 27, key: 'PEW', name: 'Pew', color: 0x6e4b2a, height: 20, blocksVision: false, container: null },
  { id: 28, key: 'GUN_LOCKER', name: 'Gun Locker', color: 0x3d4652, height: 50, blocksVision: false, container: 'Gun Locker', fixed: true },
  { id: 29, key: 'PUMP', name: 'Fuel Pump', color: 0xb8402e, height: 40, blocksVision: false, container: null, outdoor: true },
  { id: 30, key: 'BELL', name: 'Church Bell', color: 0xb08d3c, height: 46, blocksVision: false, container: null, fixed: true },
  { id: 31, key: 'HAY_BALE', name: 'Hay Bale', color: 0xc8a850, height: 20, blocksVision: false, container: null },
  { id: 32, key: 'RADIO_CONSOLE', name: 'Radio Console', color: 0x4a5058, height: 30, blocksVision: false, container: null, fixed: true },
  { id: 33, key: 'RADIO_MAST', name: 'Radio Mast', color: 0xb0b4b8, height: 120, blocksVision: false, container: null, outdoor: true, fixed: true },
  { id: 34, key: 'TENT', name: 'Army Tent', color: 0x5e6a44, height: 30, blocksVision: true, container: 'Tent Supplies', outdoor: true },
  { id: 35, key: 'SANDBAGS', name: 'Sandbags', color: 0x9a8a62, height: 14, blocksVision: false, container: null, outdoor: true },
  { id: 36, key: 'GENERATOR', name: 'Generator', color: 0xb8902e, height: 22, blocksVision: false, container: null },
  { id: 37, key: 'RAIN_BARREL', name: 'Rain Barrel', color: 0x3a5a7a, height: 24, blocksVision: false, container: null, outdoor: true },
  { id: 38, key: 'CAMPFIRE', name: 'Campfire', color: 0xd06a2a, height: 10, blocksVision: false, container: null, outdoor: true },
  { id: 39, key: 'PICNIC_TABLE', name: 'Picnic Table', color: 0x8a6a44, height: 16, blocksVision: false, container: null, outdoor: true },
  { id: 40, key: 'TRACTOR', name: 'Tractor', color: 0x3a7a3a, height: 36, blocksVision: false, container: 'Tractor Toolbox', outdoor: true, vehicle: true },
  { id: 41, key: 'DUMPSTER', name: 'Dumpster', color: 0x3a5a48, height: 26, blocksVision: false, container: 'Dumpster', outdoor: true },
  { id: 42, key: 'TRUCK', name: 'Pickup Truck', color: 0x4a6a5a, height: 34, blocksVision: false, container: 'Truck Bed', outdoor: true, vehicle: true },
  { id: 43, key: 'GUN_RACK', name: 'Gun Rack', color: 0x5a3e26, height: 40, blocksVision: false, container: 'Gun Rack', fixed: true },
  { id: 44, key: 'BUNK_BED', name: 'Bunk Bed', color: 0x6a7262, height: 30, blocksVision: false, container: null },
  { id: 45, key: 'CAR_RED', name: 'Wrecked Sedan (Red)', color: 0x8a2d24, height: 34, blocksVision: false, container: 'Car Trunk', outdoor: true, vehicle: true },
  { id: 46, key: 'CAR_WHITE', name: 'Wrecked Sedan (White)', color: 0xc4c8cc, height: 34, blocksVision: false, container: 'Car Trunk', outdoor: true, vehicle: true },
  { id: 47, key: 'CAR_POLICE', name: 'Police Cruiser', color: 0x1e2024, height: 36, blocksVision: false, container: 'Police Trunk', outdoor: true, vehicle: true },
  { id: 48, key: 'CAR_TAXI', name: 'Taxi Cab', color: 0xd4a024, height: 36, blocksVision: false, container: 'Taxi Trunk', outdoor: true, vehicle: true },
  { id: 49, key: 'VAN', name: 'Cargo Van', color: 0x485a6a, height: 38, blocksVision: false, container: 'Van Cargo', outdoor: true, vehicle: true },
  { id: 50, key: 'SINK', name: 'Kitchen Sink', color: 0x9c8b70, height: 22, blocksVision: false, container: 'Sink Cabinet', fixed: true },
  { id: 52, key: 'BURNT_CAR', name: 'Burnt-out Sedan', color: 0x2c2622, height: 32, blocksVision: false, container: null, outdoor: true, vehicle: true, burntOf: 'CAR' },
  { id: 54, key: 'BURNT_CAR_RED', name: 'Burnt-out Sedan', color: 0x2c2622, height: 32, blocksVision: false, container: null, outdoor: true, vehicle: true, burntOf: 'CAR_RED' },
  { id: 55, key: 'BURNT_CAR_WHITE', name: 'Burnt-out Sedan', color: 0x2c2622, height: 32, blocksVision: false, container: null, outdoor: true, vehicle: true, burntOf: 'CAR_WHITE' },
  { id: 56, key: 'BURNT_CAR_POLICE', name: 'Burnt-out Police Cruiser', color: 0x2c2622, height: 34, blocksVision: false, container: null, outdoor: true, vehicle: true, burntOf: 'CAR_POLICE' },
  { id: 57, key: 'BURNT_CAR_TAXI', name: 'Burnt-out Taxi', color: 0x2c2622, height: 34, blocksVision: false, container: null, outdoor: true, vehicle: true, burntOf: 'CAR_TAXI' },
  { id: 58, key: 'BURNT_VAN', name: 'Burnt-out Van', color: 0x2c2622, height: 36, blocksVision: false, container: null, outdoor: true, vehicle: true, burntOf: 'VAN' },
  { id: 59, key: 'BURNT_TRUCK', name: 'Burnt-out Pickup', color: 0x2c2622, height: 32, blocksVision: false, container: null, outdoor: true, vehicle: true, burntOf: 'TRUCK' },
  { id: 60, key: 'BURNT_TRACTOR', name: 'Burnt-out Tractor', color: 0x2c2622, height: 34, blocksVision: false, container: null, outdoor: true, vehicle: true, burntOf: 'TRACTOR' },
  { id: 53, key: 'BURNT_TREE', name: 'Burnt Tree', color: 0x2a221c, height: 70, blocksVision: false, container: null, outdoor: true },
  { id: 51, key: 'SINK_PLUMBED', name: 'Plumbed Kitchen Sink', color: 0x9c8b70, height: 22, blocksVision: false, container: 'Sink Cabinet', fixed: true },
  { id: 90, key: 'RELOADING_BENCH', name: 'Reloading Bench', color: 0x7a5a36, height: 22, blocksVision: false, container: null },
  { id: 26, key: 'LOCKER', name: 'Locker', color: 0x5c6e80, height: 48, blocksVision: false, container: 'Locker' },
  ...WORLD_FURNITURE,
];

export const VEHICLE_KEYS = ['CAR', 'CAR_RED', 'CAR_WHITE', 'CAR_POLICE', 'CAR_TAXI', 'VAN', 'TRUCK'] as const;
export type VehicleKey = (typeof VEHICLE_KEYS)[number];

export const FURNITURE: ReadonlyMap<number, FurnitureDef> = new Map(defs.map((d) => [d.id, d]));
const BY_KEY: ReadonlyMap<string, FurnitureDef> = new Map(defs.map((d) => [d.key, d]));

export function furnitureByKey(key: string): FurnitureDef {
  const d = BY_KEY.get(key);
  if (!d) throw new Error(`Unknown furniture key ${key}`);
  return d;
}

export function furnitureDef(id: number): FurnitureDef | undefined {
  return FURNITURE.get(id);
}

const BURNT: ReadonlyMap<string, FurnitureDef> = new Map(defs.filter((d) => d.burntOf).map((d) => [d.burntOf!, d]));

/** The charred wreck a vehicle (furniture key) leaves when it burns out; unknown models become a sedan wreck. */
export function burntVariant(vehicleKey: string): FurnitureDef {
  return BURNT.get(vehicleKey) ?? BURNT.get('CAR')!;
}
