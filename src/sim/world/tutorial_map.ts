import { WorldGrid } from './chunk_manager';
import { FloorMat, WallMat } from '../../data/materials';
import { furnitureByKey } from '../../data/furniture_registry';
import {
  paintGround, paintInterior, wallRect, setOpening, placeFurniture, type Rect,
} from './world_builder';
import type { MapResult } from './map_types';

/**
 * Tutorial & Sound Training Range: a flat, open grass field with directional
 * distance markers, a central training dais, a small acoustic test shelter,
 * and a supply crate for weapons/first aid.
 */
export const TUTORIAL_SHELTER: Rect = { x0: 23, y0: 13, x1: 27, y1: 17 };
export const TUTORIAL_SHELTER_ID = 1;

export function buildTutorialMap(): MapResult {
  const world = new WorldGrid(1, 1);
  const all: Rect = { x0: 0, y0: 0, x1: 32, y1: 32 };
  paintGround(world, all, FloorMat.GRASS);

  // Central training dais
  paintGround(world, { x0: 14, y0: 14, x1: 19, y1: 19 }, FloorMat.SIDEWALK);

  // Directional guide paths extending North, South, East, West
  paintGround(world, { x0: 16, y0: 6, x1: 17, y1: 14 }, FloorMat.GRAVEL);  // North (Ahead)
  paintGround(world, { x0: 16, y0: 19, x1: 17, y1: 27 }, FloorMat.GRAVEL); // South (Behind)
  paintGround(world, { x0: 6, y0: 16, x1: 14, y1: 17 }, FloorMat.GRAVEL);  // West (Left)
  paintGround(world, { x0: 19, y0: 16, x1: 27, y1: 17 }, FloorMat.GRAVEL); // East (Right)

  // Acoustic test shelter: allows testing wall & closed-door lowpass sound occlusion
  const s = TUTORIAL_SHELTER;
  const id = TUTORIAL_SHELTER_ID;
  paintInterior(world, s, 0, FloorMat.WOOD, id);
  wallRect(world, s, 0, WallMat.LOG);
  setOpening(world, { x: 24, y: 13, z: 0, edge: 'N' }, 'DOOR', WallMat.LOG);
  setOpening(world, { x: 23, y: 15, z: 0, edge: 'W' }, 'WINDOW', WallMat.LOG);

  // Supply crate with equipment for optional combat practice
  placeFurniture(world, 15, 15, 0, furnitureByKey('CRATE').id);

  return {
    world,
    buildings: [{
      id,
      rect: s,
      floors: 1,
      kind: 'RESIDENTIAL_SMALL',
    }],
    playerSpawn: { x: 16, y: 16, z: 0 },
    containers: [{
      x: 15,
      y: 15,
      z: 0,
      loot: [
        { itemId: 'BaseballBat', count: 1 },
        { itemId: 'HuntingKnife', count: 1 },
        { itemId: 'Pistol9mm', count: 1 },
        { itemId: 'Ammo9mm', count: 60 },
        { itemId: 'Bandage', count: 4 },
        { itemId: 'Flashlight', count: 1 },
        { itemId: 'Battery', count: 2 },
      ],
    }],
    zombieSpawns: [],
    npcSpawns: [],
  };
}
