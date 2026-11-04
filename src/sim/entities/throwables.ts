import type { Vec2 } from '../../core/types';
import { humanFireMult, zombieFireMult } from '../world/outfits';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { Fire, GameState, Human, NoiseMaker, PlayerState } from '../game_state';
import type { Actor } from './actor';
import { allocId, livingHumans } from '../game_state';
import { ITEMS } from '../../data/items_registry';
import { countOf, removeItem } from './inventory';
import { viewLevel } from './actor';
import { traverse } from '../world/raycast';
import { edgeBlocksMovement, edgeStructure, barricadeHp, tileWalkable } from '../world/tile_flags';
import { smashWindow } from '../world/construction';
import { damageZombie, killHumanIfDead, HUMAN_DAMAGE_SCALE } from '../combat/damage';
import { clamp } from '../../core/vec';
import { burnCarProps, burnVehicles, isCarProp } from './vehicle_damage';
import { burnOut, fuelOf, igniteTile, spreadFires } from '../world/fire_spread';
import { catchWalls, spillTiles } from '../world/fire_spill';

/** Thrown distractions and fire: alarm clocks, firecrackers, Molotov cocktails. */

export const ALARM_DELAY = 10;
export const ALARM_DURATION = 12;
export const FIRECRACKER_DELAY = 1.5;
export const FIRECRACKER_DURATION = 4;
export const FIRE_DURATION = 10;
export const FIRE_ZOMBIE_DPS = 0.8;
export const BURN_TIME = 8;
export const BURN_DPS = 0.45;
export const FIRE_HUMAN_DPS = 4;
/** Humans who touch fire catch alight and keep burning after they get out (× fire heat). */
export const HUMAN_BURN_TIME = 5;
export const HUMAN_BURN_DPS = 4;
/** Instant scorch per heat above 1 (thermite) on everyone inside the patch when it ignites. */
export const FLASH_DAMAGE = 15;
/** Charring per sim second in Molotov-grade fire (× heat); half that while still burning after. Bodies too. */
export const SCORCH_RATE = 0.15;

/** Where a throw lands: stops just short of walls / closed doors; glass windows shatter. */
export function landingPoint(ctx: SimContext, ox: number, oy: number, tx: number, ty: number, z: number): Vec2 {
  const w = ctx.state.world;
  let lx = tx;
  let ly = ty;
  traverse(ox, oy, tx, ty, (cx, cy, edge) => {
    if (!edgeBlocksMovement(w, cx, cy, z, edge)) return false;
    if (edgeStructure(w, cx, cy, z, edge) === 'WINDOW' && barricadeHp(w, cx, cy, z, edge) <= 0) {
      const ref = { x: cx, y: cy, z, edge };
      if (smashWindow(w, ref)) {
        emitSound(ctx, { x: cx + 0.5, y: cy + 0.5, z }, 'WINDOW_SMASH', ctx.state.player.actor.id);
        ctx.bus.emit('EDGE_BROKEN', { edge: ref, kind: 'WINDOW' });
      }
      return false;
    }
    // Stop on the near side of the blocking edge.
    const dx = tx - ox;
    const dy = ty - oy;
    const t = edge === 'W' ? (cx - ox) / (dx || 1e-9) : (cy - oy) / (dy || 1e-9);
    const back = 0.35 / Math.max(1e-6, Math.hypot(dx, dy));
    lx = ox + dx * clamp(t - back, 0, 1);
    ly = oy + dy * clamp(t - back, 0, 1);
    return true;
  });
  return { x: lx, y: ly };
}

