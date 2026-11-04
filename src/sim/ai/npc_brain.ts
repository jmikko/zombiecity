import type { SimContext } from '../context';
import { message } from '../context';
import type { Human, NpcMode, NpcState, ZombieState } from '../game_state';
import { raiderTargets, alertGang } from './npc_companion';
import { updateCompanion } from './companion_orders';
import { siegeThink, SIEGE_GROUP } from './raider_siege';
import { viewLevel, faceToward, isProne } from '../entities/actor';
import { isBleeding, REGION_ORDER, region, effectiveBleed } from '../entities/body_health';
import { walkHuman } from '../entities/player_controller';
import { startMedical, updateAction } from '../entities/actions';
import { countOf } from '../entities/inventory';
import { updateCombat, startMeleeSwing, shoveOrStomp, meleeProfile } from '../combat/combat_resolver';
import { fireWeapon } from '../combat/firearms';
import { lineOfSight } from '../world/raycast';
import { toggleOpening } from '../world/construction';
import { findPath, nearestNode, HUMAN_PATH } from './pathfinder';
import { followPath, type PathFollower } from './steering';
import { weaponOf } from '../../data/items_registry';
import { dist, normalize } from '../../core/vec';
import type { Stance } from '../../core/types';

/**
 * Rare human survivors. They share Actor/BodyHealth/CombatResolver with the
 * player: fight nearby zombies, flee when more than 3 are within 5 tiles,
 * bandage themselves when safe, trade (non-hostile), or hunt the player (raiders).
 */
export const FLEE_COUNT = 3;
export const FLEE_RADIUS = 5;
export const FIGHT_RADIUS = 2.2;
export const ENGAGE_RADIUS = 6;
export const NPC_SIGHT = 12;

function setMode(ctx: SimContext, n: NpcState, mode: NpcMode): void {
  if (n.brain.mode === mode) return;
  n.brain.mode = mode;
  n.brain.path = [];
  n.brain.pathIdx = 0;
  n.brain.goal = null;
  ctx.bus.emit('NPC_STATE', { npcId: n.actor.id, mode });
  if (mode === 'FLEE') message(ctx, `${n.name} shouts "Too many of them!" and runs.`, 'warn');
}

function threatsNear(ctx: SimContext, n: NpcState, radius: number): ZombieState[] {
  const a = n.actor;
  const lvl = viewLevel(a);
  return ctx.state.zombies.filter((z) => !z.actor.dead && viewLevel(z.actor) === lvl &&
    dist(a.pos.x, a.pos.y, z.actor.pos.x, z.actor.pos.y) <= radius &&
    lineOfSight(ctx.state.world, a.pos.x, a.pos.y, z.actor.pos.x, z.actor.pos.y, lvl));
}

/** Path toward a goal and walk it, opening closed doors on the way. */
function goTo(ctx: SimContext, n: NpcState, gx: number, gy: number, gz: number, stance: Stance, dt: number): boolean {
  const b = n.brain;
  const a = n.actor;
  b.repathTimer -= dt;
  if (!b.goal || b.goal.x !== gx || b.goal.y !== gy || b.goal.z !== gz || b.repathTimer <= 0 || b.path.length === 0) {
    const goal = nearestNode(ctx.state.world, gx, gy, gz);
    b.goal = { x: gx, y: gy, z: gz };
    b.repathTimer = 1.5;
    b.path = goal ? findPath(ctx.state.world, Math.floor(a.pos.x), Math.floor(a.pos.y), a.level, goal[0], goal[1], goal[2], HUMAN_PATH) ?? [] : [];
    b.pathIdx = 0;
  }
  if (b.path.length === 0) return true;
  const f: PathFollower = b;
  const r = followPath(ctx.state.world, a, f, 0, dt);
  if (r.status === 'BLOCKED' && r.edge) { toggleOpening(ctx.state.world, r.edge); return false; }
  if (r.status === 'ARRIVED') { b.path = []; return true; }
  walkHuman(ctx, n, a.facing.x, a.facing.y, stance, dt);
  a.stance = stance;
  return false;
}

function tryHeal(ctx: SimContext, n: NpcState): boolean {
  if (n.action || !isBleeding(n.body) || countOf(n.inventory.items, 'Bandage') < 1) return false;
  const target = REGION_ORDER.find((id) => region(n.body, id).wounds.some((w) => effectiveBleed(w) > 0 && !w.isBandaged));
  return target ? startMedical(ctx, n, 'BANDAGE', target) : false;
}

