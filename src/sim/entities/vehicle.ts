import type { Vec3 } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, Human, PlayerState } from '../game_state';
import { allocId } from '../game_state';
import { dist } from '../../core/vec';
import { VEHICLES, type VehicleType } from '../../data/vehicles_registry';
import { countOf, removeItem } from './inventory';
import { skillLevel, grantXp } from './skills_tracker';
import { startAction } from './actions';
import { triggerCarAlarm, stopCarAlarm } from './alarms';

export interface VehiclePart {
  condition: number; // 0..100
}

export interface VehicleParts {
  engine: VehiclePart;
  tires: VehiclePart;
  body: VehiclePart;
  battery: VehiclePart;
}

export interface VehicleState {
  id: number;
  type: VehicleType;
  x: number;
  y: number;
  z: number;
  angle: number;           // heading in radians
  speed: number;           // tiles / sim second
  steering: number;        // radians
  engineOn: boolean;
  fuel: number;            // liters
  keyRequired: boolean;
  hotwired: boolean;
  sirenOn: boolean;
  trunkContainerId: number;
  driverId: number | null;
  parts: VehicleParts;
  armorFront?: boolean;
  armorWindows?: boolean;
  alarmSpent?: boolean;      // its car alarm already went off
  windowSmashed?: boolean;   // broken in: doors open, ignition still locked
  headlightsOn?: boolean; towId?: number; towedBy?: number; fuelWarn?: number;   // vehicle_extras.ts / vehicle_tow.ts
}

export const HOTWIRE_TIME = 8.0;

export function createVehicle(
  state: GameState,
  type: VehicleType,
  pos: Vec3,
  key = false,
  fuelFraction = 0.25,
): VehicleState {
  const def = VEHICLES[type];
  const trunkContainerId = allocId(state);
  state.containers.push({
    id: trunkContainerId,
    x: Math.floor(pos.x),
    y: Math.floor(pos.y),
    z: pos.z,
    name: `${def.name} Trunk`,
    items: [],
    searched: true,
  });

  const v: VehicleState = {
    id: allocId(state),
    type,
    x: pos.x,
    y: pos.y,
    z: pos.z,
    angle: 0,
    speed: 0,
    steering: 0,
    engineOn: false,
    fuel: Math.round(def.fuelCapacity * fuelFraction),
    keyRequired: !key,
    hotwired: false,
    sirenOn: false,
    trunkContainerId,
    driverId: null,
    parts: {
      engine: { condition: 80 },
      tires: { condition: 85 },
      body: { condition: 90 },
      battery: { condition: 80 },
    },
  };

  state.vehicles ??= [];
  state.vehicles.push(v);
  return v;
}

export function vehicleNear(state: GameState, x: number, y: number, z: number, range = 2.0): VehicleState | null {
  if (!state.vehicles) return null;
  for (const v of state.vehicles) {
    if (v.z === z && dist(x, y, v.x, v.y) <= range) return v;
  }
  return null;
}

export function isVehicleUnlocked(p: PlayerState, v: VehicleState): boolean {
  return !v.keyRequired || v.hotwired || !!v.windowSmashed || countOf(p.inventory.items, 'CarKey') > 0;
}

export function canEnterVehicle(h: Human, v: VehicleState): boolean {
  if (v.driverId !== null) return false;
  return dist(h.actor.pos.x, h.actor.pos.y, v.x, v.y) <= 2.5;
}

export function enterVehicle(ctx: SimContext, h: Human, v: VehicleState): boolean {
  if (!canEnterVehicle(h, v)) return false;
  v.driverId = h.actor.id;
  h.inVehicleId = v.id;
  h.actor.pos.x = v.x;
  h.actor.pos.y = v.y;
  h.actor.vel = { x: 0, y: 0 };
  if (h === ctx.state.player) {
    message(ctx, `Entered ${VEHICLES[v.type].name}.`, 'info');
    if (!v.engineOn && v.parts.engine.condition > 0 && v.parts.body.condition > 0 && (countOf(ctx.state.player.inventory.items, 'CarKey') > 0 || !v.keyRequired || v.hotwired)) {
      toggleEngine(ctx, v);
    }
  }
  return true;
}

export function exitVehicle(ctx: SimContext, h: Human, v: VehicleState): boolean {
  if (Math.abs(v.speed) > 1.5) {
    if (h === ctx.state.player) message(ctx, 'The vehicle is moving too fast to exit!', 'warn');
    return false;
  }
  v.driverId = null;
  h.inVehicleId = null;
  // Step out to the side
  const sideX = Math.cos(v.angle + Math.PI / 2) * 1.5;
  const sideY = Math.sin(v.angle + Math.PI / 2) * 1.5;
  h.actor.pos.x = v.x + sideX;
  h.actor.pos.y = v.y + sideY;
  h.actor.vel = { x: 0, y: 0 };
  if (h === ctx.state.player) {
    message(ctx, 'Exited vehicle.', 'info');
  }
  return true;
}

