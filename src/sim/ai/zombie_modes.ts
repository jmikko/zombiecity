import type { SimContext } from '../context';
import { emitSound } from '../context';
import type { ZombieState } from '../game_state';
import { findHuman } from '../game_state';
import { ZOMBIES } from '../../data/zombies_registry';
import { viewLevel, faceToward } from '../entities/actor';
import { moveActor } from '../entities/movement';
import { lineOfSight, lineWalkable } from '../world/raycast';
import { damageEdge } from '../world/construction';
import { edgeBlocksMovement } from '../world/tile_flags';
import { zombieWoundsHuman } from '../combat/damage';
import { findPath, nearestNode, ZOMBIE_PATH } from './pathfinder';
import { followPath, steerToward } from './steering';
import { dist, normalize } from '../../core/vec';
import { TileFlags } from '../../core/types';
import { damageFurniture, isMovable } from '../entities/carpentry';
import { sampleCachedHordeFlow } from './flow_field';
import { redirectHidden } from '../entities/hiding';

/** Per-mode behaviour for zombies (called every tick by zombie_fsm). */

export const ATTACK_WINDUP = 0.45;
export const ATTACK_HIT_CHANCE = 0.7;
export const BASH_DAMAGE = 2;
const LINGER_TIME = 4;
const REPATH_INTERVAL = 0.8;

type Spend = () => boolean;

export function attackReach(z: ZombieState): number {
  return ZOMBIES[z.type].attackRange + 0.15;
}

function planPath(ctx: SimContext, z: ZombieState, spend: Spend): void {
  const ai = z.ai;
  if (!ai.target || !spend()) return;
  const a = z.actor;
  const goal = nearestNode(ctx.state.world, Math.floor(ai.target.x), Math.floor(ai.target.y), ai.target.z);
  ai.needsPath = false;
  ai.repathTimer = REPATH_INTERVAL;
  if (!goal) { ai.path = []; return; }
  const p = findPath(ctx.state.world, Math.floor(a.pos.x), Math.floor(a.pos.y), a.level, goal[0], goal[1], goal[2], ZOMBIE_PATH);
  ai.path = p ?? [];
  ai.pathIdx = 0;
}

/** Move toward ai.target via path; switches to BASH when a closed edge blocks. Returns arrived. */
function travel(ctx: SimContext, z: ZombieState, speed: number, dt: number, spend: Spend): boolean {
  const ai = z.ai;
  const a = z.actor;
  const t = ai.target;
  if (!t) return true;
  const world = ctx.state.world;
  if (viewLevel(a) === t.z && a.stairRun < 0 && dist(a.pos.x, a.pos.y, t.x, t.y) < 12 &&
      lineWalkable(world, a.pos.x, a.pos.y, t.x, t.y, a.level)) {
    if (dist(a.pos.x, a.pos.y, t.x, t.y) < 0.4) return true;
    steerToward(world, a, t.x, t.y, speed, dt);
    return false;
  }
  if (ai.mode === 'PURSUE') {
    const fv = sampleCachedHordeFlow(a.pos.x, a.pos.y, a.level);
    if (fv) {
      steerToward(world, a, a.pos.x + fv.x, a.pos.y + fv.y, speed, dt);
      return dist(a.pos.x, a.pos.y, t.x, t.y) < 0.6;
    }
  }
  ai.repathTimer -= dt;
  if (ai.needsPath || (ai.repathTimer <= 0 && ai.mode === 'PURSUE')) planPath(ctx, z, spend);
  if (ai.path.length === 0) {
    steerToward(world, a, t.x, t.y, speed * 0.6, dt);
    return dist(a.pos.x, a.pos.y, t.x, t.y) < 0.6;
  }
  const r = followPath(world, a, ai, speed, dt);
  if (r.status === 'BLOCKED' && r.tile) {
    ai.bashTile = r.tile;
    ai.bash = null;
    ai.resumeMode = ai.mode;
    ai.mode = 'BASH';
    ai.timer = 0.4;
    return false;
  }
  if (r.status === 'BLOCKED' && r.edge) {
    ai.bash = r.edge;
    ai.bashTile = null;
    ai.resumeMode = ai.mode;
    ai.mode = 'BASH';
    ai.timer = 0.4;
    return false;
  }
  if (r.status === 'ARRIVED') {
    ai.path = [];
    return dist(a.pos.x, a.pos.y, t.x, t.y) < 1.5 || viewLevel(a) !== t.z ? true : (ai.needsPath = true, false);
  }
  return false;
}

