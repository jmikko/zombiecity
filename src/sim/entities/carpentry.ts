import type { Vec3 } from '../../core/types';
import { TileFlags } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, PlayerState } from '../game_state';
import { allocId } from '../game_state';
import { viewLevel } from './actor';
import { countOf, removeItem } from './inventory';
import { startAction } from './actions';
import { skillLevel } from './skills_tracker';
import { tileWalkable } from '../world/tile_flags';
import { placeFurniture, removeFurniture } from '../world/world_builder';
import { furnitureByKey, furnitureDef } from '../../data/furniture_registry';
import { angleTo } from '../../core/vec';

/** Crate building, lifting / placing furniture, and furniture that zombies smash. */

export const CRATE_PLANKS = 3;
export const CRATE_NAILS = 4;
export const CRATE_BUILD_TIME = 3.0;
export const FURNITURE_HP = 40;
/** How far (tiles, from the actor to the target's centre) a clicked placement may be. */
export const PLACE_REACH = 2.5;
/** Hauling furniture: slow, no sprinting, hands full. */
export const CARRY_SPEED_MULT = 0.55;

const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** Indoor furniture can be lifted and smashed; trees, bushes and wrecks cannot. */
export function isMovable(furnitureId: number): boolean {
  const d = furnitureDef(furnitureId);
  return !!d && !d.outdoor && !d.fixed;
}

/** The tile directly in front of the actor. */
export function frontTile(p: PlayerState): Vec3 {
  const a = p.actor;
  const own = { x: Math.floor(a.pos.x), y: Math.floor(a.pos.y) };
  for (const reach of [0.9, 1.3]) {
    const x = Math.floor(a.pos.x + a.facing.x * reach);
    const y = Math.floor(a.pos.y + a.facing.y * reach);
    if (x !== own.x || y !== own.y) return { x, y, z: viewLevel(a) };
  }
  return { x: own.x, y: own.y, z: viewLevel(a) };
}

/** Free floor that furniture may be put on (no stairs, objects, containers or bodies in the way). */
export function canPlaceAt(state: GameState, t: Vec3): boolean {
  const w = state.world;
  if (!tileWalkable(w, t.x, t.y, t.z)) return false;
  if (w.has(t.x, t.y, t.z, TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN | TileFlags.BLOCKS_MOVEMENT)) return false;
  if (!w.has(t.x, t.y, t.z, TileFlags.SOLID_FLOOR)) return false;
  if (state.containers.some((c) => c.x === t.x && c.y === t.y && c.z === t.z)) return false;
  const actors = [state.player.actor, ...state.npcs.map((n) => n.actor), ...state.zombies.map((z) => z.actor)];
  return !actors.some((a) => !a.dead && viewLevel(a) === t.z &&
    a.pos.x + a.radius > t.x && a.pos.x - a.radius < t.x + 1 && a.pos.y + a.radius > t.y && a.pos.y - a.radius < t.y + 1);
}

export function startBuildCrate(ctx: SimContext, p: PlayerState, at?: Vec3): boolean {
  const items = p.inventory.items;
  const tile = at ?? frontTile(p);
  const why = countOf(items, 'Hammer') < 1 ? 'You need a Hammer.'
    : countOf(items, 'WoodenPlank') < CRATE_PLANKS ? `You need ${CRATE_PLANKS} Wooden Planks.`
    : countOf(items, 'Nails') < CRATE_NAILS ? `You need ${CRATE_NAILS} Nails.`
    : p.carrying ? 'Your hands are full.'
    : !canPlaceAt(ctx.state, tile) ? 'No free floor there.' : null;
  if (why) { message(ctx, why, 'warn'); return false; }
  const time = CRATE_BUILD_TIME * (1 - 0.06 * skillLevel(p.skills, 'Carpentry'));
  startAction(p, { kind: 'BUILD', duration: time, tile });
  return true;
}

export function finishBuildCrate(ctx: SimContext, p: PlayerState, t: Vec3): void {
  const items = p.inventory.items;
  if (!canPlaceAt(ctx.state, t) || countOf(items, 'WoodenPlank') < CRATE_PLANKS || countOf(items, 'Nails') < CRATE_NAILS) {
    message(ctx, 'The crate could not be finished here.', 'warn');
    return;
  }
  removeItem(items, 'WoodenPlank', CRATE_PLANKS);
  removeItem(items, 'Nails', CRATE_NAILS);
  placeFurniture(ctx.state.world, t.x, t.y, t.z, furnitureByKey('CRATE').id);
  ctx.state.containers.push({ id: allocId(ctx.state), x: t.x, y: t.y, z: t.z, name: 'Crate', items: [], searched: true });
  emitSound(ctx, { x: t.x + 0.5, y: t.y + 0.5, z: t.z }, 'HAMMERING', p.actor.id);
  ctx.bus.emit('CRATE_BUILT', { actorId: p.actor.id, ...t });
  ctx.bus.emit('FURNITURE_CHANGED', { ...t, kind: 'BUILT' });
  message(ctx, 'You build a sturdy crate.', 'good');
}

