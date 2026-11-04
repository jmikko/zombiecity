import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, PlayerState } from '../game_state';
import { viewLevel } from './actor';
import { countOf, removeItem } from './inventory';
import { isBleeding } from './body_health';
import { lineOfSight } from '../world/raycast';
import { furnitureDef } from '../../data/furniture_registry';
import { dist } from '../../core/vec';
import { minFatigueToSleep, wakeSoundMult } from './medicine';

/** Sleeping in beds (the only way to shed fatigue) and the battery flashlight. */

export const MIN_FATIGUE_TO_SLEEP = 25;
/** Fraction of a sound's radius within which it wakes a sleeper. */
export const WAKE_SOUND_FRACTION = 0.5;
export const FLASHLIGHT_DRAIN_PER_GAME_SEC = 100 / (8 * 3600);
/** Effective light inside the beam (ambient is 0.15 at midnight, 1.0 at noon). */
export const FLASHLIGHT_LIGHT = 0.85;
export const BEAM_CONE_DEG = 60;
export const BEAM_RANGE = 14;

const BED_KEYS = new Set(['BED', 'HOSPITAL_BED', 'BUNK_BED']);

export function isBed(furnitureId: number): boolean {
  const d = furnitureDef(furnitureId);
  return !!d && BED_KEYS.has(d.key);
}

/** Awake zombies the sleeper can see nearby (prevents dozing off mid-fight). */
function threatsNearby(state: GameState, p: PlayerState): boolean {
  const a = p.actor;
  const lvl = viewLevel(a);
  return state.zombies.some((z) => !z.actor.dead && viewLevel(z.actor) === lvl &&
    dist(a.pos.x, a.pos.y, z.actor.pos.x, z.actor.pos.y) < 12 &&
    lineOfSight(state.world, a.pos.x, a.pos.y, z.actor.pos.x, z.actor.pos.y, lvl));
}

export function tryStartSleep(ctx: SimContext, p: PlayerState): boolean {
  const why = p.vitals.fatigue < minFatigueToSleep(p, MIN_FATIGUE_TO_SLEEP) ? "You're not tired enough to sleep."
    : isBleeding(p.body) ? 'You are bleeding — treat your wounds first.'
    : threatsNearby(ctx.state, p) ? "You can't sleep with zombies this close."
    : p.carrying ? 'Put the furniture down first.' : null;
  if (why) {
    message(ctx, why, 'warn');
    return false;
  }
  p.sleeping = true;
  p.action = null;
  p.actor.stance = 'PRONE';
  p.actor.vel = { x: 0, y: 0 };
  ctx.bus.emit('SLEEP', { actorId: p.actor.id, asleep: true, reason: 'bed' });
  message(ctx, 'You lie down and fall asleep… (time passes quickly; move to wake)', 'info');
  return true;
}

export function wake(ctx: SimContext, p: PlayerState, reason: string): void {
  if (!p.sleeping) return;
  p.sleeping = false;
  p.actor.stance = 'STAND';
  ctx.bus.emit('SLEEP', { actorId: p.actor.id, asleep: false, reason });
  const text: Record<string, string> = {
    rested: 'You wake up rested.', noise: 'A noise jolts you awake!', attacked: 'You wake up to teeth and claws!',
  };
  message(ctx, text[reason] ?? 'You get up.', reason === 'rested' || reason === 'manual' ? 'good' : 'danger');
}

/** Noise or injury interrupts sleep. */
export function attachSleepHooks(ctx: SimContext): void {
  ctx.bus.on('SOUND_EMITTED', (s) => {
    const p = ctx.state.player;
    if (!p.sleeping || s.sourceId === p.actor.id) return;
    const floors = Math.abs(s.origin.z - viewLevel(p.actor));
    const reach = s.radius * WAKE_SOUND_FRACTION * wakeSoundMult(p) * Math.pow(0.6, floors);
    if (dist(s.origin.x, s.origin.y, p.actor.pos.x, p.actor.pos.y) <= reach) wake(ctx, p, 'noise');
  });
  ctx.bus.on('WOUND_INFLICTED', (e) => {
    if (e.victimId === ctx.state.player.actor.id) wake(ctx, ctx.state.player, 'attacked');
  });
}

export function updateSleep(ctx: SimContext, p: PlayerState): void {
  if (p.sleeping && p.vitals.fatigue <= 1) wake(ctx, p, 'rested');
}

export function hasFlashlight(p: PlayerState): boolean {
  return countOf(p.inventory.items, 'Flashlight') > 0 || p.equipped === 'FlashlightShotgun';
}

export function flashlightActive(p: PlayerState): boolean {
  return p.flashlightOn && p.flashlightCharge > 0 && hasFlashlight(p) && !p.sleeping && !p.actor.dead;
}

export function toggleFlashlight(ctx: SimContext, p: PlayerState): void {
  if (!hasFlashlight(p)) { message(ctx, 'You have no flashlight.', 'warn'); return; }
  if (!p.flashlightOn && p.flashlightCharge <= 0) { message(ctx, 'The flashlight is dead. Use a Battery.', 'warn'); return; }
  p.flashlightOn = !p.flashlightOn;
  ctx.bus.emit('FLASHLIGHT', { actorId: p.actor.id, on: p.flashlightOn });
}

export function updateFlashlight(ctx: SimContext, p: PlayerState, dtGame: number): void {
  if (!p.flashlightOn) return;
  if (!hasFlashlight(p)) { p.flashlightOn = false; return; }
  p.flashlightCharge = Math.max(0, p.flashlightCharge - dtGame * FLASHLIGHT_DRAIN_PER_GAME_SEC);
  if (p.flashlightCharge <= 0) {
    p.flashlightOn = false;
    message(ctx, 'Your flashlight flickers and dies.', 'warn');
  }
}

export function insertBattery(ctx: SimContext, p: PlayerState): boolean {
  if (!hasFlashlight(p) || !removeItem(p.inventory.items, 'Battery', 1)) return false;
  p.flashlightCharge = 100;
  message(ctx, 'Fresh battery in. Flashlight at 100%.', 'good');
  return true;
}

/** Light level a human target is lit by, for zombie sight (flashlights give you away). */
export function targetLight(state: GameState, actorId: number, ambient: number): number {
  const p = state.player;
  return p.actor.id === actorId && flashlightActive(p) ? 1 : ambient;
}
