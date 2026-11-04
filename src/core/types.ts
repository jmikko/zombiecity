/**
 * Shared geometric primitives and data contracts used by every layer.
 * Pure types/enums only: no runtime dependencies, no DOM, no rendering.
 */

export interface Vec2 { x: number; y: number; }
export interface Vec3 { x: number; y: number; z: number; }

export interface AABB { minX: number; minY: number; maxX: number; maxY: number; }

/**
 * Per-tile bitmask. Edges are owned by the tile SOUTH of / EAST of them:
 * a tile only stores its own NORTH and WEST edge. The south edge of (x, y)
 * is the north edge of (x, y + 1); the east edge is the west edge of (x + 1, y).
 * An edge carries at most one structure: WALL_*, WINDOW_* or DOOR_*.
 */
export enum TileFlags {
  NONE            = 0,
  SOLID_FLOOR     = 1 << 0,
  WALL_NORTH      = 1 << 1,
  WALL_WEST       = 1 << 2,
  WINDOW_NORTH    = 1 << 3,
  WINDOW_WEST     = 1 << 4,
  DOOR_NORTH      = 1 << 5,
  DOOR_WEST       = 1 << 6,
  STAIRS_UP       = 1 << 7,   // tile is part of a stair run at this level
  STAIRS_DOWN     = 1 << 8,   // stairwell opening above a stair run (no floor)
  BLOCKS_VISION   = 1 << 9,   // tile content (e.g. tall shelf) occludes rays
  BLOCKS_MOVEMENT = 1 << 10,  // tile content (furniture, tree, car) blocks actors
  INTERIOR_TILE   = 1 << 11,  // inside a building footprint
  OPEN_NORTH      = 1 << 12,  // north door/window is open
  OPEN_WEST       = 1 << 13,
  BROKEN_NORTH    = 1 << 14,  // north door/window destroyed (permanently passable)
  BROKEN_WEST     = 1 << 15,
  ROOF            = 1 << 16,  // roof surface (render-only, unreachable)
  LOCKED_NORTH    = 1 << 17,  // north door is locked (cannot be opened by hand)
  LOCKED_WEST     = 1 << 18,
}

/** Visibility knowledge of a tile, from the player's point of view. */
export enum SeenState { UNSEEN = 0, FOG = 1, VISIBLE = 2 }

/** Read-only snapshot of one tile, assembled from the chunk's typed arrays. */
export interface TileCell {
  floorId: number;
  northId: number;
  westId: number;
  furnitureId: number;
  flags: number;            // Bitmask of TileFlags
  barricadeNorth: number;   // 0 = unbarricaded, >0 = plank HP on the north edge
  barricadeWest: number;
  edgeHpNorth: number;      // structural HP of the north door/window
  edgeHpWest: number;
  buildingId: number;       // 0 = outdoors
  seenState: SeenState;
}

export enum BodyRegionId {
  Head = 'HEAD',
  Neck = 'NECK',
  TorsoUpper = 'TORSO_UPPER',
  TorsoLower = 'TORSO_LOWER',
  ArmLeft = 'ARM_L',
  HandLeft = 'HAND_L',
  ArmRight = 'ARM_R',
  HandRight = 'HAND_R',
  LegLeft = 'LEG_L',
  FootLeft = 'FOOT_L',
  LegRight = 'LEG_R',
  FootRight = 'FOOT_R',
}

export type WoundType = 'SCRATCH' | 'LACERATION' | 'DEEP_WOUND' | 'BITE' | 'FRACTURE';

export interface Wound {
  type: WoundType;
  bleedRate: number;      // health loss per sim second while untreated
  pain: number;           // 0-100
  isBandaged: boolean;
  bandageDirty: boolean;
  isDisinfected: boolean;
  isStitched: boolean;
  isSplinted: boolean;
  causesZombieInfection: boolean;
  age: number;            // game seconds since infliction
  bandageAge: number;     // game seconds since the current bandage was applied
  healRemaining: number;  // game seconds of healing left (scaled by treatment)
  dirt?: number;          // 0..100 ordinary (non-zombie) infection exposure; infected at 100
  infected?: boolean;     // dirty wound gone septic: fever, pain, slow healing until antibiotics
  logged?: boolean;       // already in the run log (death recap)
}

export type Stance = 'STAND' | 'WALK' | 'SNEAK' | 'SPRINT' | 'AIM_STANCE' | 'PRONE';

export type Edge = 'N' | 'W';

/** Canonical reference to a tile edge (always the owner tile's N or W edge). */
export interface EdgeRef { x: number; y: number; z: number; edge: Edge; }
