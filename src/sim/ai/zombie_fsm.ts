import type { SimContext } from '../context';
import type { SoundEvent } from '../events';
import type { ZombieAI, ZombieState } from '../game_state';
import { findHuman, findZombie } from '../game_state';
import { ZOMBIES } from '../../data/zombies_registry';
import { moveActor } from '../entities/movement';
import { viewLevel } from '../entities/actor';
import { findVisibleTarget, hearsSound } from './perception';
import { runModes } from './zombie_modes';
import { findScentNear } from './scent';
import { updateZombieMemory } from './zombie_memory';
import { getCachedHordeFlowField } from './flow_field';

/**
 * Zombie finite-state machine:
 * DORMANT -> WANDER -> INVESTIGATE_SOUND -> PURSUE -> ATTACK, with BASH
 * (doors/windows/barricades), SCREAM (screamers) and PRONE (knockdowns).
 */

export const SENSE_INTERVAL = 0.2;
export const LOSE_TARGET_AFTER = 5;
export const PATH_BUDGET_PER_TICK = 6;

export function createZombieAI(dormant: boolean): ZombieAI {
  return {
    mode: dormant ? 'DORMANT' : 'WANDER',
    resumeMode: 'WANDER',
    timer: 4,
    target: null,
    targetId: -1,
    lostTimer: 0,
    path: [],
    pathIdx: 0,
    needsPath: false,
    repathTimer: 0,
    wanderDir: { x: 1, y: 0 },
    bash: null,
    bashTile: null,
    screamCooldown: 0,
    senseTimer: 0,
    stuckTimer: 0,
    lastPos: { x: 0, y: 0 },
    heardIntensity: 0,
    lastSeenAt: null,
    lastSeenTick: 0,
    loiterTimer: 0,
  };
}

/** Switch a zombie to investigate a point (keeps PRONE until it stands up). */
export function investigate(z: ZombieState, x: number, y: number, level: number, intensity: number): void {
  const ai = z.ai;
  ai.target = { x, y, z: level };
  ai.heardIntensity = intensity;
  ai.needsPath = true;
  ai.timer = 0;
  if (ai.mode === 'PRONE' || ai.mode === 'BASH') ai.resumeMode = 'INVESTIGATE_SOUND';
  else ai.mode = 'INVESTIGATE_SOUND';
}

function onSound(ctx: SimContext, s: SoundEvent): void {
  const fromZombie = findZombie(ctx.state, s.sourceId) !== null;
  if (fromZombie && s.sourceType !== 'SHRIEK' && s.sourceType !== 'BASH' && s.sourceType !== 'WINDOW_SMASH') return;
  for (const z of ctx.state.zombies) {
    if (z.actor.dead || z.actor.id === s.sourceId) continue;
    const ai = z.ai;
    if ((ai.mode === 'PURSUE' || ai.mode === 'ATTACK' || ai.mode === 'SCREAM') && ai.lostTimer < 1) continue;
    if (ai.mode === 'INVESTIGATE_SOUND' && s.intensity < ai.heardIntensity * 0.5) continue;
    if (s.sourceType === 'SNEAK_STEP') {
      if (ai.mode === 'DORMANT') continue;
      const toSourceX = s.origin.x - z.actor.pos.x;
      const toSourceY = s.origin.y - z.actor.pos.y;
      if (toSourceX * z.actor.facing.x + toSourceY * z.actor.facing.y < 0) continue;
    }
    if (!hearsSound(ctx.state, z, s)) continue;
    const jx = ctx.state.rng.range(-0.8, 0.8);
    const jy = ctx.state.rng.range(-0.8, 0.8);
    investigate(z, s.origin.x + jx, s.origin.y + jy, s.origin.z, s.intensity);
  }
}

export function attachHearing(ctx: SimContext): void {
  ctx.bus.on('SOUND_EMITTED', (s) => onSound(ctx, s));
}

