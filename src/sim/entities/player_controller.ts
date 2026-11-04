import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { Human, PlayerState } from '../game_state';
import type { PlayerIntent } from '../intent';
import type { Stance } from '../../core/types';
import { normalize } from '../../core/vec';
import { faceToward, viewLevel } from './actor';
import { moveActor } from './movement';
import { canSprint, moveSpeedMult } from './body_health';
import { sprintMultOf } from './body_condition';
import { humanEncumbranceMult, humanLoadRatio } from './wearables';
import { skillLevel, traitMult, type SkillsState } from './skills_tracker';
import { applyUiCommand } from './ui_commands';
import { cancelOnMove, startReload, updateAction } from './actions';
import { interact, tryBarricade } from './interactions';
import { wake, toggleFlashlight } from './rest_and_light';
import { grabOrPlace, CARRY_SPEED_MULT } from './carpentry';
import { updateCombat, startMeleeSwing, shoveOrStomp, hasShoveTarget, skillsOf } from '../combat/combat_resolver';
import { tryVaultFence } from './vault';
import { fireWeapon } from '../combat/firearms';
import { weaponOf, ITEMS } from '../../data/items_registry';
import { throwEquipped } from './throwables';
import { toggleLock } from './locks';
import { SOUND_RADII, type SoundType } from '../events';
import { isSnowing } from '../world/seasons';
import { outdoorTemperature } from '../world/environment';
import { isIndoors } from './body_temperature';
import { vehicleNear, canEnterVehicle, enterVehicle, exitVehicle, toggleEngine, isVehicleUnlocked, toggleSiren } from './vehicle';
import { updateVehiclePhysics } from './vehicle_physics';
import { holdHidden } from './hiding';
import { ignitionUnlocked } from './alarms';
import { toggleHeadlights } from './vehicle_extras';
import { detachTow } from './vehicle_tow';

/** Translate PlayerIntent into movement, stance, combat and actions. */

export const WALK_SPEED = 2.8;
export const SPRINT_SPEED = 4.6;
export const SNEAK_SPEED = 1.3;
export const AIM_SPEED_MULT = 0.45;
export const STRIDE = 0.9;

export function stanceSpeed(stance: Stance): number {
  switch (stance) {
    case 'SPRINT': return SPRINT_SPEED;
    case 'SNEAK': return SNEAK_SPEED;
    case 'AIM_STANCE': return WALK_SPEED * AIM_SPEED_MULT;
    case 'PRONE': return 0;
    default: return WALK_SPEED;
  }
}

/** Final movement speed for a human in a stance (injuries, load, exhaustion). */
export function humanMoveSpeed(h: Human, stance: Stance): number {
  const s = skillsOf(h);
  let v = stanceSpeed(stance) * moveSpeedMult(h.body) * humanEncumbranceMult(h, skillLevel(s, 'Strength'));
  if ('carrying' in h && (h as PlayerState).carrying) v *= CARRY_SPEED_MULT;
  if (h.vitals.endurance < 10 && stance !== 'SPRINT') v *= 0.8;
  if (stance === 'SPRINT') v *= sprintMultOf(h);
  return v;
}

export function footstepRadius(stance: Stance, skills: SkillsState | null): number {
  const type: SoundType = stance === 'SPRINT' ? 'SPRINT_STEP' : stance === 'SNEAK' ? 'SNEAK_STEP' : 'WALK_STEP';
  let r: number = SOUND_RADII[type];
  if (stance === 'SNEAK') r *= 1 - 0.06 * skillLevel(skills, 'Sneaking');
  return r * traitMult(skills, 'noiseMult');
}

/** Move a human with a stance, emitting footsteps. Returns distance moved. */
export function walkHuman(ctx: SimContext, h: Human, dirX: number, dirY: number, stance: Stance, dt: number): number {
  const a = h.actor;
  const n = normalize(dirX, dirY);
  let speed = humanMoveSpeed(h, stance);
  if (ctx.state.env.living && isSnowing(ctx.state.env, outdoorTemperature(ctx.state.env, ctx.state.clock)) && !isIndoors(ctx.state, h)) {
    speed *= 0.85;
  }
  const ox = a.pos.x;
  const oy = a.pos.y;
  moveActor(ctx.state.world, a, n.x * speed * dt, n.y * speed * dt);
  const dx = a.pos.x - ox;
  const dy = a.pos.y - oy;
  a.vel = { x: dx / dt, y: dy / dt };
  const moved = Math.sqrt(dx * dx + dy * dy);
  h.stepAccum += moved;
  if (h.stepAccum >= STRIDE) {
    h.stepAccum = 0;
    const type: SoundType = stance === 'SPRINT' ? 'SPRINT_STEP' : stance === 'SNEAK' ? 'SNEAK_STEP' : 'WALK_STEP';
    emitSound(ctx, a.pos, type, a.id, footstepRadius(stance, skillsOf(h)), 0.3);
  }
  return moved;
}