export function toggleEngine(ctx: SimContext, v: VehicleState): boolean {
  if (v.engineOn) {
    v.engineOn = false;
    message(ctx, 'Engine stopped.', 'info');
    return true;
  }

  if (v.parts.engine.condition <= 0) {
    message(ctx, 'The engine is destroyed and will not start.', 'warn');
    return false;
  }
  if (v.parts.body.condition <= 0) {
    message(ctx, 'The vehicle chassis is completely wrecked.', 'warn');
    return false;
  }

  const p = ctx.state.player;
  const hasKey = countOf(p.inventory.items, 'CarKey') > 0 || !v.keyRequired || v.hotwired;
  if (!hasKey) {
    message(ctx, 'Ignition locked. You need car keys or to hotwire it.', 'warn');
    return false;
  }

  if (v.fuel <= 0) {
    message(ctx, 'The fuel tank is empty.', 'warn');
    return false;
  }

  if (v.parts.battery.condition < 10) {
    message(ctx, 'The battery is dead.', 'warn');
    return false;
  }

  v.engineOn = true;
  emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'CAR_ENGINE', v.driverId ?? -1, 18);
  message(ctx, 'Engine started.', 'good');
  return true;
}

export function toggleSiren(ctx: SimContext, v: VehicleState): boolean {
  const def = VEHICLES[v.type];
  if (!def.hasSiren) {
    if (v.parts.battery.condition > 5) {
      emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'ALARM', v.driverId ?? -1, 40);
      message(ctx, '*HONK!*', 'info');
    }
    return false;
  }
  if (!v.engineOn && v.parts.battery.condition <= 0) {
    message(ctx, 'The battery is dead.', 'warn');
    return false;
  }
  v.sirenOn = !v.sirenOn;
  if (v.sirenOn) {
    emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'SIREN', v.driverId ?? -1, 120);
    message(ctx, 'Police siren activated!', 'warn');
  } else {
    message(ctx, 'Police siren deactivated.', 'info');
  }
  return true;
}

export function startHotwire(ctx: SimContext, p: PlayerState, v: VehicleState): boolean {
  if (v.hotwired) {
    message(ctx, 'This vehicle is already hotwired.', 'info');
    return false;
  }
  const mechLvl = skillLevel(p.skills, 'Mechanics');
  if (mechLvl < 2) {
    message(ctx, 'Hotwiring requires Mechanics level 2.', 'warn');
    return false;
  }
  if (countOf(p.inventory.items, 'Screwdriver') < 1) {
    message(ctx, 'You need a Screwdriver to dismantle the steering column.', 'warn');
    return false;
  }

  startAction(p, {
    kind: 'HOTWIRE',
    duration: HOTWIRE_TIME,
    tile: { x: Math.floor(v.x), y: Math.floor(v.y), z: v.z },
  });
  message(ctx, 'Hotwiring ignition…');
  return true;
}

export function finishHotwire(ctx: SimContext, p: PlayerState, v: VehicleState): boolean {
  const mechLvl = skillLevel(p.skills, 'Mechanics');
  const chance = 0.5 + 0.1 * mechLvl;
  if (ctx.state.rng.chance(chance)) {
    v.hotwired = true;
    v.keyRequired = false;
    grantXp(p.skills, 'Mechanics', 25);
    stopCarAlarm(ctx.state, v);
    message(ctx, 'Ignition sparked! Vehicle hotwired successfully.', 'good');
    return true;
  } else {
    if (!triggerCarAlarm(ctx, v)) emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'ALARM', p.actor.id, 20);
    grantXp(p.skills, 'Mechanics', 5);
    message(ctx, 'Failed to hotwire. A wire sparked loudly.', 'warn');
    return false;
  }
}

export function refuelVehicle(ctx: SimContext, p: PlayerState, v: VehicleState): boolean {
  const def = VEHICLES[v.type];
  if (v.fuel >= def.fuelCapacity) {
    message(ctx, 'The tank is already full.', 'warn');
    return false;
  }
  if (countOf(p.inventory.items, 'Gasoline') < 1) {
    message(ctx, 'You have no gasoline cans.', 'warn');
    return false;
  }

  removeItem(p.inventory.items, 'Gasoline', 1);
  v.fuel = Math.min(def.fuelCapacity, v.fuel + 20);
  message(ctx, `Added 20L of fuel (${Math.round(v.fuel)}/${def.fuelCapacity}L).`, 'good');
  return true;
}

export function repairVehiclePart(
  ctx: SimContext,
  p: PlayerState,
  v: VehicleState,
  part: keyof VehicleParts,
): boolean {
  if (countOf(p.inventory.items, 'Wrench') < 1) {
    message(ctx, 'You need a Wrench to perform vehicle repairs.', 'warn');
    return false;
  }

  const partItem: Record<keyof VehicleParts, string> = {
    engine: 'EngineParts',
    tires: 'CarTire',
    body: 'ScrapMetal',
    battery: 'CarBattery',
  };

  const requiredItem = partItem[part];
  if (countOf(p.inventory.items, requiredItem) < 1) {
    message(ctx, `You need ${requiredItem} to repair the ${part}.`, 'warn');
    return false;
  }

  removeItem(p.inventory.items, requiredItem, 1);
  v.parts[part].condition = Math.min(100, v.parts[part].condition + 35);
  grantXp(p.skills, 'Mechanics', 20);
  message(ctx, `Repaired ${part} (+35% condition).`, 'good');
  return true;
}
