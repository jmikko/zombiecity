import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { VehicleState } from './vehicle';
import { VEHICLES } from '../../data/vehicles_registry';
import { edgeBlocksMovement, edgeStructure, setEdgeStructure, edgeMidpoint } from '../world/tile_flags';
import { checkVehicleZombieCollisions, applyZombieVehicleSwarm, onVehicleObstacleCrash } from './vehicle_damage';
import { findHuman } from '../game_state';
import type { EdgeRef } from '../../core/types';
import { TileFlags } from '../../core/types';
import { FloorMat, isVaultableWall } from '../../data/materials';
import type { WorldGrid } from '../world/chunk_manager';
import { removeFurniture } from '../world/world_builder';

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

  // Operational check: wrecked vehicle cannot run
  const isWrecked = v.parts.engine.condition <= 0 || v.parts.body.condition <= 0;
  if (isWrecked && v.engineOn) {
    v.engineOn = false;
    v.sirenOn = false;
    v.speed = 0;
  }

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

  const effectiveThrottle = v.engineOn && !isWrecked ? throttle : 0;

  // Acceleration / active braking / reverse
  const brakeDecel = def.acceleration * 2.2;
  if (effectiveThrottle > 0) {
    if (v.speed < -0.1) {
      // Braking while reversing
      v.speed = Math.min(0, v.speed + brakeDecel * effectiveThrottle * dtSim);
    } else {
      v.speed = Math.min(def.maxSpeed, v.speed + def.acceleration * effectiveThrottle * dtSim);
    }
  } else if (effectiveThrottle < 0) {
    if (v.speed > 0.1) {
      // Active braking while moving forward
      v.speed = Math.max(0, v.speed - brakeDecel * Math.abs(effectiveThrottle) * dtSim);
    } else {
      // Accelerating in reverse
      v.speed = Math.max(-def.reverseSpeed, v.speed - def.acceleration * 0.8 * Math.abs(effectiveThrottle) * dtSim);
    }
  } else {
    // Coasting / rolling friction
    v.speed *= Math.exp(-2.2 * dtSim);
    if (Math.abs(v.speed) < 0.04) v.speed = 0;
  }

  // Steering & cornering
  if (steer !== 0) {
    const isMoving = Math.abs(v.speed) > 0.04;
    const isThrottling = effectiveThrottle !== 0;
    if (isMoving || isThrottling) {
      const dir = v.speed < -0.1 ? -1 : 1;
      const speedMag = Math.abs(v.speed);
      // Low-speed authority: when pulling out of a lot or starting from rest,
      // allow responsive turning. High-speed stability: slightly taper turning at top speed.
      const turnAuthority = speedMag < 2.5
        ? Math.max(0.65, speedMag / 2.5)
        : Math.max(0.65, 1.0 - ((speedMag - 2.5) / (def.maxSpeed * 2.0)) * 0.35);

      v.angle += steer * (def.turnSpeed * 1.35) * dir * turnAuthority * dtSim;
      v.angle = Math.atan2(Math.sin(v.angle), Math.cos(v.angle));
    }
    // Cornering scrub / lateral tire friction
    if (Math.abs(v.speed) > 1.0) {
      v.speed *= Math.exp(-0.35 * Math.abs(steer) * dtSim);
    }
  }

  // Position integration & collision
  if (Math.abs(v.speed) > 0.01) {
    const moveDist = v.speed * dtSim;
    const nextX = v.x + Math.cos(v.angle) * moveDist;
    const nextY = v.y + Math.sin(v.angle) * moveDist;

    // Check collision against obstacles
    const collides = checkObstacleCollision(ctx, v, nextX, nextY, v.z, v.angle, def.width, def.length);
    if (collides) {
      onVehicleObstacleCrash(ctx, v, Math.abs(v.speed));
    } else {
      v.x = nextX;
      v.y = nextY;
      crushBushesUnderVehicle(ctx, v);
      const trunk = ctx.state.containers.find((c) => c.id === v.trunkContainerId);
      if (trunk) {
        trunk.x = Math.floor(v.x);
        trunk.y = Math.floor(v.y);
      }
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
      driver.actor.facing = {
        x: Math.cos(v.angle),
        y: Math.sin(v.angle),
      };
      driver.actor.vel = {
        x: Math.cos(v.angle) * v.speed,
        y: Math.sin(v.angle) * v.speed,
      };
    }
  }

  // Sound emission
  if (v.sirenOn) {
    if (ctx.state.tick % 180 === 0) {
      if (!v.engineOn) {
        v.parts.battery.condition = Math.max(0, v.parts.battery.condition - 0.2);
        if (v.parts.battery.condition <= 0) v.sirenOn = false;
      }
      emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'SIREN', v.driverId ?? -1, 120);
    }
  } else if (v.engineOn && ctx.state.tick % 30 === 0) {
    const radius = Math.abs(v.speed) > 1.0 ? 20 + Math.abs(v.speed) * 2 : 12;
    emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'CAR_ENGINE', v.driverId ?? -1, radius);
  }
}

