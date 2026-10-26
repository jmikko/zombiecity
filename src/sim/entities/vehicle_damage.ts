import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { VehicleState } from './vehicle';
import { VEHICLES } from '../../data/vehicles_registry';
import { damageZombie } from '../combat/damage';
import { dist } from '../../core/vec';

/**
 * Vehicle damage from ramming zombies, hitting obstacles, and low-speed zombie swarms.
 */

export function checkVehicleZombieCollisions(ctx: SimContext, v: VehicleState): void {
  const speed = Math.abs(v.speed);
  if (speed < 0.5) return;

  const def = VEHICLES[v.type];
  const reach = (def.length + def.width) / 4;

  for (const z of ctx.state.zombies) {
    if (z.actor.dead || Math.floor(z.actor.pos.z) !== v.z) continue;
    const d = dist(v.x, v.y, z.actor.pos.x, z.actor.pos.y);
    if (d <= reach + 0.4) {
      // Impact damage: 0.6 * speed² / 10
      const damage = Math.max(0.5, (0.6 * speed * speed) / 10);
      if (speed >= 6.0) {
        z.actor.proneTimer = 3.0;
      }
      damageZombie(ctx, z, damage, v.driverId ?? -1, 0.5);

      // Body takes proportional wear (front cowcatcher reduces wear)
      const frontMult = v.armorFront ? 0.35 : 1.0;
      v.parts.body.condition = Math.max(0, v.parts.body.condition - damage * 0.15 * frontMult);
      if (speed >= 5.0) {
        v.parts.engine.condition = Math.max(0, v.parts.engine.condition - damage * 0.08 * frontMult);
      }
      if (v.parts.engine.condition <= 0 || v.parts.body.condition <= 0) {
        v.engineOn = false;
        v.sirenOn = false;
        v.speed = 0;
        if (v.driverId === ctx.state.player.actor.id) {
          message(ctx, 'The vehicle suffered critical damage and stopped working!', 'danger');
        }
      }
      emitSound(ctx, z.actor.pos, 'BASH', v.driverId ?? -1, 15);

      if (v.driverId === ctx.state.player.actor.id) {
        message(ctx, `Thump! Hit a zombie at ${Math.round(speed * 3.6)} km/h.`, 'info');
      }
    }
  }
}

export function applyZombieVehicleSwarm(ctx: SimContext, v: VehicleState, dtSim: number): void {
  if (Math.abs(v.speed) >= 1.5 || !v.driverId) return;

  const def = VEHICLES[v.type];
  const reach = (def.length + def.width) / 4;

  for (const z of ctx.state.zombies) {
    if (z.actor.dead || Math.floor(z.actor.pos.z) !== v.z) continue;
    if (dist(v.x, v.y, z.actor.pos.x, z.actor.pos.y) <= reach + 0.6) {
      // Zombie pounds on the car (window armor protects occupants & body)
      const swarmMult = v.armorWindows ? 0.35 : 1.0;
      v.parts.body.condition = Math.max(0, v.parts.body.condition - 1.5 * dtSim * swarmMult);
      if (ctx.state.rng.chance(0.05)) {
        emitSound(ctx, z.actor.pos, 'BASH', z.actor.id, 10);
      }
    }
  }
}

export function onVehicleObstacleCrash(ctx: SimContext, v: VehicleState, speed: number): void {
  v.speed = 0;
  const crashMult = v.armorFront ? 0.5 : 1.0;
  const impact = Math.min(50, Math.max(8, speed * 3.2)) * crashMult;
  v.parts.body.condition = Math.max(0, v.parts.body.condition - impact);
  v.parts.engine.condition = Math.max(0, v.parts.engine.condition - impact * 0.75);
  emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'BASH', v.driverId ?? -1, 28);

  const isWrecked = v.parts.engine.condition <= 0 || v.parts.body.condition <= 0;
  if (isWrecked) {
    v.engineOn = false;
    v.sirenOn = false;
    if (v.driverId === ctx.state.player.actor.id) {
      message(ctx, 'CRASH! The vehicle is completely wrecked and stopped working!', 'danger');
    }
  } else if (v.driverId === ctx.state.player.actor.id) {
    message(ctx, `CRASH! Collided with obstacle! Engine: ${Math.round(v.parts.engine.condition)}%, Body: ${Math.round(v.parts.body.condition)}%`, 'danger');
  }
}

/** Part wear per sim second from a Molotov-grade fire underneath; scales with heat² (thermite melts engines). */
export const VEHICLE_FIRE_WEAR = { body: 2, tires: 3, engine: 1 };

/** Fire under a vehicle chars its body and tyres; a burnt-out body loses its fuel and stalls for good. */
export function burnVehicles(ctx: SimContext, dt: number): void {
  const s = ctx.state;
  if (!s.vehicles || s.fires.length === 0) return;
  for (const v of s.vehicles) {
    const def = VEHICLES[v.type];
    const reach = (def.length + def.width) / 4 + 0.5;
    let heat = 0;
    for (const f of s.fires) {
      if (f.z === v.z && dist(f.x + 0.5, f.y + 0.5, v.x, v.y) <= reach) heat = Math.max(heat, f.heat ?? 1);
    }
    if (heat === 0) continue;
    const k = heat * heat * dt;
    const wasIntact = v.parts.body.condition > 0;
    const p = v.parts;
    p.body.condition = Math.max(0, p.body.condition - VEHICLE_FIRE_WEAR.body * k);
    p.tires.condition = Math.max(0, p.tires.condition - VEHICLE_FIRE_WEAR.tires * k);
    p.engine.condition = Math.max(0, p.engine.condition - VEHICLE_FIRE_WEAR.engine * k);
    if (p.engine.condition > 0 && p.body.condition > 0) continue;
    v.engineOn = false;
    v.sirenOn = false;
    v.speed = 0;
    if (wasIntact && p.body.condition <= 0) {
      v.fuel = 0;
      emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'BASH', -1, 25);
      if (v.driverId === s.player.actor.id || s.player.inVehicleId === v.id) message(ctx, 'The vehicle is burning through! Get out!', 'danger');
    }
  }
}
