import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, Human, PlayerState, ZombieState } from '../game_state';
import { furnitureDef } from '../../data/furniture_registry';
import { tileWalkable } from '../world/tile_flags';
import { viewLevel } from './actor';
import { frontTile } from './carpentry';
import { zombieCanSee, hearsSound } from '../ai/perception';
import { dist } from '../../core/vec';

/**
 * Hiding: Sneak + F on a wardrobe, locker or bed tucks the player inside / underneath. While
 * hidden the player cannot move, zombies that did not watch them go in cannot see them at all
 * (noise still carries: a panicked gasp or a whistle gives the spot away), and zombies that saw
 * them go in smash the furniture open. F or any movement climbs back out.
 */

const HIDE_IN = new Set(['WARDROBE', 'LOCKER']);
const HIDE_UNDER = new Set(['BED', 'HOSPITAL_BED', 'BUNK_BED']);
export const HIDE_REACH = 1.4;
/** Zombies this close to the hiding spot that hear the hider's own noise find them. */
export const GIVE_AWAY_RANGE = 3;
const BASH_REACH = 2.3;

export function isHideSpot(furnitureId: number): boolean {
  const k = furnitureDef(furnitureId)?.key ?? '';
  return HIDE_IN.has(k) || HIDE_UNDER.has(k);
}

export interface HideSpot { x: number; y: number; z: number; label: string; }

/** Wardrobe / locker / bed directly in front of the player, in reach. */
export function hideSpotInFront(state: GameState, p: PlayerState): HideSpot | null {
  const t = frontTile(p);
  const fid = state.world.get('furnitureId', t.x, t.y, t.z);
  if (!isHideSpot(fid)) return null;
  if (dist(p.actor.pos.x, p.actor.pos.y, t.x + 0.5, t.y + 0.5) > HIDE_REACH) return null;
  const d = furnitureDef(fid);
  const name = (d?.name ?? 'furniture').toLowerCase();
  return { ...t, label: HIDE_UNDER.has(d?.key ?? '') ? `Hide under the ${name}` : `Hide in the ${name}` };
}

export function tryHide(ctx: SimContext, p: PlayerState): boolean {
  if (p.hiding) return false;
  if (p.carrying) { message(ctx, 'Put the furniture down first.', 'warn'); return false; }
  if (p.inVehicleId !== null || p.sleeping) return false;
  const spot = hideSpotInFront(ctx.state, p);
  if (!spot) { message(ctx, 'Nothing to hide in here.', 'info'); return false; }
  const seenBy = ctx.state.zombies
    .filter((z) => !z.actor.dead && z.ai.mode !== 'DORMANT' && zombieCanSee(ctx.state, z, p))
    .map((z) => z.actor.id);
  const a = p.actor;
  p.hiding = { x: spot.x, y: spot.y, z: spot.z, from: { x: a.pos.x, y: a.pos.y }, seenBy, gasp: 2 };
  p.action = null;
  // The body stays where it stood (it is not drawn): pursuers path there, beside the furniture.
  a.vel = { x: 0, y: 0 };
  a.stance = 'SNEAK';
  emitSound(ctx, a.pos, 'DOOR', a.id, 2);
  if (seenBy.length > 0) message(ctx, `You squeeze in… but ${seenBy.length === 1 ? 'one of them' : `${seenBy.length} of them`} saw you!`, 'danger');
  else message(ctx, 'You hide and hold your breath. Stay calm — noise gives you away.', 'good');
  return true;
}

export function leaveHiding(ctx: SimContext, p: PlayerState, text = 'You climb out of your hiding spot.'): void {
  const h = p.hiding;
  if (!h) return;
  p.hiding = null;
  const a = p.actor;
  if (tileWalkable(ctx.state.world, Math.floor(h.from.x), Math.floor(h.from.y), h.z)) {
    a.pos.x = h.from.x;
    a.pos.y = h.from.y;
  }
  a.stance = 'STAND';
  // Whoever was breaking the furniture open goes for the player instead.
  for (const z of ctx.state.zombies) {
    const t = z.ai.bashTile;
    if (z.ai.mode === 'BASH' && t && t.x === h.x && t.y === h.y && t.z === h.z) {
      z.ai.bashTile = null;
      z.ai.mode = 'PURSUE';
      z.ai.targetId = a.id;
      z.ai.needsPath = true;
    }
  }
  message(ctx, text);
}

