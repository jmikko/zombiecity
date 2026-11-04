/**
 * Surface material ids stored in chunk `floorId` / `northId` / `westId`.
 * Colors are plain data consumed by the view; the sim only uses the ids.
 */
export const FloorMat = {
  NONE: 0,
  GRASS: 1,
  ASPHALT: 2,
  SIDEWALK: 3,
  WOOD: 4,
  TILE: 5,
  CARPET: 6,
  LINOLEUM: 7,
  CONCRETE: 8,
  ROOF: 9,
  STAIRS: 10,
  DIRT: 11,
  ROAD_LINE: 12,
  WATER: 13,
  SAND: 14,
  FOREST: 15,
  FIELD: 16,
  GRAVEL: 17,
  BRIDGE: 18,
  HELIPAD: 19,
  PLOWED: 20,
  ASH: 21,        // burnt-out building floor
  SCORCHED: 22,   // burnt grass / forest floor
} as const;

/** Floors that cannot be walked on (painted with BLOCKS_MOVEMENT). */
export const IMPASSABLE_FLOORS: ReadonlySet<number> = new Set([FloorMat.WATER]);

export interface FloorStyle { name: string; color: number; accent: number; }

export const FLOOR_STYLES: Record<number, FloorStyle> = {
  [FloorMat.GRASS]: { name: 'grass', color: 0x4f6b35, accent: 0x5d7a3e },
  [FloorMat.ASPHALT]: { name: 'asphalt', color: 0x3b3d42, accent: 0x45474d },
  [FloorMat.SIDEWALK]: { name: 'sidewalk', color: 0x8a8a84, accent: 0x7a7a74 },
  [FloorMat.WOOD]: { name: 'wood', color: 0x7a5a3a, accent: 0x6a4c30 },
  [FloorMat.TILE]: { name: 'tile', color: 0xb8b8ae, accent: 0x9c9c92 },
  [FloorMat.CARPET]: { name: 'carpet', color: 0x6b3f46, accent: 0x5e363d },
  [FloorMat.LINOLEUM]: { name: 'linoleum', color: 0xa9b3a1, accent: 0x97a18f },
  [FloorMat.CONCRETE]: { name: 'concrete', color: 0x76767a, accent: 0x6a6a6e },
  [FloorMat.ROOF]: { name: 'roof', color: 0x5a3a33, accent: 0x4c302a },
  [FloorMat.STAIRS]: { name: 'stairs', color: 0x8b6a45, accent: 0x5c442b },
  [FloorMat.DIRT]: { name: 'dirt', color: 0x6b5638, accent: 0x5e4b30 },
  [FloorMat.ROAD_LINE]: { name: 'road line', color: 0x3b3d42, accent: 0xc9b24a },
  [FloorMat.WATER]: { name: 'water', color: 0x2c4a5e, accent: 0x36586e },
  [FloorMat.SAND]: { name: 'sand', color: 0xb8a77a, accent: 0xa8976a },
  [FloorMat.FOREST]: { name: 'forest floor', color: 0x3c4a2a, accent: 0x4a3e26 },
  [FloorMat.FIELD]: { name: 'crops', color: 0x8a8a3a, accent: 0x6e7a30 },
  [FloorMat.GRAVEL]: { name: 'gravel', color: 0x7e776c, accent: 0x6c665c },
  [FloorMat.BRIDGE]: { name: 'bridge deck', color: 0x6a6a6e, accent: 0x5a5a5e },
  [FloorMat.HELIPAD]: { name: 'helipad', color: 0x55585c, accent: 0xd8d0b0 },
  [FloorMat.PLOWED]: { name: 'plowed field', color: 0x5e4a32, accent: 0x4e3c28 },
  [FloorMat.ASH]: { name: 'ash', color: 0x2e2a27, accent: 0x4a4440 },
  [FloorMat.SCORCHED]: { name: 'scorched ground', color: 0x2f2a20, accent: 0x1c1a16 },
};

export const WallMat = {
  NONE: 0,
  SIDING: 1,
  BRICK: 2,
  PLASTER: 3,
  CONCRETE: 4,
  RAILING: 5,
  FENCE: 6,
  CHAINLINK: 7,
  LOG: 8,
  METAL: 9,
  BARS: 10,       // prison cell fronts: full-height steel bars (block movement, not sight; never vaulted)
} as const;

/** `low` walls are waist-high: they block movement but not sight (railings, fences). */
export interface WallStyle { name: string; color: number; trim: number; low?: boolean; }

export const WALL_STYLES: Record<number, WallStyle> = {
  [WallMat.SIDING]: { name: 'siding', color: 0xc9c2a8, trim: 0xe8e2cc },
  [WallMat.BRICK]: { name: 'brick', color: 0x8e4a3a, trim: 0xb06450 },
  [WallMat.PLASTER]: { name: 'plaster', color: 0xd8d2c4, trim: 0xf0ece2 },
  [WallMat.CONCRETE]: { name: 'concrete', color: 0x9a9a96, trim: 0xb8b8b2 },
  [WallMat.RAILING]: { name: 'railing', color: 0x6b4a2e, trim: 0x8b6a45, low: true },
  [WallMat.FENCE]: { name: 'wooden fence', color: 0x8a7050, trim: 0xa88a64, low: true },
  [WallMat.CHAINLINK]: { name: 'chain-link fence', color: 0x8c9296, trim: 0xa8aeb2, low: true },
  [WallMat.LOG]: { name: 'log wall', color: 0x6e4e30, trim: 0x8a6440 },
  [WallMat.METAL]: { name: 'corrugated metal', color: 0x7c8488, trim: 0x98a0a4 },
  [WallMat.BARS]: { name: 'steel bars', color: 0x4c5258, trim: 0x6c7278, low: true },
};

export function isLowWall(material: number): boolean {
  return !!WALL_STYLES[material]?.low;
}

/** Low walls you can jump over or drive through (cell bars are see-through but solid). */
export function isVaultableWall(material: number): boolean {
  return isLowWall(material) && material !== WallMat.BARS;
}