/** Movable furniture the actor is facing within reach, if any. */
export function liftableInFront(state: GameState, p: PlayerState): Vec3 | null {
  const a = p.actor;
  const z = viewLevel(a);
  let best: { t: Vec3; score: number } | null = null;
  for (let y = Math.floor(a.pos.y) - 1; y <= Math.floor(a.pos.y) + 1; y++) {
    for (let x = Math.floor(a.pos.x) - 1; x <= Math.floor(a.pos.x) + 1; x++) {
      if (!isMovable(state.world.get('furnitureId', x, y, z))) continue;
      const ang = angleTo(a.facing, x + 0.5 - a.pos.x, y + 0.5 - a.pos.y);
      if (ang > Math.PI / 3) continue;
      const score = Math.hypot(x + 0.5 - a.pos.x, y + 0.5 - a.pos.y) + ang;
      if (!best || score < best.score) best = { t: { x, y, z }, score };
    }
  }
  return best?.t ?? null;
}

/** Put the carried furniture down on tile t (contents included). */
export function placeCarried(ctx: SimContext, p: PlayerState, t: Vec3): boolean {
  const s = ctx.state;
  if (!p.carrying) return false;
  if (!canPlaceAt(s, t)) { message(ctx, 'No free floor there to put it down.', 'warn'); return false; }
  placeFurniture(s.world, t.x, t.y, t.z, p.carrying.furnitureId);
  const c = p.carrying.container;
  if (c) s.containers.push({ ...c, x: t.x, y: t.y, z: t.z });
  p.carrying = null;
  emitSound(ctx, p.actor.pos, 'FURNITURE', p.actor.id);
  ctx.bus.emit('FURNITURE_CHANGED', { ...t, kind: 'PLACED' });
  return true;
}

/** The tile under the cursor when it is within reach on the actor's storey, else the tile in front. */
export function targetTile(p: PlayerState, aim: { x: number; y: number } | null): Vec3 {
  const a = p.actor;
  if (aim) {
    const t = { x: Math.floor(aim.x), y: Math.floor(aim.y), z: viewLevel(a) };
    if (Math.hypot(t.x + 0.5 - a.pos.x, t.y + 0.5 - a.pos.y) <= PLACE_REACH) return t;
  }
  return frontTile(p);
}

/** G: lift the furniture in front, or put down what is being carried (on the cursor tile when in reach). */
export function grabOrPlace(ctx: SimContext, p: PlayerState, aim: { x: number; y: number } | null = null): void {
  const s = ctx.state;
  if (p.carrying) { placeCarried(ctx, p, targetTile(p, aim)); return; }
  if (p.action) return;
  const t = liftableInFront(s, p);
  if (!t) { message(ctx, 'Nothing movable in front of you.', 'info'); return; }
  const furnitureId = s.world.get('furnitureId', t.x, t.y, t.z);
  const idx = s.containers.findIndex((c) => c.x === t.x && c.y === t.y && c.z === t.z);
  const container = idx >= 0 ? (s.containers.splice(idx, 1)[0] ?? null) : null;
  removeFurniture(s.world, t.x, t.y, t.z);
  delete s.furnitureHp[key(t.x, t.y, t.z)];
  p.carrying = { furnitureId, container };
  emitSound(ctx, p.actor.pos, 'FURNITURE', p.actor.id);
  ctx.bus.emit('FURNITURE_CHANGED', { ...t, kind: 'MOVED' });
  message(ctx, `You lift the ${furnitureDef(furnitureId)?.name.toLowerCase()}. G to put it down.`);
}

/** Bash damage to furniture blocking a zombie's path. Returns true when it breaks. */
export function damageFurniture(ctx: SimContext, x: number, y: number, z: number, amount: number): boolean {
  const s = ctx.state;
  if (!isMovable(s.world.get('furnitureId', x, y, z))) return false;
  const k = key(x, y, z);
  const hp = (s.furnitureHp[k] ?? FURNITURE_HP) - amount;
  if (hp > 0) { s.furnitureHp[k] = hp; return false; }
  delete s.furnitureHp[k];
  removeFurniture(s.world, x, y, z);
  const c = s.containers.find((it) => it.x === x && it.y === y && it.z === z);
  if (c) c.name = `Wreckage (${c.name})`;
  ctx.bus.emit('FURNITURE_CHANGED', { x, y, z, kind: 'BROKEN' });
  return true;
}
