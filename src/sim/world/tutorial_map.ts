import { WorldGrid } from './chunk_manager';
import { FloorMat, WallMat } from '../../data/materials';
import { furnitureByKey } from '../../data/furniture_registry';
import { ITEMS } from '../../data/items_registry';
import type { ItemStack } from '../entities/inventory';
import { TileFlags } from '../../core/types';
import { carveStairRun } from './stairs';
import {
  paintGround, paintInterior, paintRoof, wallRect, setOpening, placeFurniture, type Rect,
} from './world_builder';
import type { MapResult } from './map_types';

/**
 * Tutorial & Training Range: a flat, open grass field with directional
 * distance markers, a central training dais, a two-storey acoustic test shelter,
 * a farming plot, base infrastructure, and a supply chest for weapons/first aid.
 */
export const TUTORIAL_SHELTER: Rect = { x0: 22, y0: 12, x1: 29, y1: 19 };
export const TUTORIAL_SHELTER_ID = 1;
/** Upstairs rain barrel directly above the ground-floor counter (the plumbing lesson's water supply). */
export const TUTORIAL_RAIN_BARREL = { x: 24, y: 12, z: 1 };

/**
 * Generates all firearms, melee weapons, throwables, abundant ammunition,
 * and essential supplies for the tutorial supply chest.
 */
export function createTutorialArsenal(): ItemStack[] {
  const loot: ItemStack[] = [];
  const added = new Set<string>();

  // 1. Prime tutorial essentials right at the top of the chest:
  // Carpentry (Hammer, Nails, Planks), Medical, Core weapons, and Tools
  const priorityEssentials: [string, number][] = [
    ['Hammer', 1],
    ['Nails', 500],
    ['WoodenPlank', 30],
    ['Bandage', 10],
    ['Disinfectant', 4],
    ['Splint', 4],
    ['Painkillers', 20],
    ['BaseballBat', 1],
    ['HuntingKnife', 1],
    ['Pistol9mm', 1],
    ['Ammo9mm', 500],
    ['ShotgunPump', 1],
    ['ShotgunShells', 250],
    ['AlarmClock', 10],
    ['Firecrackers', 10],
    ['Molotov', 10],
    ['Flashlight', 1],
    ['Battery', 10],
  ];
  for (const [id, count] of priorityEssentials) {
    loot.push({ itemId: id, count });
    added.add(id);
  }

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

  // 5. Medical, tools, base building, farming and survival essentials
  const utilities: [string, number][] = [
    ['Bandage', 10],
    ['Disinfectant', 4],
    ['SutureNeedle', 4],
    ['Splint', 4],
    ['Painkillers', 20],
    ['Flashlight', 1],
    ['Battery', 10],
    ['Hammer', 1],
    ['WoodenPlank', 30],
    ['PipeWrench', 1],
    ['CopperWire', 10],
    ['SolarPanel', 2],
    ['Trowel', 1],
    ['Shovel', 1],
    ['SeedsPotato', 10],
    ['SeedsCarrot', 10],
    ['SeedsCabbage', 10],
    ['WaterBottle', 5],
    ['CannedBeans', 5],
    ['Apple', 5],
    ['Lighter', 2],
    ['SiphonHose', 1],
    ['JumperCables', 1],
    ['ScrapMetal', 10],
    ['DuctTape', 5],
    ['OilFilter', 2],
    ['EmergencyRadio', 1],
    ['TrapBear', 2],
    ['Backpack', 1],
    ['LeatherJacket', 1],
    ['RiotHelmet', 1],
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
  paintGround(world, { x0: 16, y0: 19, x1: 17, y1: 21 }, FloorMat.GRAVEL); // South (Behind)
  paintGround(world, { x0: 6, y0: 16, x1: 14, y1: 17 }, FloorMat.GRAVEL);  // West (Left)
  paintGround(world, { x0: 19, y0: 15, x1: 22, y1: 17 }, FloorMat.GRAVEL); // East (Right, directly to front door)

  // Farming demonstration patch North of the shelter
  paintGround(world, { x0: 23, y0: 8, x1: 28, y1: 11 }, FloorMat.DIRT);

  // Shelter building (Ground floor z = 0)
  const s = TUTORIAL_SHELTER;
  const id = TUTORIAL_SHELTER_ID;
  paintInterior(world, s, 0, FloorMat.WOOD, id);
  wallRect(world, s, 0, WallMat.LOG);
  setOpening(world, { x: 22, y: 15, z: 0, edge: 'W' }, 'DOOR', WallMat.LOG);
  setOpening(world, { x: 22, y: 13, z: 0, edge: 'W' }, 'WINDOW', WallMat.LOG);
  setOpening(world, { x: 22, y: 17, z: 0, edge: 'W' }, 'WINDOW', WallMat.LOG);
  setOpening(world, { x: 25, y: 12, z: 0, edge: 'N' }, 'WINDOW', WallMat.LOG);
  setOpening(world, { x: 25, y: 19, z: 0, edge: 'N' }, 'WINDOW', WallMat.LOG);

  // Ground floor furnishing: kitchen sink against the north wall (under the barrel), bookshelf against the south wall
  placeFurniture(world, 24, 12, 0, furnitureByKey('SINK').id);
  placeFurniture(world, 23, 18, 0, furnitureByKey('BOOKSHELF').id);

  // Stairs ascending south to z = 1 along the east wall
  carveStairRun(world, { x: 28, y: 14, z: 0, dir: 'S', length: 3 });
  for (const t of [13, 14, 15, 16, 17, 18]) {
    world.addFlags(28, t, 0, TileFlags.INTERIOR_TILE);
    world.addFlags(28, t, 1, TileFlags.INTERIOR_TILE);
  }

  // Shelter building (Second floor z = 1)
  paintInterior(world, s, 1, FloorMat.CARPET, id);
  wallRect(world, s, 1, WallMat.LOG);
  setOpening(world, { x: 22, y: 15, z: 1, edge: 'W' }, 'WINDOW', WallMat.LOG);
  setOpening(world, { x: 25, y: 12, z: 1, edge: 'N' }, 'WINDOW', WallMat.LOG);
  setOpening(world, { x: 25, y: 19, z: 1, edge: 'N' }, 'WINDOW', WallMat.LOG);
  placeFurniture(world, 23, 14, 1, furnitureByKey('BED').id);
  const barrel = TUTORIAL_RAIN_BARREL;
  placeFurniture(world, barrel.x, barrel.y, barrel.z, furnitureByKey('RAIN_BARREL').id);

  // Roof slab at z = 2
  paintRoof(world, s, 2, FloorMat.ROOF, id);

  // Outside base infrastructure: Generator and Workbench
  placeFurniture(world, 20, 13, 0, furnitureByKey('GENERATOR').id);
  placeFurniture(world, 20, 17, 0, furnitureByKey('WORKBENCH').id);

  // Parking lot with all vehicles parked and ready for test driving
  paintGround(world, { x0: 4, y0: 21, x1: 28, y1: 28 }, FloorMat.ASPHALT);

  // Supply crate / chest with all equipment on the dais
  placeFurniture(world, 15, 15, 0, furnitureByKey('CRATE').id);

  return {
    world,
    buildings: [{
      id,
      rect: s,
      floors: 2,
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
    npcSpawns: [
      { x: 17, y: 15, z: 0, archetype: 'FRIENDLY_TRADER' },
    ],
  };
}
