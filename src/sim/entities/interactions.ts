import type { EdgeRef } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, Human } from '../game_state';
import { viewLevel } from './actor';
import { lineOfSight } from '../world/raycast';
import { nearbyOpenings, toggleOpening, canBarricade, plankCount, isBroken } from '../world/construction';
import { isEdgeOpen, isLocked } from '../world/tile_flags';
import { startForceLock } from './locks';
import { furnitureDef } from '../../data/furniture_registry';
import { startBarricade, startLoot } from './actions';
import { isBed, tryStartSleep } from './rest_and_light';
import { findVaultTarget, tryVaultFence } from './vault';
import { angleTo, clamp, dist } from '../../core/vec';
import { furnitureUse, useFurniture, type FurnitureUse } from './utilities';
import { corpseLabel, useCorpse } from './sanitation';
import { dogInteractable, interactDog } from './dog_companion';
import { applyEscapeCommand, escapeInteractable } from './escape';
import type { EscapeCommand } from './escape_types';

/** Context-sensitive E / B / T interactions. */

export const INTERACT_REACH = 1.5;
export const TALK_REACH = 2.5;

export interface Interactable {
  kind: 'CONTAINER' | 'DOOR' | 'WINDOW' | 'BED' | 'BELL' | 'FURNITURE' | 'LOW_FENCE' | 'CORPSE' | 'ESCAPE' | 'DOG';
  label: string;
  score: number;
  containerId?: number;
  edge?: EdgeRef;
  tile?: { x: number; y: number; z: number };
  use?: FurnitureUse;
  zombieId?: number;
  animalId?: number;
  escape?: EscapeCommand;
}

function containerScore(h: Human, cx: number, cy: number): number {
  const a = h.actor;
  const nx = clamp(a.pos.x, cx, cx + 1);
  const ny = clamp(a.pos.y, cy, cy + 1);
  const d = dist(a.pos.x, a.pos.y, nx, ny);
  const facing = angleTo(a.facing, cx + 0.5 - a.pos.x, cy + 0.5 - a.pos.y);
  return d + facing * 0.35;
}

/** Best E-key target in reach, preferring what the actor faces. */
export function findInteractable(state: GameState, h: Human): Interactable | null {
  const a = h.actor;
  const lvl = viewLevel(a);
  let best: Interactable | null = null;
  for (const c of state.containers) {
    if (c.z !== lvl || Math.abs(c.x + 0.5 - a.pos.x) > 2 || Math.abs(c.y + 0.5 - a.pos.y) > 2) continue;
    const nx = clamp(a.pos.x, c.x, c.x + 1);
    const ny = clamp(a.pos.y, c.y, c.y + 1);
    if (dist(a.pos.x, a.pos.y, nx, ny) > INTERACT_REACH - 0.5) continue;
    if (!lineOfSight(state.world, a.pos.x, a.pos.y, c.x + 0.5, c.y + 0.5, lvl)) continue;
    const score = containerScore(h, c.x, c.y);
    if (!best || score < best.score) {
      best = { kind: 'CONTAINER', label: `${c.searched ? 'Open' : 'Search'} ${c.name}`, score, containerId: c.id };
    }
  }
  for (let y = Math.floor(a.pos.y) - 1; y <= Math.floor(a.pos.y) + 1; y++) {
    for (let x = Math.floor(a.pos.x) - 1; x <= Math.floor(a.pos.x) + 1; x++) {
      const fid = state.world.get('furnitureId', x, y, lvl);
      const bell = furnitureDef(fid)?.key === 'BELL';
      const use = !bell && !isBed(fid) ? furnitureUse(state, h, x, y, lvl) : null;
      if (!isBed(fid) && !bell && !use) continue;
      const nx = clamp(a.pos.x, x, x + 1);
      const ny = clamp(a.pos.y, y, y + 1);
      if (dist(a.pos.x, a.pos.y, nx, ny) > INTERACT_REACH - 0.5) continue;
      const score = containerScore(h, x, y);
      if (best && score >= best.score) continue;
      best = bell ? { kind: 'BELL', label: 'Ring the bell (very loud!)', score, tile: { x, y, z: lvl } }
        : use ? { kind: 'FURNITURE', label: use.label, score, tile: { x, y, z: lvl }, use }
        : { kind: 'BED', label: 'Sleep in bed', score };
    }
  }
  for (const z of state.zombies) {
    if (!z.actor.dead || viewLevel(z.actor) !== lvl) continue;
    const d = dist(a.pos.x, a.pos.y, z.actor.pos.x, z.actor.pos.y);
    if (d > INTERACT_REACH) continue;
    const score = d + angleTo(a.facing, z.actor.pos.x - a.pos.x, z.actor.pos.y - a.pos.y) * 0.35;
    if (!best || score < best.score) best = { kind: 'CORPSE', label: corpseLabel(state, h, z), score, zombieId: z.actor.id };
  }
  for (const o of nearbyOpenings(state.world, a.pos.x, a.pos.y, lvl, INTERACT_REACH, a.facing.x, a.facing.y)) {
    const score = o.distance + 0.2;
    if (best && best.score <= score) break;
    if (isBroken(state.world, o.ref)) continue;
    const open = isEdgeOpen(state.world, o.ref.x, o.ref.y, o.ref.z, o.ref.edge);
    const planks = plankCount(state.world, o.ref);
    if (planks > 0) continue;
    const noun = o.kind === 'DOOR' ? 'door' : 'window';
    const locked = o.kind === 'DOOR' && isLocked(state.world, o.ref.x, o.ref.y, o.ref.z, o.ref.edge);
    const label = locked ? 'Force the locked door' : `${open ? 'Close' : 'Open'} ${noun}`;
    best = { kind: o.kind as 'DOOR' | 'WINDOW', label, score, edge: o.ref };
    break;
  }
  const vault = findVaultTarget(state.world, a.pos.x, a.pos.y, lvl, a.facing.x, a.facing.y);
  if (vault) {
    const score = vault.score + 0.15;
    if (!best || score < best.score) {
      best = { kind: 'LOW_FENCE', label: 'Vault fence', score, edge: vault.edge };
    }
  }
  const dog = dogInteractable(state, h);
  const dogPos = dog ? state.animals.find((an) => an.id === dog.animalId)?.actor.pos : undefined;
  // Like containers and bodies, the one you face wins (a stray beside a crate is still reachable).
  // dog.score is centre to centre (containers measure to the tile's nearest edge): drop the body
  // radius and halve the rest, so a dog you face beats a crate at your elbow.
  const dogScore = dog && dogPos ? Math.max(0, dog.score - 0.5) * 0.5 + angleTo(a.facing, dogPos.x - a.pos.x, dogPos.y - a.pos.y) * 0.35 : 0;
  if (dog && (!best || dogScore - 0.3 < best.score)) best = { kind: 'DOG', label: dog.label, score: dogScore, animalId: dog.animalId };
  return escapeInteractable(state, h, best);
}