/** Throw the held throwable at a target point (aim + click). */
export function throwEquipped(ctx: SimContext, p: PlayerState, target: Vec2): boolean {
  const id = p.equipped;
  const t = id ? ITEMS.get(id)?.throwable : undefined;
  if (!id || !t || countOf(p.inventory.items, id) < 1 || p.combat.cooldown > 0) return false;
  const a = p.actor;
  const z = viewLevel(a);
  const dx = target.x - a.pos.x;
  const dy = target.y - a.pos.y;
  const d = Math.hypot(dx, dy);
  const k = d > t.range ? t.range / d : 1;
  const land = landingPoint(ctx, a.pos.x, a.pos.y, a.pos.x + dx * k, a.pos.y + dy * k, z);
  removeItem(p.inventory.items, id, 1);
  if (countOf(p.inventory.items, id) === 0) p.equipped = null;
  p.combat.cooldown = 0.8;
  const lx = Math.floor(land.x);
  const ly = Math.floor(land.y);
  if (t.kind === 'MOLOTOV') {
    igniteArea(ctx, lx, ly, z, t.heat ?? 1);
    emitSound(ctx, { x: land.x, y: land.y, z }, 'WINDOW_SMASH', a.id, 10);
    emitSound(ctx, { x: land.x, y: land.y, z }, 'FIRE', a.id);
    return true;
  }
  const nm: NoiseMaker = {
    id: allocId(ctx.state), x: land.x, y: land.y, z, kind: t.kind,
    delay: t.kind === 'ALARM' ? ALARM_DELAY : FIRECRACKER_DELAY,
    remaining: t.kind === 'ALARM' ? ALARM_DURATION : FIRECRACKER_DURATION,
    pulse: 0,
  };
  ctx.state.noiseMakers.push(nm);
  message(ctx, t.kind === 'ALARM' ? 'The alarm clock clatters away… it will ring soon.' : 'The firecrackers fizz…');
  return true;
}

/**
 * Set the 3x3 patch a fire bomb splashes alight (walls stop the spill but catch fire themselves).
 * Hotter fires (thermite) burn longer and scorch on ignition.
 */
export function igniteArea(ctx: SimContext, cx: number, cy: number, z: number, heat = 1): void {
  const s = ctx.state;
  const duration = FIRE_DURATION * Math.min(2, heat);
  const lit: Fire[] = [];
  const spill = spillTiles(s.world, cx, cy, z);
  catchWalls(s, spill, z);
  for (const [x, y] of spill) {
    // Parked car props burn too, even though nobody can stand on them; splashed furniture catches.
    if (!tileWalkable(s.world, x, y, z) && !isCarProp(s.world, x, y, z)) { igniteTile(s, x, y, z); continue; }
    // Fuel underfoot (a wooden room, a car) keeps burning after the Molotov's spill is gone.
    const burn = Math.max(duration, fuelOf(s.world, x, y, z)?.burn ?? 0);
    let f = s.fires.find((o) => o.x === x && o.y === y && o.z === z);
    if (f) {
      f.remaining = Math.max(f.remaining, burn);
      if (heat > (f.heat ?? 1)) f.heat = heat;
    } else {
      f = heat > 1 ? { x, y, z, remaining: burn, heat } : { x, y, z, remaining: burn };
      s.fires.push(f);
    }
    lit.push(f);
  }
  if (heat <= 1) return;
  const litAt = indexFires(lit);
  const flash = FLASH_DAMAGE * (heat - 1);
  for (const b of bodies(s)) {
    if (fireAt(litAt, b.actor.pos.x, b.actor.pos.y, viewLevel(b.actor))) b.scorch = Math.min(1, (b.scorch ?? 0) + 0.2 * (heat - 1));
  }
  for (const zz of s.zombies) {
    if (!zz.actor.dead && fireAt(litAt, zz.actor.pos.x, zz.actor.pos.y, viewLevel(zz.actor))) {
      damageZombie(ctx, zz, flash / HUMAN_DAMAGE_SCALE, s.player.actor.id, 0);
    }
  }
  for (const h of livingHumans(s)) {
    if (!fireAt(litAt, h.actor.pos.x, h.actor.pos.y, viewLevel(h.actor)) || shieldedByVehicle(ctx, h)) continue;
    h.body.health = Math.max(0, h.body.health - flash);
    killHumanIfDead(ctx, h, 'Burned to death');
  }
}

type FireIndex = Map<string, Fire>;

function indexFires(fires: Fire[]): FireIndex {
  return new Map(fires.map((f) => [`${f.x},${f.y},${f.z}`, f]));
}

function fireAt(fires: FireIndex, x: number, y: number, z: number): Fire | undefined {
  return fires.get(`${Math.floor(x)},${Math.floor(y)},${z}`);
}

/** Everyone fire can char: zombies and humans, living or dead. */
function bodies(s: GameState): { actor: Actor; scorch?: number }[] {
  return [...s.zombies, s.player, ...s.npcs];
}

