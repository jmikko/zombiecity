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

      // Body takes proportional wear
      v.parts.body.condition = Math.max(0, v.parts.body.condition - damage * 0.15);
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
      // Zombie pounds on the car
      v.parts.body.condition = Math.max(0, v.parts.body.condition - 1.5 * dtSim);
      if (ctx.state.rng.chance(0.05)) {
        emitSound(ctx, z.actor.pos, 'BASH', z.actor.id, 10);
      }
    }
  }
}

export function onVehicleObstacleCrash(ctx: SimContext, v: VehicleState, speed: number): void {
  v.speed = 0;
  const impact = Math.min(40, speed * 2.5);
  v.parts.body.condition = Math.max(0, v.parts.body.condition - impact);
  v.parts.engine.condition = Math.max(0, v.parts.engine.condition - impact * 0.5);
  emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'BASH', v.driverId ?? -1, 25);

  if (v.driverId === ctx.state.player.actor.id) {
    message(ctx, 'CRASH! Vehicle collided with an obstacle!', 'danger');
  }
}