export function interact(ctx: SimContext, h: Human): void {
  const t = findInteractable(ctx.state, h);
  if (!t) return;
  if (t.escape) { applyEscapeCommand(ctx, t.escape); return; }
  if (t.kind === 'BED') {
    if (h === ctx.state.player) tryStartSleep(ctx, ctx.state.player);
    return;
  }
  if (t.kind === 'DOG' && t.animalId !== undefined) {
    interactDog(ctx, h, t.animalId);
    return;
  }
  if (t.kind === 'LOW_FENCE') {
    tryVaultFence(ctx, h);
    return;
  }
  if (t.kind === 'FURNITURE' && t.use) {
    useFurniture(ctx, h, t.use);
    return;
  }
  if (t.kind === 'CORPSE' && t.zombieId !== undefined) {
    useCorpse(ctx, h, t.zombieId);
    return;
  }
  if (t.kind === 'BELL' && t.tile) {
    emitSound(ctx, { x: t.tile.x + 0.5, y: t.tile.y + 0.5, z: t.tile.z }, 'BELL', h.actor.id);
    message(ctx, 'BONG… BONG… The bell tolls across the whole town.', 'warn');
    return;
  }
  if (t.edge && isLocked(ctx.state.world, t.edge.x, t.edge.y, t.edge.z, t.edge.edge)) {
    startForceLock(ctx, h, t.edge);
    return;
  }
  if (t.kind === 'CONTAINER' && t.containerId !== undefined) {
    const c = ctx.state.containers.find((it) => it.id === t.containerId);
    if (!c) return;
    if (c.searched) ctx.bus.emit('CONTAINER_SEARCHED', { actorId: h.actor.id, containerId: c.id });
    else startLoot(h, c.id);
    return;
  }
  if (t.edge) {
    const result = toggleOpening(ctx.state.world, t.edge);
    if (result !== null) emitSound(ctx, h.actor.pos, 'DOOR', h.actor.id);
  }
}

/** Door / window nearest the actor's facing that a plank could go on. */
export function findBarricadeTarget(state: GameState, h: Human): EdgeRef | null {
  const a = h.actor;
  const lvl = viewLevel(a);
  const list = nearbyOpenings(state.world, a.pos.x, a.pos.y, lvl, INTERACT_REACH, a.facing.x, a.facing.y);
  return list[0]?.ref ?? null;
}

export function tryBarricade(ctx: SimContext, h: Human): boolean {
  const edge = findBarricadeTarget(ctx.state, h);
  if (!edge) {
    if (h === ctx.state.player) message(ctx, 'No door or window within reach to barricade.', 'warn');
    return false;
  }
  const check = canBarricade(ctx.state.world, edge, h.inventory.items);
  if (check !== 'OK') {
    const reasons: Record<string, string> = {
      NO_HAMMER: 'You need a Hammer.', NO_NAILS: 'You need 2 Nails.', NO_PLANK: 'You need a Wooden Plank.',
      FULL: 'Already fully barricaded (4 planks).', OPEN: 'Close the door first.', NO_OPENING: 'Nothing to barricade.',
    };
    if (h === ctx.state.player) message(ctx, reasons[check] ?? check, 'warn');
    return false;
  }
  startBarricade(h, edge);
  return true;
}