/**
 * Player-controller hook while hidden: F climbs out (consumes the press), movement climbs out
 * and walks on, anything else keeps the player still. Returns true when the tick is used up.
 */
export function holdHidden(ctx: SimContext, p: PlayerState, moving: boolean, interact: boolean): boolean {
  if (!p.hiding) return false;
  if (interact) { leaveHiding(ctx, p); return true; }
  if (moving) { leaveHiding(ctx, p); return false; }
  p.actor.vel = { x: 0, y: 0 };
  p.actor.stance = 'SNEAK';
  return true;
}

/** The hiding spot was smashed, and panic makes the hider gasp. */
export function updateHiding(ctx: SimContext, dt: number): void {
  const p = ctx.state.player;
  const h = p.hiding;
  if (!h) return;
  if (p.actor.dead) { p.hiding = null; return; }
  if (!isHideSpot(ctx.state.world.get('furnitureId', h.x, h.y, h.z))) {
    p.hiding = null;
    p.actor.stance = 'STAND';
    message(ctx, 'Your hiding spot is torn apart!', 'danger');
    return;
  }
  if (p.vitals.panic < 50) return;
  h.gasp -= dt;
  if (h.gasp > 0) return;
  h.gasp = 2;
  if (ctx.state.rng.chance(0.3)) {
    emitSound(ctx, p.actor.pos, 'WHISPER', p.actor.id, 3);
    message(ctx, 'You gasp for breath…', 'warn');
  }
}

/** Noise made by the hidden player reveals them to zombies right beside the spot; wounds drag them out. */
export function attachHidingHooks(ctx: SimContext): void {
  ctx.bus.on('SOUND_EMITTED', (s) => {
    const p = ctx.state.player;
    const h = p.hiding;
    if (!h || s.sourceId !== p.actor.id) return;
    for (const z of ctx.state.zombies) {
      if (z.actor.dead || h.seenBy.includes(z.actor.id) || viewLevel(z.actor) !== h.z) continue;
      if (dist(z.actor.pos.x, z.actor.pos.y, h.x + 0.5, h.y + 0.5) > GIVE_AWAY_RANGE || !hearsSound(ctx.state, z, s)) continue;
      h.seenBy.push(z.actor.id);
      z.ai.targetId = p.actor.id;
      z.ai.mode = z.ai.mode === 'PRONE' ? 'PRONE' : 'PURSUE';
      z.ai.resumeMode = 'PURSUE';
      z.ai.needsPath = true;
    }
  });
  ctx.bus.on('WOUND_INFLICTED', (e) => {
    const p = ctx.state.player;
    if (p.hiding && e.victimId === p.actor.id) leaveHiding(ctx, p, 'You are dragged out of your hiding spot!');
  });
}

/** Perception hook: zombies that did not see the player hide cannot see them. */
export function hiddenFrom(state: GameState, z: ZombieState, target: Human): boolean {
  const p = state.player;
  return target === p && !!p.hiding && !p.hiding.seenBy.includes(z.actor.id);
}

/**
 * Zombie-modes hook (PURSUE / ATTACK) for a hidden target: zombies that saw the player go in
 * smash the furniture open; the rest lose them and search the spot they last saw them.
 */
export function redirectHidden(ctx: SimContext, z: ZombieState): boolean {
  const p = ctx.state.player;
  const h = p.hiding;
  const ai = z.ai;
  if (!h || ai.targetId !== p.actor.id) return false;
  if (!h.seenBy.includes(z.actor.id)) {
    ai.targetId = -1;
    ai.mode = 'INVESTIGATE_SOUND';
    ai.target = ai.lastSeenAt ? { ...ai.lastSeenAt } : { x: h.from.x, y: h.from.y, z: h.z };
    ai.heardIntensity = 0.3;
    ai.needsPath = true;
    ai.timer = 0;
    return true;
  }
  if (viewLevel(z.actor) === h.z && dist(z.actor.pos.x, z.actor.pos.y, h.x + 0.5, h.y + 0.5) <= BASH_REACH) {
    ai.bashTile = { x: h.x, y: h.y, z: h.z };
    ai.bash = null;
    ai.resumeMode = 'PURSUE';
    ai.mode = 'BASH';
    ai.timer = 0.4;
    z.actor.vel = { x: 0, y: 0 };
    return true;
  }
  if (ai.mode === 'ATTACK') { ai.mode = 'PURSUE'; return true; }
  return false;
}