function trackStuck(z: ZombieState, dt: number): void {
  const ai = z.ai;
  const a = z.actor;
  ai.stuckTimer += dt;
  if (ai.stuckTimer < 1.5) return;
  const moved = dist(a.pos.x, a.pos.y, ai.lastPos.x, ai.lastPos.y);
  ai.stuckTimer = 0;
  ai.lastPos = { x: a.pos.x, y: a.pos.y };
  if (moved < 0.25) {
    ai.needsPath = true;
    ai.wanderDir = { x: -ai.wanderDir.y, y: ai.wanderDir.x };
  }
}

function attack(ctx: SimContext, z: ZombieState, dt: number): void {
  const ai = z.ai;
  const target = findHuman(ctx.state, ai.targetId);
  const a = z.actor;
  if (!target || target.actor.dead) { ai.mode = 'WANDER'; ai.targetId = -1; return; }
  const d = dist(a.pos.x, a.pos.y, target.actor.pos.x, target.actor.pos.y);
  faceToward(a, target.actor.pos.x, target.actor.pos.y);
  a.vel = { x: 0, y: 0 };
  if (z.attackWindup > 0) {
    z.attackWindup -= dt;
    if (z.attackWindup <= 0) {
      z.attackWindup = 0;
      z.attackCooldown = ZOMBIES[z.type].attackInterval;
      const inReach = d <= attackReach(z) + 0.1 && viewLevel(a) === viewLevel(target.actor) &&
        lineOfSight(ctx.state.world, a.pos.x, a.pos.y, target.actor.pos.x, target.actor.pos.y, viewLevel(a));
      if (inReach && ctx.state.rng.chance(ATTACK_HIT_CHANCE)) zombieWoundsHuman(ctx, z, target);
    }
    return;
  }
  if (d > attackReach(z) + 0.25 || viewLevel(a) !== viewLevel(target.actor)) { ai.mode = 'PURSUE'; return; }
  if (z.attackCooldown <= 0) z.attackWindup = ATTACK_WINDUP;
}

function bashFurniture(ctx: SimContext, z: ZombieState, dt: number): void {
  const ai = z.ai;
  const t = ai.bashTile as { x: number; y: number; z: number };
  if (!ctx.state.world.has(t.x, t.y, t.z, TileFlags.BLOCKS_MOVEMENT)) {
    ai.bashTile = null;
    ai.needsPath = true;
    ai.mode = ai.resumeMode === 'BASH' ? 'WANDER' : ai.resumeMode;
    return;
  }
  z.actor.vel = { x: 0, y: 0 };
  ai.timer -= dt;
  if (ai.timer > 0) return;
  const def = ZOMBIES[z.type];
  ai.timer = def.attackInterval;
  faceToward(z.actor, t.x + 0.5, t.y + 0.5);
  emitSound(ctx, { x: t.x + 0.5, y: t.y + 0.5, z: t.z }, 'BASH', z.actor.id);
  // Outdoor obstacles (trees, wrecks) cannot be destroyed: give up and re-plan.
  if (!damageFurniture(ctx, t.x, t.y, t.z, BASH_DAMAGE * def.barricadeMult) && !isMovable(ctx.state.world.get('furnitureId', t.x, t.y, t.z))) {
    ai.bashTile = null;
    ai.mode = 'WANDER';
  }
}

function bash(ctx: SimContext, z: ZombieState, dt: number): void {
  const ai = z.ai;
  if (ai.bashTile) { bashFurniture(ctx, z, dt); return; }
  const e = ai.bash;
  const world = ctx.state.world;
  if (!e || !edgeBlocksMovement(world, e.x, e.y, e.z, e.edge)) {
    ai.bash = null;
    ai.mode = ai.resumeMode === 'BASH' ? 'WANDER' : ai.resumeMode;
    return;
  }
  z.actor.vel = { x: 0, y: 0 };
  ai.timer -= dt;
  if (ai.timer > 0) return;
  const def = ZOMBIES[z.type];
  ai.timer = def.attackInterval;
  const mx = e.edge === 'N' ? e.x + 0.5 : e.x;
  const my = e.edge === 'N' ? e.y : e.y + 0.5;
  faceToward(z.actor, mx, my);
  const result = damageEdge(world, e, BASH_DAMAGE * def.barricadeMult);
  emitSound(ctx, { x: mx, y: my, z: e.z }, 'BASH', z.actor.id);
  if (result === 'WINDOW_BROKEN') {
    emitSound(ctx, { x: mx, y: my, z: e.z }, 'WINDOW_SMASH', z.actor.id);
    ctx.bus.emit('EDGE_BROKEN', { edge: e, kind: 'WINDOW' });
  } else if (result === 'DOOR_BROKEN') ctx.bus.emit('EDGE_BROKEN', { edge: e, kind: 'DOOR' });
  else if (result === 'BARRICADE_DESTROYED') ctx.bus.emit('EDGE_BROKEN', { edge: e, kind: 'BARRICADE' });
}

