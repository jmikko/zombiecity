import { TileFlags, type Vec3 } from '../../core/types';
import { WorldGrid } from './chunk_manager';
import { carveStairRun } from './stairs';
import { FloorMat, WallMat } from '../../data/materials';
import { furnitureByKey } from '../../data/furniture_registry';
import {
  paintGround, paintInterior, paintRoof, wallRect, wallVertical, wallHorizontal,
  setOpening, placeFurniture, type Rect,
} from './world_builder';
import type { MapResult } from './map_types';

/**
 * Phase 1 hand-made fixture: one 32x32x4 chunk with a street, a yard and a
 * two-storey house occupying tiles x, y in [10, 18) with a roof at z = 2.
 *  - front door: DOOR_NORTH on (14, 18, 0) (the house's south wall)
 *  - staircase: 3-tile run ascending south from (11, 11, 0), landing (11, 14, 1)
 */
export const TEST_HOUSE: Rect = { x0: 10, y0: 10, x1: 18, y1: 18 };
export const TEST_HOUSE_ID = 1;
export const TEST_DOOR = { x: 14, y: 18, z: 0 };
export const TEST_STAIRS = { x: 11, y: 11, z: 0, dir: 'S' as const, length: 3 };

function furn(world: WorldGrid, x: number, y: number, z: number, key: string): void {
  placeFurniture(world, x, y, z, furnitureByKey(key).id);
}

