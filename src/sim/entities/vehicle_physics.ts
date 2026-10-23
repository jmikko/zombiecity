import type { SimContext } from '../context';
import { emitSound } from '../context';
import type { VehicleState } from './vehicle';
import { VEHICLES } from '../../data/vehicles_registry';
import { edgeBlocksMovement, tileWalkable } from '../world/tile_flags';
import { checkVehicleZombieCollisions, applyZombieVehicleSwarm, onVehicleObstacleCrash } from './vehicle_damage';
import { findHuman } from '../game_state';

/**
 * Arcade vehicle physics: bicycle steering model, swept collision, fuel burn, engine sound.
 */

export function updateVehiclePhysics(
  ctx: SimContext,
  v: VehicleState,
  throttle: number,
  steer: number,
  dtSim: number,
): void {
  const def = VEHICLES[v.type];

  // Engine & Fuel
  if (v.engineOn) {
    if (v.fuel <= 0) {
      v.engineOn = false;
      v.speed = 0;
    } else {
      // Idle fuel burn + distance fuel burn
      const burn = (0.0005 + def.fuelConsumption * Math.abs(v.speed)) * dtSim;
      v.fuel = Math.max(0, v.fuel - burn);
    }
  }

  const effectiveThrottle = v.engineOn ? throttle : 0;

  // Acceleration / braking
  if (effectiveThrottle > 0) {
    v.speed = Math.min(def.maxSpeed, v.speed + def.acceleration * effectiveThrottle * dtSim);
  } else if (effectiveThrottle < 0) {
    v.speed = Math.max(-def.reverseSpeed, v.speed + def.acceleration * effectiveThrottle * dtSim);
  } else {
    // Coasting / rolling friction
    v.speed *= Math.exp(-1.8 * dtSim);
    if (Math.abs(v.speed) < 0.05) v.speed = 0;
  }

  // Steering
  if (Math.abs(v.speed) > 0.1 && steer !== 0) {
    const dir = v.speed >= 0 ? 1 : -1;
    v.angle += steer * def.turnSpeed * dir * (Math.abs(v.speed) / def.maxSpeed) * dtSim;
  }

  // Position integration & collision
  if (Math.abs(v.speed) > 0.01) {
    const moveDist = v.speed * dtSim;
    const nextX = v.x + Math.cos(v.angle) * moveDist;
    const nextY = v.y + Math.sin(v.angle) * moveDist;

    // Check collision against obstacles
    const collides = checkObstacleCollision(ctx, nextX, nextY, v.z, v.angle, def.width, def.length);
    if (collides) {
      onVehicleObstacleCrash(ctx, v, Math.abs(v.speed));
    } else {
      v.x = nextX;
      v.y = nextY;
    }
  }

  // Damage & zombie collisions
  checkVehicleZombieCollisions(ctx, v);
  applyZombieVehicleSwarm(ctx, v, dtSim);

  // Sync driver position
  if (v.driverId !== null) {
    const driver = findHuman(ctx.state, v.driverId);
    if (driver && !driver.actor.dead) {
      driver.actor.pos.x = v.x;
      driver.actor.pos.y = v.y;
      driver.actor.pos.z = v.z;
      driver.actor.vel = {
        x: Math.cos(v.angle) * v.speed,
        y: Math.sin(v.angle) * v.speed,
      };
    }
  }

  // Sound emission
  if (v.engineOn && ctx.state.tick % 30 === 0) {
    if (v.sirenOn) {
      emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'ALARM', v.driverId ?? -1, 120);
    } else {
      const radius = Math.abs(v.speed) > 1.0 ? 20 + Math.abs(v.speed) * 2 : 12;
      emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'GENERATOR', v.driverId ?? -1, radius);
    }
  }
}

function checkObstacleCollision(
  ctx: SimContext,
  cx: number,
  cy: number,
  cz: number,
  angle: number,
  width: number,
  length: number,
): boolean {
  const w = ctx.state.world;
  const hw = width / 2;
  const hl = length / 2;

  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  // 4 corners of bounding box
  const corners = [
    { x: cx + cos * hl - sin * hw, y: cy + sin * hl + cos * hw },
    { x: cx + cos * hl + sin * hw, y: cy + sin * hl - cos * hw },
    { x: cx - cos * hl - sin * hw, y: cy - sin * hl + cos * hw },
    { x: cx - cos * hl + sin * hw, y: cy - sin * hl - cos * hw },
  ];

  for (const c of corners) {
    const tx = Math.floor(c.x);
    const ty = Math.floor(c.y);
    if (!w.inBounds(tx, ty, cz)) return true;
    if (!tileWalkable(w, tx, ty, cz, true)) return true;
    if (edgeBlocksMovement(w, tx, ty, cz, 'N') && c.y - ty < 0.2) return true;
    if (edgeBlocksMovement(w, tx, ty, cz, 'W') && c.x - tx < 0.2) return true;
  }

  return false;
}
