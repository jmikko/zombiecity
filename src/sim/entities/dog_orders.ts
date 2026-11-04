import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState } from '../game_state';
import { dist } from '../../core/vec';
import { ANIMALS } from '../../data/animals_registry';
import { faceToward, viewLevel } from './actor';
import { lineWalkable } from '../world/raycast';
import { findPath, nearestNode, type PathOptions } from '../ai/pathfinder';
import { followPath, steerToward } from '../ai/steering';
import type { AnimalState } from './animals';
import { compassDir, dogHungry, type DogCommand, type DogTask } from './dog_shared';
import { updateHunt } from './dog_hunt';

/**
 * Orders of the player's dog. TRACK: the dog sniffs out the nearest wounded animal you hit,
 * else a deer / rabbit within 60 tiles, else the nearest group of zombies, and leads you there
 * (≤ 12 tiles ahead, waiting nose-down), with soft barks and direction notes, until you are
 * within 3 tiles or the scent goes cold. HUNT: see dog_hunt.ts.
 */

const DT = 1 / 60;
export const DOG_PATH: PathOptions = { canBash: false, canOpenDoors: false, maxNodes: 3000, allowPartial: true };
export const WOUNDED_RANGE = 120;
export const TRACK_RANGE = 60;
export const ZOMBIE_TRACK_RANGE = 80;
export const LEAD_MAX = 12;
export const TRACK_ARRIVE = 3;
export const TRACK_TIMEOUT = 240 * 60;
/** Orders are called out: the dog hears them within this many tiles. */
export const ORDER_HEAR_RANGE = 20;
/** Soft "this way" bark: far quieter than the radius-8 warning. */
export const SOFT_BARK_RADIUS = 3;
const SOFT_BARK_EVERY = 6 * 60;
const NOTE_EVERY = 20 * 60;
const LOST_PLAYER = 40;
const TRAIL_LEN = 16;
const DOG_SPEED = ANIMALS.FERAL_DOG.speed;

interface Found { kind: 'ANIMAL' | 'ZOMBIE'; id: number; x: number; y: number; label: string; }

/** The scent a TRACK order follows (pure: no state change). */
export function findTrackTarget(state: GameState, dog: AnimalState): Found | null {
  const z = viewLevel(dog.actor);
  const { x: dx, y: dy } = dog.actor.pos;
  let best: Found | null = null;
  let bd = WOUNDED_RANGE;
  for (const an of state.animals ?? []) {
    if (an.dead || an.owned || an.hitByPlayer === undefined || an.health >= an.maxHealth || viewLevel(an.actor) !== z) continue;
    const d = dist(an.actor.pos.x, an.actor.pos.y, dx, dy);
    if (d < bd) { bd = d; best = { kind: 'ANIMAL', id: an.id, x: an.actor.pos.x, y: an.actor.pos.y, label: `the wounded ${ANIMALS[an.type].name.toLowerCase()}` }; }
  }
  if (best) return best;
  bd = TRACK_RANGE;
  for (const an of state.animals ?? []) {
    if (an.dead || (an.type !== 'DEER' && an.type !== 'RABBIT') || viewLevel(an.actor) !== z) continue;
    const d = dist(an.actor.pos.x, an.actor.pos.y, dx, dy);
    if (d < bd) { bd = d; best = { kind: 'ANIMAL', id: an.id, x: an.actor.pos.x, y: an.actor.pos.y, label: an.type === 'DEER' ? 'a deer' : 'a rabbit' }; }
  }
  if (best) return best;
  // Zombies: the nearest one with company (2+ others within 6 tiles), else the nearest one.
  const zs = state.zombies.filter((zz) => !zz.actor.dead && viewLevel(zz.actor) === z
    && dist(zz.actor.pos.x, zz.actor.pos.y, dx, dy) < ZOMBIE_TRACK_RANGE);
  let group: Found | null = null;
  let gd = Infinity;
  let lone: Found | null = null;
  let ld = Infinity;
  for (const zz of zs) {
    const p = zz.actor.pos;
    const d = dist(p.x, p.y, dx, dy);
    const n = zs.filter((o) => dist(o.actor.pos.x, o.actor.pos.y, p.x, p.y) < 6).length;
    if (n >= 3 && d < gd) { gd = d; group = { kind: 'ZOMBIE', id: zz.actor.id, x: p.x, y: p.y, label: `a group of ${n} zombies` }; }
    if (d < ld) { ld = d; lone = { kind: 'ZOMBIE', id: zz.actor.id, x: p.x, y: p.y, label: 'a zombie' }; }
  }
  return group ?? lone;
}