export function buildTestMap(): MapResult {
  const world = new WorldGrid(1, 1);
  const all: Rect = { x0: 0, y0: 0, x1: 32, y1: 32 };
  paintGround(world, all, FloorMat.GRASS);
  // Street (asphalt with a centre line) and sidewalks along the south.
  paintGround(world, { x0: 0, y0: 22, x1: 32, y1: 23 }, FloorMat.SIDEWALK);
  paintGround(world, { x0: 0, y0: 23, x1: 32, y1: 28 }, FloorMat.ASPHALT);
  for (let x = 1; x < 32; x += 3) world.set('floorId', x, 25, 0, FloorMat.ROAD_LINE);
  paintGround(world, { x0: 0, y0: 28, x1: 32, y1: 29 }, FloorMat.SIDEWALK);
  // Front path.
  paintGround(world, { x0: 14, y0: 18, x1: 15, y1: 22 }, FloorMat.SIDEWALK);

  const h = TEST_HOUSE;
  const id = TEST_HOUSE_ID;
  // ---- Ground floor (z = 0) ----
  paintInterior(world, h, 0, FloorMat.WOOD, id);
  paintInterior(world, { x0: 14, y0: 10, x1: 18, y1: 14 }, 0, FloorMat.TILE, id);
  wallRect(world, h, 0, WallMat.SIDING);
  wallHorizontal(world, 14, 10, 18, 0, WallMat.PLASTER);
  wallVertical(world, 14, 10, 14, 0, WallMat.PLASTER);
  setOpening(world, { x: 14, y: 18, z: 0, edge: 'N' }, 'DOOR', WallMat.SIDING);
  setOpening(world, { x: 13, y: 14, z: 0, edge: 'N' }, 'DOOR', WallMat.PLASTER);
  setOpening(world, { x: 14, y: 11, z: 0, edge: 'W' }, 'DOOR', WallMat.PLASTER);
  for (const [x, y, e] of [[12, 10, 'N'], [16, 10, 'N'], [10, 16, 'W'], [18, 12, 'W'], [18, 16, 'W'], [11, 18, 'N'], [16, 18, 'N']] as const) {
    setOpening(world, { x, y, z: 0, edge: e }, 'WINDOW', WallMat.SIDING);
  }
  furn(world, 16, 13, 0, 'COUNTER');
  furn(world, 17, 13, 0, 'STOVE');
  furn(world, 17, 10, 0, 'FRIDGE');
  furn(world, 15, 10, 0, 'COUNTER');
  furn(world, 10, 17, 0, 'TV_STAND');
  furn(world, 12, 17, 0, 'SOFA');
  furn(world, 17, 14, 0, 'BOOKSHELF');
  furn(world, 17, 17, 0, 'DRESSER');

  // ---- Second floor (z = 1) ----
  paintInterior(world, h, 1, FloorMat.CARPET, id);
  wallRect(world, h, 1, WallMat.SIDING);
  wallHorizontal(world, 15, 10, 18, 1, WallMat.PLASTER);
  wallVertical(world, 14, 10, 15, 1, WallMat.PLASTER);
  setOpening(world, { x: 12, y: 15, z: 1, edge: 'N' }, 'DOOR', WallMat.PLASTER);
  setOpening(world, { x: 14, y: 14, z: 1, edge: 'W' }, 'DOOR', WallMat.PLASTER);
  for (const [x, y, e] of [[16, 10, 'N'], [10, 16, 'W'], [18, 12, 'W'], [12, 18, 'N'], [16, 18, 'N']] as const) {
    setOpening(world, { x, y, z: 1, edge: e }, 'WINDOW', WallMat.SIDING);
  }
  furn(world, 16, 10, 1, 'BED');
  furn(world, 17, 10, 1, 'WARDROBE');
  furn(world, 15, 10, 1, 'DRESSER');
  furn(world, 10, 17, 1, 'BED');
  furn(world, 13, 17, 1, 'MED_CABINET');
  furn(world, 17, 15, 1, 'WARDROBE');
  furn(world, 15, 15, 1, 'DESK');

  // ---- Stairs and roof ----
  carveStairRun(world, TEST_STAIRS);
  for (const t of [11, 12, 13]) world.addFlags(11, t, 0, TileFlags.INTERIOR_TILE);
  paintRoof(world, h, 2, FloorMat.ROOF, id);

  // Yard trees and a wreck on the street.
  furn(world, 4, 8, 0, 'TREE');
  furn(world, 24, 14, 0, 'TREE');
  furn(world, 6, 19, 0, 'BUSH');
  furn(world, 20, 25, 0, 'CAR');

  const playerSpawn: Vec3 = { x: 14.5, y: 20.5, z: 0 };
  return {
    world,
    playerSpawn,
    containers: [
      { x: 16, y: 13, z: 0, loot: [{ itemId: 'CannedBeans', count: 2 }, { itemId: 'WaterBottle', count: 1 }] },
      { x: 17, y: 10, z: 0, loot: [{ itemId: 'Apple', count: 2 }, { itemId: 'Soda', count: 1 }] },
      { x: 17, y: 17, z: 0, loot: [{ itemId: 'Hammer', count: 1 }, { itemId: 'Nails', count: 8 }, { itemId: 'WoodenPlank', count: 4 }] },
      { x: 13, y: 17, z: 1, loot: [{ itemId: 'Bandage', count: 3 }, { itemId: 'Disinfectant', count: 1 }, { itemId: 'SutureNeedle', count: 1 }, { itemId: 'Splint', count: 1 }] },
      { x: 15, y: 15, z: 1, loot: [{ itemId: 'Pistol9mm', count: 1 }, { itemId: 'Ammo9mm', count: 30 }] },
      { x: 20, y: 25, z: 0, loot: [{ itemId: 'BaseballBat', count: 1 }] },
    ],
    zombieSpawns: [
      // Phase 2 occlusion dummies: inside rooms, upstairs, behind walls, outside.
      { x: 16.5, y: 11.5, z: 0, type: 'SHAMBLER', dormant: true },
      { x: 12.5, y: 16.0, z: 0, type: 'SHAMBLER', dormant: true },
      { x: 16.5, y: 16.5, z: 1, type: 'SHAMBLER', dormant: true },
      { x: 8.5, y: 13.5, z: 0, type: 'SHAMBLER', dormant: true },
      { x: 22.5, y: 6.5, z: 0, type: 'SHAMBLER', dormant: true },
    ],
    npcSpawns: [],
    buildings: [{ id, kind: 'TEST_HOUSE', rect: h, floors: 2 }],
  };
}
