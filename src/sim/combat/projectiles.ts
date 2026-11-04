import type { SimContext } from '../context';
import { emitSound } from '../context';
import type { Human } from '../game_state';
import { findHuman, livingHumans } from '../game_state';
import type { WeaponStats } from '../../data/items_registry';
import { PROJECTILE_AMMO } from '../../data/items_ranged';
import { viewLevel, type Actor } from '../entities/actor';
import { skillLevel } from '../entities/skills_tracker';
import { damageAnimal } from '../entities/animals';
import { dropOnGround } from '../entities/ground_items';
import { damageZombie, weaponWoundsHuman } from './damage';
import { rayHit, rayWallDistance } from './firearms';
import { skillsOf } from './combat_resolver';

/**
 * Arrows, crossbow bolts and spear darts: real projectiles that travel ~30 tiles/s, hit the
 * first body they cross, and fall to the floor (at the body, or short of the wall) where they
 * can be picked up again — unless they break.
 */

export interface Projectile {
  shooterId: number;
  ammo: string;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  left: number;          // tiles until the wall / max range
  speed: number;         // tiles per sim second
  damage: number;
  knockdown: number;
  humans: boolean;       // may hit humans
}

export function isProjectileWeapon(w: WeaponStats): boolean {
  return w.kind === 'FIREARM' && !!w.ammoItem && !!PROJECTILE_AMMO[w.ammoItem];
}

/** Loose the projectile (ammo already taken from the magazine). */
export function launchProjectile(ctx: SimContext, h: Human, w: WeaponStats, angle: number, humans: boolean): boolean {
  const a = h.actor;
  const z = viewLevel(a);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const ox = a.pos.x + dx * (a.radius + 0.05);
  const oy = a.pos.y + dy * (a.radius + 0.05);
  const { d } = rayWallDistance(ctx, ox, oy, angle, w.range, z, a.id);
  emitSound(ctx, a.pos, 'BOW_SHOT', a.id, w.soundRadius);
  const ammo = w.ammoItem as string;
  (ctx.state.projectiles ??= []).push({
    shooterId: a.id, ammo, x: ox, y: oy, z, dx, dy, left: d, speed: PROJECTILE_AMMO[ammo]!.speed,
    damage: w.damage, knockdown: w.knockdown, humans,
  });
  return true;
}

/** Drop the spent ammo where it landed, unless it broke. */
function land(ctx: SimContext, p: Projectile, x: number, y: number): void {
  if (ctx.state.rng.chance(PROJECTILE_AMMO[p.ammo]?.survive ?? 0.7)) dropOnGround(ctx.state, x, y, p.z, p.ammo, 1);
}

interface Hit { d: number; actor: Actor; kind: 'Z' | 'A' | 'H'; index: number; }

function firstHit(ctx: SimContext, p: Projectile, step: number): Hit | null {
  const s = ctx.state;
  let best: Hit | null = null;
  const test = (actor: Actor, kind: Hit['kind'], index: number): void => {
    if (actor.dead || actor.id === p.shooterId || viewLevel(actor) !== p.z) return;
    const d = rayHit(p.x, p.y, p.dx, p.dy, actor, step);
    if (d !== null && (!best || d < best.d)) best = { d, actor, kind, index };
  };
  s.zombies.forEach((zz, i) => test(zz.actor, 'Z', i));
  s.animals?.forEach((an, i) => { if (!an.dead && !an.owned) test(an.actor, 'A', i); });
  if (p.humans) livingHumans(s).forEach((hh, i) => test(hh.actor, 'H', i));
  return best;
}

function strike(ctx: SimContext, p: Projectile, hit: Hit): void {
  const shooter = findHuman(ctx.state, p.shooterId);
  const headshot = ctx.state.rng.chance(0.15 + 0.02 * skillLevel(shooter ? skillsOf(shooter) : null, 'Firearms'));
  const dmg = p.damage * ctx.state.rng.range(0.85, 1.15) * (headshot ? 3 : 1);
  let killed = false;
  if (hit.kind === 'Z') {
    killed = damageZombie(ctx, ctx.state.zombies[hit.index]!, dmg, p.shooterId, p.knockdown, headshot ? undefined : 'FIREARM');
  } else if (hit.kind === 'A') {
    killed = damageAnimal(ctx, ctx.state.animals[hit.index]!, dmg, p.shooterId);
  } else {
    const victim = livingHumans(ctx.state)[hit.index]!;
    if (shooter) weaponWoundsHuman(ctx, shooter, victim, 'FIREARM', dmg / (headshot ? 3 : 1), headshot);
    killed = victim.actor.dead;
  }
  ctx.bus.emit('SHOT_HIT', { shooterId: p.shooterId, targetId: hit.actor.id, killed });
  land(ctx, p, hit.actor.pos.x, hit.actor.pos.y);
}

/** Advance every projectile in flight by one tick. */
export function updateProjectiles(ctx: SimContext, dt: number): void {
  const list = ctx.state.projectiles;
  if (!list || list.length === 0) return;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]!;
    const step = Math.min(p.speed * dt, p.left);
    const hit = firstHit(ctx, p, step);
    if (hit) {
      list.splice(i, 1);
      strike(ctx, p, hit);
      continue;
    }
    p.x += p.dx * step;
    p.y += p.dy * step;
    p.left -= step;
    if (p.left <= 1e-6) {
      list.splice(i, 1);
      land(ctx, p, p.x - p.dx * 0.2, p.y - p.dy * 0.2);
    }
  }
}
