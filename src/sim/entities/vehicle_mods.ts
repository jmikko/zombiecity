import type { SimContext } from '../context';
import { message, emitSound } from '../context';
import type { PlayerState } from '../game_state';
import type { VehicleState } from './vehicle';
import { countOf, removeItem, addItem } from './inventory';
import { grantXp } from './skills_tracker';

function dist(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return Math.hypot(dx, dy);
}

/** Install front reinforced cowcatcher to reduce collision damage to 35-50%. */
export function installFrontArmor(ctx: SimContext, p: PlayerState, v: VehicleState): boolean {
  if (v.armorFront) {
    message(ctx, 'Front cowcatcher armor is already installed.', 'info');
    return false;
  }
  if (countOf(p.inventory.items, 'Wrench') < 1) {
    message(ctx, 'You need a Wrench to install vehicle armor.', 'warn');
    return false;
  }
  if (countOf(p.inventory.items, 'ScrapMetal') < 4) {
    message(ctx, 'Installing front cowcatcher requires 4 Scrap Metal.', 'warn');
    return false;
  }

  removeItem(p.inventory.items, 'ScrapMetal', 4);
  v.armorFront = true;
  grantXp(p.skills, 'Mechanics', 35);
  emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'BASH', p.actor.id, 12);
  message(ctx, 'Heavy steel cowcatcher bolted to the front bumper!', 'good');
  return true;
}

/** Install welded window bars and mesh to reduce zombie swarm pounding damage to 35%. */
export function installWindowArmor(ctx: SimContext, p: PlayerState, v: VehicleState): boolean {
  if (v.armorWindows) {
    message(ctx, 'Window armor bars are already installed.', 'info');
    return false;
  }
  if (countOf(p.inventory.items, 'Wrench') < 1) {
    message(ctx, 'You need a Wrench to install window bars.', 'warn');
    return false;
  }
  if (countOf(p.inventory.items, 'ScrapMetal') < 2 || countOf(p.inventory.items, 'WoodenPlank') < 2) {
    message(ctx, 'Installing window bars requires 2 Scrap Metal and 2 Wooden Planks.', 'warn');
    return false;
  }

  removeItem(p.inventory.items, 'ScrapMetal', 2);
  removeItem(p.inventory.items, 'WoodenPlank', 2);
  v.armorWindows = true;
  grantXp(p.skills, 'Mechanics', 30);
  emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'BASH', p.actor.id, 12);
  message(ctx, 'Reinforced protective steel bars welded over all windows!', 'good');
  return true;
}

/** Siphon gasoline from a vehicle tank into an empty bottle or container. */
export function siphonFuel(ctx: SimContext, p: PlayerState, v: VehicleState): boolean {
  if (countOf(p.inventory.items, 'SiphonHose') < 1) {
    message(ctx, 'You need a Fuel Siphon Hose to drain the tank.', 'warn');
    return false;
  }
  if (v.fuel < 2.0) {
    message(ctx, 'The fuel tank is practically bone dry.', 'warn');
    return false;
  }
  if (countOf(p.inventory.items, 'EmptyBottle') < 1) {
    message(ctx, 'You need an Empty Bottle to collect siphoned gasoline.', 'warn');
    return false;
  }

  removeItem(p.inventory.items, 'EmptyBottle', 1);
  const drained = Math.min(10, v.fuel);
  v.fuel = Math.max(0, v.fuel - drained);
  addItem(p.inventory.items, 'Gasoline', 1);
  grantXp(p.skills, 'Mechanics', 10);
  message(ctx, `Siphoned fuel from tank into can (${Math.round(v.fuel)}L remaining).`, 'good');
  return true;
}

/** Boost a depleted car battery to 50% using jumper cables connected to a donor vehicle or generator. */
export function jumpStartVehicle(ctx: SimContext, p: PlayerState, targetVehicle: VehicleState): boolean {
  if (countOf(p.inventory.items, 'JumperCables') < 1) {
    message(ctx, 'You need Jumper Cables to jump-start the battery.', 'warn');
    return false;
  }
  if (targetVehicle.parts.battery.condition >= 50) {
    message(ctx, 'Battery already has plenty of charge.', 'info');
    return false;
  }

  // Find a nearby running vehicle or active generator within 4.5 tiles
  const donorVeh = ctx.state.vehicles.find(
    (other) =>
      other.id !== targetVehicle.id &&
      other.z === targetVehicle.z &&
      dist(other.x, other.y, targetVehicle.x, targetVehicle.y) <= 4.5 &&
      other.engineOn &&
      other.parts.battery.condition >= 20,
  );

  const donorGen = ctx.state.env.generators.find(
    (g) =>
      g.z === targetVehicle.z &&
      dist(g.x, g.y, targetVehicle.x, targetVehicle.y) <= 4.5 &&
      g.on &&
      g.fuel > 0,
  );

  if (!donorVeh && !donorGen) {
    message(ctx, 'No running vehicle or active generator within 4.5 tiles to jump from.', 'warn');
    return false;
  }

  targetVehicle.parts.battery.condition = Math.max(targetVehicle.parts.battery.condition, 50);
  grantXp(p.skills, 'Mechanics', 20);
  emitSound(ctx, { x: targetVehicle.x, y: targetVehicle.y, z: targetVehicle.z }, 'SNEAK_STEP', p.actor.id, 8);
  message(ctx, 'Jumper cables clamped! Sparks fly and battery boosted to 50% condition.', 'good');
  return true;
}