/** Fire chars whoever lies or stands in it; living bodies keep charring while they burn. */
function scorchBodies(s: GameState, fires: FireIndex, dt: number): void {
  for (const b of bodies(s)) {
    if ((b.scorch ?? 0) >= 1 || (b as Human).inVehicleId != null) continue;
    const f = fires.size > 0 ? fireAt(fires, b.actor.pos.x, b.actor.pos.y, viewLevel(b.actor)) : undefined;
    const burning = !b.actor.dead && ((b as { burnTimer?: number }).burnTimer ?? 0) > 0;
    const rate = f ? SCORCH_RATE * (f.heat ?? 1) : burning ? SCORCH_RATE * 0.5 : 0;
    if (rate > 0) b.scorch = Math.min(1, (b.scorch ?? 0) + rate * dt);
  }
}

/** Occupants of an intact vehicle are shielded; once the body burns through, they are not. */
function shieldedByVehicle(ctx: SimContext, h: Human): boolean {
  if (h.inVehicleId === null) return false;
  const v = ctx.state.vehicles?.find((o) => o.id === h.inVehicleId);
  return !!v && v.parts.body.condition > 0;
}

/** Advance noise makers, fires and burning zombies (sim seconds). */
export function updateHazards(ctx: SimContext, dt: number): void {
  const s = ctx.state;
  for (const nm of s.noiseMakers) {
    if (nm.delay > 0) { nm.delay -= dt; continue; }
    nm.remaining -= dt;
    nm.pulse -= dt;
    if (nm.pulse <= 0) {
      nm.pulse = nm.kind === 'ALARM' ? 1 : 0.35;
      emitSound(ctx, { x: nm.x, y: nm.y, z: nm.z }, nm.kind === 'ALARM' ? 'ALARM' : 'FIRECRACKER', -1);
    }
  }
  s.noiseMakers = s.noiseMakers.filter((nm) => nm.delay > 0 || nm.remaining > 0);
  if (s.fires.length > 0) {
    spreadFires(s, dt);
    for (const f of s.fires) f.remaining -= dt;
    const out = s.fires.filter((f) => f.remaining <= 0);
    s.fires = s.fires.filter((f) => f.remaining > 0);
    for (const f of out) burnOut(ctx, f.x, f.y, f.z);
  }
  const fires = indexFires(s.fires);
  scorchBodies(s, fires, dt);
  if (fires.size > 0) {
    for (const z of s.zombies) {
      if (z.actor.dead) continue;
      const f = fireAt(fires, z.actor.pos.x, z.actor.pos.y, viewLevel(z.actor));
      if (f) {
        const heat = f.heat ?? 1;
        z.burnTimer = Math.max(z.burnTimer, BURN_TIME * heat);
        damageZombie(ctx, z, FIRE_ZOMBIE_DPS * heat * dt * zombieFireMult(z), s.player.actor.id, 0);
      }
    }
    for (const h of livingHumans(s)) {
      const f = fireAt(fires, h.actor.pos.x, h.actor.pos.y, viewLevel(h.actor));
      if (!f || shieldedByVehicle(ctx, h)) continue;
      const heat = f.heat ?? 1;
      h.burnTimer = Math.max(h.burnTimer ?? 0, HUMAN_BURN_TIME * heat);
      h.body.health = Math.max(0, h.body.health - FIRE_HUMAN_DPS * heat * dt * humanFireMult(h));
      if (h === s.player && s.tick % 60 === 0) message(ctx, 'You are burning! Get out of the fire!', 'danger');
      killHumanIfDead(ctx, h, 'Burned to death');
    }
    burnVehicles(ctx, dt);
    burnCarProps(ctx, dt);
  }
  for (const z of s.zombies) {
    if (z.actor.dead || z.burnTimer <= 0) continue;
    z.burnTimer -= dt;
    damageZombie(ctx, z, BURN_DPS * dt * zombieFireMult(z), s.player.actor.id, 0);
  }
  for (const h of livingHumans(s)) {
    if (!h.burnTimer || h.burnTimer <= 0) continue;
    h.burnTimer = Math.max(0, h.burnTimer - dt);
    h.body.health = Math.max(0, h.body.health - HUMAN_BURN_DPS * dt * humanFireMult(h));
    if (h === s.player && s.tick % 90 === 0) message(ctx, 'Your clothes are on fire!', 'danger');
    killHumanIfDead(ctx, h, 'Burned to death');
  }
}