export function updatePlayer(ctx: SimContext, intent: PlayerIntent, dt: number): void {
  const p: PlayerState = ctx.state.player;
  const a = p.actor;
  if (a.dead) return;
  if (p.action?.kind === 'VAULT') {
    updateAction(ctx, p, dt);
    return;
  }
  if (p.inVehicleId !== null) {
    const v = ctx.state.vehicles?.find((veh) => veh.id === p.inVehicleId);
    if (v && v.driverId === p.actor.id) {
      for (const cmd of intent.commands) applyUiCommand(ctx, cmd);
      if (intent.vehicle && v.towId !== undefined && detachTow(ctx, p, v)) return;   // Z first drops the tow
      if (intent.vehicle || intent.interact) {
        exitVehicle(ctx, p, v);
        return;
      }
      if (intent.toggleLight) toggleHeadlights(ctx, v);
      if (intent.reload) toggleEngine(ctx, v);
      if (intent.siren || intent.shove) {
        toggleSiren(ctx, v);
      }
      const throttle = intent.driveThrottle !== 0
        ? intent.driveThrottle
        : (intent.moveY < -0.1 ? 1 : intent.moveY > 0.1 ? -1 : 0);
      const steer = intent.driveSteer !== 0
        ? intent.driveSteer
        : intent.driveThrottle === 0
          ? (intent.moveX > 0.1 ? 1 : intent.moveX < -0.1 ? -1 : 0)
          : 0;

      if (throttle !== 0 && !v.engineOn && ignitionUnlocked(p, v)) {
        toggleEngine(ctx, v);
      }
      updateVehiclePhysics(ctx, v, throttle, steer, dt);
      return;
    } else {
      p.inVehicleId = null;
    }
  }
  const moving = Math.abs(intent.moveX) + Math.abs(intent.moveY) > 1e-6;
  if (p.sleeping) {
    const wakeUp = moving || intent.attack || intent.interact || intent.commands.some((c) => c.type === 'WAKE');
    if (!wakeUp) { a.vel = { x: 0, y: 0 }; a.stance = 'PRONE'; return; }
    wake(ctx, p, 'manual');
  }
  if (p.hiding && holdHidden(ctx, p, moving, intent.interact)) { for (const cmd of intent.commands) applyUiCommand(ctx, cmd); return; }
  if (intent.aimAt) faceToward(a, intent.aimAt.x, intent.aimAt.y);
  for (const cmd of intent.commands) applyUiCommand(ctx, cmd);
  const hauling = p.carrying !== null;
  const overloaded = humanLoadRatio(p, skillLevel(p.skills, 'Strength')) > 1;
  const sprintOk = canSprint(p.body) && p.vitals.endurance > 5 && !hauling && !overloaded;
  let stance: Stance;
  if (intent.aim && !hauling) stance = 'AIM_STANCE';
  else if (moving && intent.sprint && sprintOk) stance = 'SPRINT';
  else if (intent.sneak) stance = 'SNEAK';
  else stance = moving ? 'WALK' : 'STAND';
  a.stance = stance;

  if (moving) {
    cancelOnMove(p);
    walkHuman(ctx, p, intent.moveX, intent.moveY, stance, dt);
  } else {
    a.vel = { x: 0, y: 0 };
  }

  if (stance === 'AIM_STANCE') p.combat.aimTime += moving ? dt * 0.4 : dt;
  else p.combat.aimTime = 0;

  updateCombat(ctx, p, dt, true);
  if (intent.toggleLight) toggleFlashlight(ctx, p);
  if (intent.grab) grabOrPlace(ctx, p, intent.aimAt);
  if (hauling) { updateAction(ctx, p, dt); return; }
  const w = weaponOf(p.equipped);
  const shouldAttack = (intent.attack || (intent.attackHeld && !!w.auto)) && p.combat.cooldown <= 0;
  if (shouldAttack && !p.action) {
    const throwable = p.equipped ? ITEMS.get(p.equipped)?.throwable : undefined;
    if (throwable && stance === 'AIM_STANCE' && intent.aimAt) throwEquipped(ctx, p, intent.aimAt);
    else if (w.kind === 'FIREARM' && stance === 'AIM_STANCE') fireWeapon(ctx, p, true);
    else startMeleeSwing(ctx, p);
  }
  if (intent.lock && !p.action) toggleLock(ctx, p);
  if (intent.shove && !p.action) {
    if (!intent.aim && !hasShoveTarget(ctx, p) && tryVaultFence(ctx, p)) {
      // Vaulted over fence
    } else {
      shoveOrStomp(ctx, p);
    }
  }
  if (intent.siren && !p.action) {
    const v = vehicleNear(ctx.state, a.pos.x, a.pos.y, viewLevel(a), 2.5);
    if (v) toggleSiren(ctx, v);
  }
  if (intent.whistle && !p.action && !p.inVehicleId) {
    const sneaking = p.actor.stance === 'SNEAK';
    const sType = sneaking ? 'WHISPER' : 'WHISTLE';
    emitSound(ctx, a.pos, sType, a.id);
    message(ctx, sneaking ? '*psst!* (whispered)' : '*whistle!*', 'info');
  }
  if (intent.vehicle && !p.action) {
    const v = vehicleNear(ctx.state, a.pos.x, a.pos.y, viewLevel(a), 2.5);
    if (v && canEnterVehicle(p, v)) {
      if (isVehicleUnlocked(p, v)) {
        enterVehicle(ctx, p, v);
      } else {
        message(ctx, 'Vehicle locked. You need the car key or to hotwire it.', 'warn');
      }
    }
  }
  if (intent.interact && !p.action) {
    const v = vehicleNear(ctx.state, a.pos.x, a.pos.y, viewLevel(a), 2.5);
    if (v) {
      // Both open the vehicle panel (fuel, parts, repairs); only an unlocked car opens its trunk.
      if (isVehicleUnlocked(p, v)) ctx.bus.emit('CONTAINER_SEARCHED', { actorId: p.actor.id, containerId: v.trunkContainerId });
      else ctx.bus.emit('VEHICLE_INSPECT', { actorId: p.actor.id, vehicleId: v.id });
    } else {
      interact(ctx, p);
    }
  }
  if (intent.barricade && !p.action) tryBarricade(ctx, p);
  if (intent.reload && !p.action) startReload(ctx, p);
  updateAction(ctx, p, dt);
}
