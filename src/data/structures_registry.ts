import { WallMat } from './materials';

/**
 * Buildable carpentry structures: walls, doors, windows, fences, furniture, rain collectors.
 */

export type StructureId =
  | 'WOOD_WALL'
  | 'WOOD_DOOR'
  | 'WINDOW_FRAME'
  | 'LOW_FENCE'
  | 'RAIN_COLLECTOR'
  | 'WORKBENCH'
  | 'BED'
  | 'SHELF'
  | 'RELOADING_BENCH';

export interface MaterialCost {
  itemId: string;
  count: number;
}

export interface StructureDef {
  id: StructureId;
  name: string;
  target: 'EDGE' | 'TILE';
  skillLevel: number; // Carpentry requirement
  buildTime: number;  // base sim seconds
  hp: number;
  materials: MaterialCost[];
  requiresTool: string;
  edgeType?: 'WALL' | 'DOOR' | 'WINDOW';
  wallMaterial?: number;
  furnitureKey?: string;
  description: string;
}

export const STRUCTURES: Record<StructureId, StructureDef> = {
  WOOD_WALL: {
    id: 'WOOD_WALL',
    name: 'Wooden Wall',
    target: 'EDGE',
    skillLevel: 2,
    buildTime: 4.0,
    hp: 120,
    materials: [
      { itemId: 'WoodenPlank', count: 4 },
      { itemId: 'Nails', count: 6 },
    ],
    requiresTool: 'Hammer',
    edgeType: 'WALL',
    wallMaterial: WallMat.LOG,
    description: 'Solid wooden wall that blocks movement and vision.',
  },
  WOOD_DOOR: {
    id: 'WOOD_DOOR',
    name: 'Wooden Door',
    target: 'EDGE',
    skillLevel: 3,
    buildTime: 5.0,
    hp: 80,
    materials: [
      { itemId: 'WoodenPlank', count: 5 },
      { itemId: 'Nails', count: 8 },
      { itemId: 'Hinge', count: 2 },
    ],
    requiresTool: 'Hammer',
    edgeType: 'DOOR',
    wallMaterial: WallMat.LOG,
    description: 'Hinged wooden door that can be opened and closed.',
  },
  WINDOW_FRAME: {
    id: 'WINDOW_FRAME',
    name: 'Window Frame',
    target: 'EDGE',
    skillLevel: 3,
    buildTime: 3.5,
    hp: 60,
    materials: [
      { itemId: 'WoodenPlank', count: 3 },
      { itemId: 'Nails', count: 4 },
    ],
    requiresTool: 'Hammer',
    edgeType: 'WINDOW',
    wallMaterial: WallMat.LOG,
    description: 'Wooden window frame. See-through until barricaded.',
  },
  LOW_FENCE: {
    id: 'LOW_FENCE',
    name: 'Low Wooden Fence',
    target: 'EDGE',
    skillLevel: 1,
    buildTime: 2.5,
    hp: 50,
    materials: [
      { itemId: 'WoodenPlank', count: 2 },
      { itemId: 'Nails', count: 3 },
    ],
    requiresTool: 'Hammer',
    edgeType: 'WALL',
    wallMaterial: WallMat.FENCE,
    description: 'Waist-high fence. Blocks movement but does not block vision.',
  },
  RAIN_COLLECTOR: {
    id: 'RAIN_COLLECTOR',
    name: 'Rain Collector Barrel',
    target: 'TILE',
    skillLevel: 2,
    buildTime: 4.0,
    hp: 50,
    materials: [
      { itemId: 'WoodenPlank', count: 4 },
      { itemId: 'GarbageBag', count: 1 },
    ],
    requiresTool: 'Hammer',
    furnitureKey: 'RAIN_BARREL',
    description: 'Collects rain (up to 10 bottles) under open sky, or on a top floor fed by the roof gutters. Boil the water, or plumb a sink below it.',
  },
  WORKBENCH: {
    id: 'WORKBENCH',
    name: 'Carpentry Workbench',
    target: 'TILE',
    skillLevel: 1,
    buildTime: 3.5,
    hp: 40,
    materials: [
      { itemId: 'WoodenPlank', count: 4 },
      { itemId: 'Nails', count: 4 },
    ],
    requiresTool: 'Hammer',
    furnitureKey: 'WORKBENCH',
    description: 'Heavy wooden work table with a storage drawer.',
  },
  BED: {
    id: 'BED',
    name: 'Simple Bed',
    target: 'TILE',
    skillLevel: 3,
    buildTime: 5.0,
    hp: 40,
    materials: [
      { itemId: 'WoodenPlank', count: 6 },
      { itemId: 'Nails', count: 6 },
      { itemId: 'RippedSheet', count: 2 },
    ],
    requiresTool: 'Hammer',
    furnitureKey: 'BED',
    description: 'Wooden bed frame with sheet mattress. Sleep with E.',
  },
  SHELF: {
    id: 'SHELF',
    name: 'Storage Shelf',
    target: 'TILE',
    skillLevel: 2,
    buildTime: 3.0,
    hp: 40,
    materials: [
      { itemId: 'WoodenPlank', count: 3 },
      { itemId: 'Nails', count: 4 },
    ],
    requiresTool: 'Hammer',
    furnitureKey: 'SHELF',
    description: 'Upright wooden shelving unit for storing loot.',
  },
  RELOADING_BENCH: {
    id: 'RELOADING_BENCH',
    name: 'Reloading Bench',
    target: 'TILE',
    skillLevel: 2,
    buildTime: 4.0,
    hp: 40,
    materials: [
      { itemId: 'WoodenPlank', count: 4 },
      { itemId: 'Nails', count: 4 },
      { itemId: 'ScrapMetal', count: 2 },
    ],
    requiresTool: 'Hammer',
    furnitureKey: 'RELOADING_BENCH',
    description: 'Sturdy bench with a bolted-down press. Hand-load casings + gunpowder + scrap into 9mm rounds and shotgun shells (Mechanics 1 / 2).',
  },
};
