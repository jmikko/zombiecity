import { WorldGrid } from './chunk_manager';
import { FloorMat, WallMat } from '../../data/materials';
import { furnitureByKey } from '../../data/furniture_registry';
import { ITEMS } from '../../data/items_registry';
import type { ItemStack } from '../entities/inventory';
import {
  paintGround, paintInterior, wallRect, setOpening, placeFurniture, type Rect,
} from './world_builder';
import type { MapResult } from './map_types';

/**
 * Tutorial & Sound Training Range: a flat, open grass field with directional
 * distance markers, a central training dais, a small acoustic test shelter,
 * and a supply chest for weapons/first aid.
 */
export const TUTORIAL_SHELTER: Rect = { x0: 23, y0: 13, x1: 27, y1: 17 };
export const TUTORIAL_SHELTER_ID = 1;

/**
 * Generates all firearms, melee weapons, throwables, abundant ammunition,
 * and essential supplies for the tutorial supply chest.
 */
export function createTutorialArsenal(): ItemStack[] {
  const loot: ItemStack[] = [];
  const added = new Set<string>();

  const ammoAmounts: Record<string, number> = {
    Ammo9mm: 500,
    ShotgunShells: 250,
    RifleAmmo: 250,
    MagnumAmmo: 250,
    Ammo22: 500,
    LeadBalls: 250,
    GasCanister: 100,
    Arrow: 250,
    SteelBearing: 500,
    Nails: 500,
    FlareAmmo: 100,
    SpearDart: 100,
    PepperCanister: 100,
    CrossbowBolt: 250,
    SteelRivets: 250,
    Gasoline: 100,
  };

  // 1. All firearms and ranged weapons
  for (const [id, def] of ITEMS) {
    if (def.category === 'FIREARM' && !added.has(id)) {
      loot.push({ itemId: id, count: 1 });
      added.add(id);
    }
  }

  // 2. Abundant ammunition for all weapons
  for (const [id, def] of ITEMS) {
    if (def.category === 'AMMO' || id in ammoAmounts) {
      if (!added.has(id)) {
        loot.push({ itemId: id, count: ammoAmounts[id] ?? 250 });
        added.add(id);
      }
    }
  }
  for (const [, def] of ITEMS) {
    const ammoId = def.weapon?.ammoItem;
    if (ammoId && !added.has(ammoId)) {
      loot.push({ itemId: ammoId, count: ammoAmounts[ammoId] ?? 250 });
      added.add(ammoId);
    }
  }

  // 3. All melee weapons and combat tools
  for (const [id, def] of ITEMS) {
    if ((def.category === 'WEAPON' || def.weapon !== undefined) && !added.has(id)) {
      loot.push({ itemId: id, count: 1 });
      added.add(id);
    }
  }

  // 4. All throwables and ordnance
  for (const [id, def] of ITEMS) {
    if (def.category === 'THROWABLE' && !added.has(id)) {
      loot.push({ itemId: id, count: 20 });
      added.add(id);
    }
  }

  // 5. Medical and survival essentials
  const utilities: [string, number][] = [
    ['Bandage', 10],
    ['Disinfectant', 4],
    ['SutureNeedle', 4],
    ['Splint', 4],
    ['Painkillers', 20],
    ['Flashlight', 1],
    ['Battery', 10],
    ['WoodenPlank', 20],
    ['CarKey', 5],
  ];
  for (const [id, count] of utilities) {
    if (!added.has(id)) {
      loot.push({ itemId: id, count });
      added.add(id);
    }
  }

  return loot;
}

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

  // Parking lot with all vehicles parked and ready for test driving
  paintGround(world, { x0: 4, y0: 21, x1: 28, y1: 28 }, FloorMat.ASPHALT);

  // Supply crate / chest with equipment for combat practice and tutorial survival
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
      name: 'Supply Chest',
      loot: createTutorialArsenal(),
    }],
    vehicleSpawns: [
      { type: 'SEDAN', x: 6.5, y: 24.5, angle: -Math.PI / 2, key: true, fuelFraction: 1.0 },
      { type: 'POLICE_CRUISER', x: 10.5, y: 24.5, angle: -Math.PI / 2, key: true, fuelFraction: 1.0 },
      { type: 'PICKUP', x: 14.5, y: 24.5, angle: -Math.PI / 2, key: true, fuelFraction: 1.0 },
      { type: 'VAN', x: 19.5, y: 24.5, angle: -Math.PI / 2, key: true, fuelFraction: 1.0 },
      { type: 'ARMY_TRUCK', x: 24.5, y: 24.5, angle: -Math.PI / 2, key: true, fuelFraction: 1.0 },
    ],
    zombieSpawns: [],
    npcSpawns: [],
  };
}