function fight(ctx: SimContext, n: NpcState, z: ZombieState, dt: number): void {
  const a = n.actor;
  faceToward(a, z.actor.pos.x, z.actor.pos.y);
  const d = dist(a.pos.x, a.pos.y, z.actor.pos.x, z.actor.pos.y);
  const reach = meleeProfile(n.equipped).range + z.actor.radius;
  if (isProne(z.actor) && d <= 1.0) { shoveOrStomp(ctx, n); return; }
  if (d <= 0.75 && n.combat.cooldown > 0.2 && n.combat.shoveCooldown <= 0) { shoveOrStomp(ctx, n); return; }
  if (d <= reach * 0.9) startMeleeSwing(ctx, n);
  else walkHuman(ctx, n, z.actor.pos.x - a.pos.x, z.actor.pos.y - a.pos.y, 'WALK', dt);
}

function hunt(ctx: SimContext, n: NpcState, dt: number): boolean {
  const a = n.actor;
  const lvl = viewLevel(a);
  let p: Human | null = null;
  let d = Infinity;
  for (const t of raiderTargets(ctx.state)) {
    if (viewLevel(t.actor) !== lvl) continue;
    const td = dist(a.pos.x, a.pos.y, t.actor.pos.x, t.actor.pos.y);
    if (td >= d || td > NPC_SIGHT) continue;
    if (!lineOfSight(ctx.state.world, a.pos.x, a.pos.y, t.actor.pos.x, t.actor.pos.y, lvl)) continue;
    p = t;
    d = td;
  }
  if (!p) return false;
  if (n.brain.mode !== 'HOSTILE') alertGang(ctx, n, { x: p.actor.pos.x, y: p.actor.pos.y, z: viewLevel(p.actor) });
  n.alert = null;
  setMode(ctx, n, 'HOSTILE');
  faceToward(a, p.actor.pos.x, p.actor.pos.y);
  const w = weaponOf(n.equipped);
  if (w.kind === 'FIREARM' && n.loadedAmmo > 0 && d > 2.5) {
    a.stance = 'AIM_STANCE';
    n.combat.aimTime += dt;
    if (n.combat.aimTime > 0.8) fireWeapon(ctx, n, true);
    return true;
  }
  if (w.kind === 'FIREARM' && n.loadedAmmo <= 0) {
    const melee = n.inventory.items.find((s) => weaponOf(s.itemId).kind !== 'FIREARM' && weaponOf(s.itemId).kind !== 'UNARMED');
    n.equipped = melee ? melee.itemId : null;
  }
  n.combat.aimTime = 0;
  if (d <= weaponOf(n.equipped).range + 0.25) startMeleeSwing(ctx, n);
  else walkHuman(ctx, n, p.actor.pos.x - a.pos.x, p.actor.pos.y - a.pos.y, 'WALK', dt);
  return true;
}