export function updateZombies(ctx: SimContext, dt: number): void {
  let budget = PATH_BUDGET_PER_TICK;
  const spend = (): boolean => (budget > 0 ? (budget--, true) : false);
  let pursuing = 0;
  for (const z of ctx.state.zombies) {
    if (!z.actor.dead && z.ai.mode === 'PURSUE') pursuing++;
  }
  if (pursuing >= 12) {
    getCachedHordeFlowField(ctx.state.world, ctx.state.player.actor.pos, ctx.state.clock.totalSeconds);
  }
  for (const z of ctx.state.zombies) {
    if (z.actor.dead) continue;
    tickTimers(ctx, z, dt);
    const ai = z.ai;
    ai.senseTimer -= dt;
    if (ai.senseTimer <= 0 && ai.mode !== 'PRONE') {
      ai.senseTimer = SENSE_INTERVAL;
      senseAndReact(ctx, z);
    }
    updateZombieMemory(ctx.state, z, dt);
    runModes(ctx, z, dt, spend);
  }
}

/** Periodic sight check; promotes to PURSUE / SCREAM or tracks a lost target. */
function senseAndReact(ctx: SimContext, z: ZombieState): void {
  const ai = z.ai;
  const seen = findVisibleTarget(ctx.state, z);
  if (seen) {
    ai.target = { x: seen.actor.pos.x, y: seen.actor.pos.y, z: Math.round(seen.actor.pos.z) };
    ai.lastSeenAt = { x: seen.actor.pos.x, y: seen.actor.pos.y, z: Math.round(seen.actor.pos.z) };
    ai.lastSeenTick = ctx.state.tick;
    ai.loiterTimer = 0;
    ai.lostTimer = 0;
    const newTarget = ai.targetId !== seen.actor.id;
    ai.targetId = seen.actor.id;
    if (ai.mode === 'DORMANT' || ai.mode === 'WANDER' || ai.mode === 'INVESTIGATE_SOUND') {
      const def = ZOMBIES[z.type];
      if (def.screamRadius > 0 && ai.screamCooldown <= 0) {
        ai.mode = 'SCREAM';
        ai.timer = def.screamPause;
      } else {
        ai.mode = 'PURSUE';
      }
      ai.needsPath = true;
    } else if (newTarget) ai.needsPath = true;
    return;
  }
  if (ai.mode === 'PURSUE' || ai.mode === 'ATTACK') {
    // Before giving up, follow scent trail if nearby
    const scent = findScentNear(ctx.state, z.actor.pos.x, z.actor.pos.y, viewLevel(z.actor));
    if (scent) {
      ai.target = { x: scent.x, y: scent.y, z: scent.z };
      ai.lostTimer = 0;
      ai.needsPath = true;
      return;
    }

    ai.lostTimer += SENSE_INTERVAL;
    const target = findHuman(ctx.state, ai.targetId);
    if (!target || target.actor.dead || ai.lostTimer > LOSE_TARGET_AFTER) {
      const t = ai.target;
      ai.targetId = -1;
      if (t) investigate(z, t.x, t.y, t.z, 0.5);
      else ai.mode = 'WANDER';
    }
  }
}

function tickTimers(ctx: SimContext, z: ZombieState, dt: number): void {
  if (z.attackCooldown > 0) z.attackCooldown -= dt;
  if (z.ai.screamCooldown > 0) z.ai.screamCooldown -= dt;
  if (z.shoveDecay > 0) {
    z.shoveDecay -= dt;
    if (z.shoveDecay <= 0) z.shoveHits = 0;
  }
  const a = z.actor;
  if (Math.abs(a.push.x) + Math.abs(a.push.y) > 0.02) {
    moveActor(ctx.state.world, a, a.push.x * dt, a.push.y * dt);
    const k = Math.exp(-8 * dt);
    a.push.x *= k;
    a.push.y *= k;
  } else {
    a.push.x = 0;
    a.push.y = 0;
  }
}