function wander(ctx: SimContext, z: ZombieState, dt: number): void {
  const ai = z.ai;
  const def = ZOMBIES[z.type];
  const rng = ctx.state.rng;
  ai.timer -= dt;
  if (ai.timer <= 0) {
    if (rng.chance(0.3)) { ai.mode = 'DORMANT'; ai.timer = rng.range(8, 20); return; }
    const ang = rng.range(0, Math.PI * 2);
    ai.wanderDir = { x: Math.cos(ang), y: Math.sin(ang) };
    ai.timer = rng.range(2, 5);
  }
  const n = normalize(ai.wanderDir.x, ai.wanderDir.y);
  const a = z.actor;
  const ox = a.pos.x;
  const oy = a.pos.y;
  moveActor(ctx.state.world, a, n.x * def.wanderSpeed * dt, n.y * def.wanderSpeed * dt);
  a.vel = { x: (a.pos.x - ox) / dt, y: (a.pos.y - oy) / dt };
  if (n.x !== 0 || n.y !== 0) a.facing = n;
  trackStuck(z, dt);
}

export function runModes(ctx: SimContext, z: ZombieState, dt: number, spend: Spend): void {
  const ai = z.ai;
  const def = ZOMBIES[z.type];
  const a = z.actor;
  a.stance = def.permanentlyProne ? 'PRONE' : a.proneTimer > 0 ? 'PRONE' : 'WALK';
  switch (ai.mode) {
    case 'PRONE':
      a.vel = { x: 0, y: 0 };
      a.proneTimer -= dt;
      if (a.proneTimer <= 0) { a.proneTimer = 0; ai.mode = ai.resumeMode === 'PRONE' ? 'WANDER' : ai.resumeMode; ai.needsPath = true; }
      return;
    case 'DORMANT':
      a.vel = { x: 0, y: 0 };
      ai.timer -= dt;
      if (ai.timer <= 0) { ai.mode = 'WANDER'; ai.timer = ctx.state.rng.range(2, 5); }
      return;
    case 'WANDER':
      wander(ctx, z, dt);
      return;
    case 'SCREAM':
      a.vel = { x: 0, y: 0 };
      if (ai.target) faceToward(a, ai.target.x, ai.target.y);
      ai.timer -= dt;
      if (ai.timer <= 0) {
        ai.screamCooldown = 30;
        emitSound(ctx, a.pos, 'SHRIEK', a.id, def.screamRadius);
        ctx.bus.emit('SCREAM', { zombieId: a.id, origin: { ...a.pos } });
        ai.mode = 'PURSUE';
      }
      return;
    case 'INVESTIGATE_SOUND': {
      if (ai.timer > 0) {
        // Arrived: linger and look around.
        ai.timer -= dt;
        a.vel = { x: 0, y: 0 };
        if (ai.timer <= 0) { ai.mode = 'WANDER'; ai.timer = 3; ai.heardIntensity = 0; }
        return;
      }
      const arrived = travel(ctx, z, def.speed * (z.type === 'SPRINTER' ? 0.85 : 0.75), dt, spend);
      trackStuck(z, dt);
      if (arrived) ai.timer = LINGER_TIME;
      return;
    }
    case 'PURSUE': {
      if (redirectHidden(ctx, z)) return;
      const target = findHuman(ctx.state, ai.targetId);
      if (!target || target.actor.dead) { ai.mode = 'WANDER'; ai.targetId = -1; return; }
      if (ai.lostTimer < 0.5) {
        const tp = target.actor.pos;
        const moved = !ai.target || dist(ai.target.x, ai.target.y, tp.x, tp.y) > 1.5 || ai.target.z !== Math.round(tp.z);
        ai.target = { x: tp.x, y: tp.y, z: Math.round(tp.z) };
        if (moved) ai.needsPath = true;
      }
      const d = dist(a.pos.x, a.pos.y, target.actor.pos.x, target.actor.pos.y);
      if (d <= attackReach(z) && viewLevel(a) === viewLevel(target.actor)) { ai.mode = 'ATTACK'; return; }
      travel(ctx, z, def.speed, dt, spend);
      trackStuck(z, dt);
      return;
    }
    case 'ATTACK':
      if (redirectHidden(ctx, z)) return;
      attack(ctx, z, dt);
      return;
    case 'BASH':
      bash(ctx, z, dt);
      return;
  }
}
