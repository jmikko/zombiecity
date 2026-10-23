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
  { id: 24, key: 'CAR', name: 'Wrecked Car', color: 0x7a3b33, height: 24, blocksVision: false, container: 'Car Trunk', outdoor: true },
  { id: 25, key: 'BUSH', name: 'Bush', color: 0x3d6b33, height: 18, blocksVision: false, container: null, outdoor: true },
  { id: 27, key: 'PEW', name: 'Pew', color: 0x6e4b2a, height: 20, blocksVision: false, container: null },
  { id: 28, key: 'GUN_LOCKER', name: 'Gun Locker', color: 0x3d4652, height: 50, blocksVision: false, container: 'Gun Locker', fixed: true },
  { id: 29, key: 'PUMP', name: 'Fuel Pump', color: 0xb8402e, height: 40, blocksVision: false, container: null, outdoor: true },
  { id: 30, key: 'BELL', name: 'Church Bell', color: 0xb08d3c, height: 46, blocksVision: false, container: null, fixed: true },
  { id: 26, key: 'LOCKER', name: 'Locker', color: 0x5c6e80, height: 48, blocksVision: false, container: 'Locker' },
];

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