function checkObstacleCollision(
  ctx: SimContext,
  v: VehicleState,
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

  // 4 corners and front/rear centers of bounding box
  const corners = [
    { x: cx + cos * hl - sin * hw, y: cy + sin * hl + cos * hw },
    { x: cx + cos * hl + sin * hw, y: cy + sin * hl - cos * hw },
    { x: cx - cos * hl - sin * hw, y: cy - sin * hl + cos * hw },
    { x: cx - cos * hl + sin * hw, y: cy - sin * hl - cos * hw },
    { x: cx + cos * hl, y: cy + sin * hl },
    { x: cx - cos * hl, y: cy - sin * hl },
  ];

  for (const c of corners) {
    const tx = Math.floor(c.x);
    const ty = Math.floor(c.y);
    if (isSolidVehicleObstacle(w, tx, ty, cz)) return true;

    if (c.y - ty < 0.25 && edgeBlocksMovement(w, tx, ty, cz, 'N')) {
      if (isFenceEdge(w, tx, ty, cz, 'N')) breakFence(ctx, v, { x: tx, y: ty, z: cz, edge: 'N' });
      else return true;
    }
    if (c.x - tx < 0.25 && edgeBlocksMovement(w, tx, ty, cz, 'W')) {
      if (isFenceEdge(w, tx, ty, cz, 'W')) breakFence(ctx, v, { x: tx, y: ty, z: cz, edge: 'W' });
      else return true;
    }
    if (c.y - ty > 0.75 && edgeBlocksMovement(w, tx, ty + 1, cz, 'N')) {
      if (isFenceEdge(w, tx, ty + 1, cz, 'N')) breakFence(ctx, v, { x: tx, y: ty + 1, z: cz, edge: 'N' });
      else return true;
    }
    if (c.x - tx > 0.75 && edgeBlocksMovement(w, tx + 1, ty, cz, 'W')) {
      if (isFenceEdge(w, tx + 1, ty, cz, 'W')) breakFence(ctx, v, { x: tx + 1, y: ty, z: cz, edge: 'W' });
      else return true;
    }
  }

  return false;
}

function isFenceEdge(w: WorldGrid, x: number, y: number, z: number, edge: 'N' | 'W'): boolean {
  if (edgeStructure(w, x, y, z, edge) !== 'WALL') return false;
  return isVaultableWall(w.get(edge === 'N' ? 'northId' : 'westId', x, y, z));
}

function breakFence(ctx: SimContext, v: VehicleState, ref: EdgeRef): void {
  const w = ctx.state.world;
  w.set(ref.edge === 'N' ? 'northId' : 'westId', ref.x, ref.y, ref.z, 0);
  w.set(ref.edge === 'N' ? 'barricadeN' : 'barricadeW', ref.x, ref.y, ref.z, 0);
  setEdgeStructure(w, ref, 'NONE');
  ctx.bus.emit('EDGE_BROKEN', { edge: ref, kind: 'FENCE' });
  const mid = edgeMidpoint(ref);
  emitSound(ctx, { x: mid.x, y: mid.y, z: ref.z }, 'BASH', v.driverId ?? -1, 20);

  const speed = Math.abs(v.speed);
  const bodyDmg = Math.min(25, Math.max(6, speed * 1.8));
  const engineDmg = Math.min(15, Math.max(2, speed * 0.8));
  v.parts.body.condition = Math.max(0, v.parts.body.condition - bodyDmg);
  v.parts.engine.condition = Math.max(0, v.parts.engine.condition - engineDmg);
  v.speed *= 0.72;

  if (v.parts.engine.condition <= 0 || v.parts.body.condition <= 0) {
    v.engineOn = false;
    v.sirenOn = false;
    v.speed = 0;
    if (v.driverId === ctx.state.player.actor.id) {
      message(ctx, 'CRUNCH! Smashed the fence, but the vehicle suffered fatal damage and broke down!', 'danger');
    }
  } else if (v.driverId === ctx.state.player.actor.id) {
    message(ctx, `CRUNCH! Smashed through a fence! Engine: ${Math.round(v.parts.engine.condition)}%, Body: ${Math.round(v.parts.body.condition)}%`, 'warn');
  }
}

export function isSolidVehicleObstacle(w: WorldGrid, tx: number, ty: number, tz: number): boolean {
  if (!w.inBounds(tx, ty, tz)) return true;
  const mat = w.get('floorId', tx, ty, tz);
  if (mat === FloorMat.WATER) return true;
  const f = w.flags(tx, ty, tz);
  if ((f & (TileFlags.SOLID_FLOOR | TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN)) === 0) return true;

  const fid = w.get('furnitureId', tx, ty, tz);
  // Bushes are soft foliage that vehicles drive over without stopping
  if (fid === 25) return false;
  // All other furniture (trees, wrecks, crates, dumpsters, fuel pumps) are solid obstacles
  if (fid > 0) return true;

  if (f & TileFlags.BLOCKS_MOVEMENT) return true;
  return false;
}

function crushBushesUnderVehicle(ctx: SimContext, v: VehicleState): void {
  const w = ctx.state.world;
  const minTx = Math.floor(v.x - 0.7);
  const maxTx = Math.floor(v.x + 0.7);
  const minTy = Math.floor(v.y - 0.7);
  const maxTy = Math.floor(v.y + 0.7);
  const cz = Math.round(v.z);

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (!w.inBounds(tx, ty, cz)) continue;
      if (w.get('furnitureId', tx, ty, cz) === 25) {
        removeFurniture(w, tx, ty, cz);
        ctx.bus.emit('FURNITURE_CHANGED', { x: tx, y: ty, z: cz, kind: 'BROKEN' });
        emitSound(ctx, { x: tx + 0.5, y: ty + 0.5, z: cz }, 'RUMMAGE', v.driverId ?? -1, 8);
      }
    }
  }
}