function think(ctx: SimContext, n: NpcState, dt: number): void {
  const a = n.actor;
  const b = n.brain;
  a.vel = { x: 0, y: 0 };
  a.stance = 'STAND';
  const close = threatsNear(ctx, n, FLEE_RADIUS);
  if (b.mode === 'TRADE') {
    const p = ctx.state.player.actor;
    if (close.length > 0 || dist(a.pos.x, a.pos.y, p.pos.x, p.pos.y) > 4) setMode(ctx, n, 'GUARD');
    else { faceToward(a, p.pos.x, p.pos.y); return; }
  }
  const keepFleeing = b.mode === 'FLEE' && (b.timer > 0 || threatsNear(ctx, n, FLEE_RADIUS + 3).length > 2);
  if (b.mode === 'FLEE' && !keepFleeing) n.home = { ...a.pos, z: a.level };   // don't walk back into the horde
  if (close.length > FLEE_COUNT || keepFleeing) {
    if (b.mode !== 'FLEE') b.timer = 0;
    setMode(ctx, n, 'FLEE');
    if (!b.goal || b.timer <= 0) {
      let cx = 0;
      let cy = 0;
      for (const z of close) { cx += z.actor.pos.x; cy += z.actor.pos.y; }
      const away = normalize(a.pos.x - cx / close.length, a.pos.y - cy / close.length);
      b.timer = 4;
      b.goal = null;
      b.path = [];
      const w = ctx.state.world;
      const gx = Math.max(1, Math.min(w.width - 2, Math.floor(a.pos.x + away.x * 10)));
      const gy = Math.max(1, Math.min(w.height - 2, Math.floor(a.pos.y + away.y * 10)));
      b.goal = { x: gx, y: gy, z: a.level };
      b.fleeDir = away;
    }
    b.timer -= dt;
    const g = b.goal as { x: number; y: number; z: number };
    // No route (cornered / goal unreachable): just run directly away.
    if (goTo(ctx, n, g.x, g.y, g.z, 'SPRINT', dt) && b.path.length === 0) walkHuman(ctx, n, b.fleeDir.x, b.fleeDir.y, 'SPRINT', dt);
    return;
  }
  const near = threatsNear(ctx, n, ENGAGE_RADIUS).sort((p, q) =>
    dist(a.pos.x, a.pos.y, p.actor.pos.x, p.actor.pos.y) - dist(a.pos.x, a.pos.y, q.actor.pos.x, q.actor.pos.y));
  if (near.length === 0 && tryHeal(ctx, n)) { setMode(ctx, n, 'HEAL'); return; }
  if (n.action) return;
  const nearest = near[0];
  if (nearest && (dist(a.pos.x, a.pos.y, nearest.actor.pos.x, nearest.actor.pos.y) <= FIGHT_RADIUS || near.length <= 2)) {
    setMode(ctx, n, 'FIGHT');
    fight(ctx, n, nearest, dt);
    return;
  }
  if (n.hostile && hunt(ctx, n, dt)) return;
  if (n.companion && (n.order === 'FOLLOW' || n.order === 'CARRY') && followPlayer(ctx, n, dt)) return;
  if (n.companion && n.order === 'GUARD_AREA' && n.guardPoint) {
    const d = dist(a.pos.x, a.pos.y, n.guardPoint.x, n.guardPoint.y);
    if (d > 6 || viewLevel(a) !== n.guardPoint.z) {
      goTo(ctx, n, Math.floor(n.guardPoint.x), Math.floor(n.guardPoint.y), n.guardPoint.z, 'WALK', dt);
      return;
    }
  }
  const crate = n.companion && n.order === 'LOOT_BUILDING' ? ctx.state.containers.find((c) => c.id === n.targetCrateId) : undefined;
  if (crate && n.inventory.items.length > 0 && dist(a.pos.x, a.pos.y, crate.x + 0.5, crate.y + 0.5) > 2) {
    goTo(ctx, n, crate.x, crate.y, crate.z, 'WALK', dt);   // stashing: carry the pack to the crate
    return;
  }
  if (n.groupId === SIEGE_GROUP && siegeThink(ctx, n, dt)) return;   // raider war party at your base
  if (n.hostile && n.alert) {
    // A gang member reported the player: go and look.
    setMode(ctx, n, 'PATROL');
    if (goTo(ctx, n, Math.floor(n.alert.x), Math.floor(n.alert.y), n.alert.z, 'WALK', dt) ||
        dist(a.pos.x, a.pos.y, n.alert.x, n.alert.y) < 1.5) n.alert = null;
    return;
  }
  setMode(ctx, n, 'GUARD');
  if (dist(a.pos.x, a.pos.y, n.home.x, n.home.y) > 2 || viewLevel(a) !== n.home.z) {
    goTo(ctx, n, Math.floor(n.home.x), Math.floor(n.home.y), n.home.z, 'WALK', dt);
  } else {
    b.timer -= dt;
    if (b.timer <= 0) {
      b.timer = ctx.state.rng.range(2, 5);
      const ang = ctx.state.rng.range(0, Math.PI * 2);
      a.facing = { x: Math.cos(ang), y: Math.sin(ang) };
    }
  }
}

/** Companions trail the player (sprinting to catch up) and idle nearby. */
function followPlayer(ctx: SimContext, n: NpcState, dt: number): boolean {
  const p = ctx.state.player.actor;
  const a = n.actor;
  if (p.dead) return false;
  setMode(ctx, n, 'FOLLOW');
  const d = dist(a.pos.x, a.pos.y, p.pos.x, p.pos.y);
  if (viewLevel(a) === viewLevel(p) && d <= 2.5) {
    faceToward(a, a.pos.x + p.facing.x, a.pos.y + p.facing.y);
    return true;
  }
  goTo(ctx, n, Math.floor(p.pos.x), Math.floor(p.pos.y), viewLevel(p), d > 8 ? 'SPRINT' : 'WALK', dt);
  return true;
}

export function updateNpcs(ctx: SimContext, dt: number): void {
  for (const n of ctx.state.npcs) {
    if (n.actor.dead) continue;
    updateCombat(ctx, n, dt, n.hostile);
    think(ctx, n, dt);
    updateAction(ctx, n, dt);
    updateCompanion(ctx, n, dt, 1);
  }
}