export function newTask(state: GameState, f: Found | null): DogTask {
  return {
    targetId: f?.id ?? null, targetKind: f?.kind ?? null, tx: f?.x ?? 0, ty: f?.y ?? 0, label: f?.label ?? '',
    started: state.tick, carrying: null, path: [], pathIdx: 0, repathAt: 0,
    nextBark: state.tick + SOFT_BARK_EVERY, nextNote: state.tick + NOTE_EVERY, trail: [],
  };
}

export function clearDogOrder(a: AnimalState): void {
  delete a.dogOrder;
  delete a.dogTask;
}

/** Where (from the player) the target is: "about 34 tiles to the north-east". */
export function bearingText(state: GameState, x: number, y: number): string {
  const p = state.player.actor.pos;
  const d = Math.round(dist(p.x, p.y, x, y));
  return `about ${d} tiles to the ${compassDir(x - p.x, y - p.y)}`;
}

/** Follow / stay / track / hunt (petting lives in dog_mood.ts). */
export function orderDog(ctx: SimContext, a: AnimalState, cmd: Exclude<DogCommand, 'PET'>): void {
  const s = ctx.state;
  dropCarried(s, a);
  clearDogOrder(a);
  if (cmd === 'FOLLOW' || cmd === 'STAY') {
    a.stay = cmd === 'STAY';
    message(ctx, a.stay ? 'Your dog sits and stays put.' : 'Your dog trots after you.', 'info');
    return;
  }
  if (dogHungry(s.clock.totalSeconds, a)) { message(ctx, 'Your dog is too hungry to work. Feed it first.', 'warn'); return; }
  a.stay = false;
  if (cmd === 'HUNT') {
    a.dogOrder = 'HUNT';
    a.dogTask = newTask(s, null);
    message(ctx, 'Your dog pricks up its ears and goes looking for game.', 'info');
    return;
  }
  const f = findTrackTarget(s, a);
  if (!f) { message(ctx, 'Your dog sniffs the air but picks up no scent.', 'info'); return; }
  a.dogOrder = 'TRACK';
  a.dogTask = newTask(s, f);
  message(ctx, `Your dog picks up a scent: ${f.label}, ${bearingText(s, f.x, f.y)}.`, 'info');
}

/** A carried carcass falls where the dog stands. */
export function dropCarried(state: GameState, a: AnimalState): void {
  const id = a.dogTask?.carrying;
  if (id === null || id === undefined) return;
  const c = state.animals.find((it) => it.id === id);
  if (c) c.actor.pos = { ...a.actor.pos };
  a.dogTask!.carrying = null;
}

/** Walk toward (gx, gy): straight when the way is clear, else along a dog path (repath once a second). */
export function dogMoveTo(ctx: SimContext, a: AnimalState, t: DogTask, gx: number, gy: number, speed: number): void {
  const w = ctx.state.world;
  const ap = a.actor.pos;
  const z = viewLevel(a.actor);
  if (dist(ap.x, ap.y, gx, gy) < 8 && lineWalkable(w, ap.x, ap.y, gx, gy, z)) {
    t.path = [];
    steerToward(w, a.actor, gx, gy, speed, DT);
    return;
  }
  if (ctx.state.tick >= t.repathAt || t.path.length === 0) {
    t.repathAt = ctx.state.tick + 60;
    const goal = nearestNode(w, Math.floor(gx), Math.floor(gy), a.actor.level);
    t.path = goal ? findPath(w, Math.floor(ap.x), Math.floor(ap.y), a.actor.level, goal[0], goal[1], goal[2], DOG_PATH) ?? [] : [];
    t.pathIdx = 0;
  }
  if (t.path.length === 0) { steerToward(w, a.actor, gx, gy, speed, DT); return; }
  if (followPath(w, a.actor, t, speed, DT).status === 'ARRIVED') t.path = [];
}

function noteTrail(state: GameState, t: DogTask, a: AnimalState): void {
  if (state.tick % 20 !== 0) return;
  t.trail.push(Math.round(a.actor.pos.x * 10) / 10, Math.round(a.actor.pos.y * 10) / 10);
  if (t.trail.length > TRAIL_LEN * 2) t.trail.splice(0, 2);
}

export function softBark(ctx: SimContext, a: AnimalState, t: DogTask): void {
  if (ctx.state.tick < t.nextBark) return;
  t.nextBark = ctx.state.tick + SOFT_BARK_EVERY;
  emitSound(ctx, a.actor.pos, 'DOG_BARK', a.actor.id, SOFT_BARK_RADIUS, 0.4);
}

export function finish(ctx: SimContext, a: AnimalState, text: string, tone: 'info' | 'good' | 'warn'): void {
  clearDogOrder(a);
  message(ctx, text, tone);
}

function updateTrack(ctx: SimContext, a: AnimalState, t: DogTask): void {
  const s = ctx.state;
  const p = s.player.actor;
  if (s.tick - t.started > TRACK_TIMEOUT) { finish(ctx, a, 'Your dog loses the scent and comes back to you.', 'info'); return; }
  const target = t.targetKind === 'ANIMAL'
    ? s.animals.find((an) => an.id === t.targetId && !an.dead)?.actor
    : s.zombies.find((zz) => zz.actor.id === t.targetId && !zz.actor.dead)?.actor;
  if (target && viewLevel(target) === viewLevel(a.actor)) { t.tx = target.pos.x; t.ty = target.pos.y; }
  else {
    const f = findTrackTarget(s, a);
    if (!f) { finish(ctx, a, 'The trail ends. Your dog comes back to you.', 'info'); return; }
    Object.assign(t, { targetId: f.id, targetKind: f.kind, tx: f.x, ty: f.y, label: f.label });
  }
  if (dist(p.pos.x, p.pos.y, t.tx, t.ty) <= TRACK_ARRIVE) { finish(ctx, a, `Your dog points: ${t.label} is right here.`, 'good'); return; }
  if (s.tick >= t.nextNote) {
    t.nextNote = s.tick + NOTE_EVERY;
    message(ctx, `Your dog has the scent of ${t.label}, ${bearingText(s, t.tx, t.ty)}.`, 'info');
  }
  noteTrail(s, t, a);
  softBark(ctx, a, t);
  const ap = a.actor.pos;
  const ahead = dist(ap.x, ap.y, p.pos.x, p.pos.y);
  const atTarget = dist(ap.x, ap.y, t.tx, t.ty) < (t.targetKind === 'ZOMBIE' ? 6 : 2);
  t.sniffing = ahead > LEAD_MAX || atTarget;
  if (t.sniffing) { faceToward(a.actor, atTarget ? t.tx : p.pos.x, atTarget ? t.ty : p.pos.y); return; }
  a.state = 'IDLE';
  dogMoveTo(ctx, a, t, t.tx, t.ty, DOG_SPEED * (ahead < 5 ? 0.8 : 0.6));
}

/** Per tick while a TRACK / HUNT order runs. False = the order ended: the dog follows as usual. */
export function updateDogOrder(ctx: SimContext, a: AnimalState): boolean {
  const s = ctx.state;
  const t = a.dogTask;
  const p = s.player.actor;
  if (!t || !a.dogOrder) { clearDogOrder(a); return false; }
  if (p.dead || s.player.inVehicleId !== null || viewLevel(p) !== viewLevel(a.actor)
    || dist(p.pos.x, p.pos.y, a.actor.pos.x, a.actor.pos.y) > LOST_PLAYER) {
    dropCarried(s, a);
    finish(ctx, a, 'Your dog gives up and comes back to you.', 'info');
    return false;
  }
  if (a.dogOrder === 'TRACK') updateTrack(ctx, a, t);
  else updateHunt(ctx, a, t);
  return !!a.dogOrder;
}
