import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { Human } from '../game_state';
import { livingHumans } from '../game_state';
import { weaponOf, type WeaponStats } from '../../data/items_registry';
import { aimScatterMult } from '../entities/body_health';
import { countOf, removeItem } from '../entities/inventory';
import { skillLevel } from '../entities/skills_tracker';
import { viewLevel, facingAngle, type Actor } from '../entities/actor';
import { traverse } from '../world/raycast';
import { edgeBlocksMovement, edgeStructure, barricadeHp } from '../world/tile_flags';
import { smashWindow } from '../world/construction';
import { TileFlags, type EdgeRef } from '../../core/types';
import { degToRad } from '../../core/vec';
import { damageZombie, weaponWoundsHuman } from './damage';
import { damageAnimal } from '../entities/animals';
import { skillsOf } from './combat_resolver';
import { afterShot, checkJam } from './gun_condition';
import { isProjectileWeapon, launchProjectile } from './projectiles';

/** Hitscan firearms: scatter cone, wall-aware raycast, acoustic emission. */

export const AIM_SETTLE_TIME = 1.0;   // seconds of steady aim for full accuracy
export const RELOAD_TIME = 1.6;

/** Current scatter half-angle in radians. */
export function scatterHalfAngle(h: Human, weapon: WeaponStats): number {
  const s = skillsOf(h);
  const settle = 1.6 - Math.min(1, h.combat.aimTime / (AIM_SETTLE_TIME * (1 - 0.05 * skillLevel(s, 'Firearms')))) ;
  const moving = Math.abs(h.actor.vel.x) + Math.abs(h.actor.vel.y) > 0.05 ? 1.4 : 1;
  const skill = 1 - 0.07 * skillLevel(s, 'Firearms');
  const panic = 1 + (h.vitals.panic ?? 0) / 100;
  return degToRad(weapon.spreadDeg ?? 5) * aimScatterMult(h.body) * settle * moving * skill * panic;
}

/** Distance along a ray until a movement-blocking edge (bullets punch through glass), and that edge. */
export function rayWallDistance(ctx: SimContext, ox: number, oy: number, angle: number, range: number, z: number, shooterId: number): { d: number; edge: EdgeRef | null } {
  const world = ctx.state.world;
  const ex = ox + Math.cos(angle) * range;
  const ey = oy + Math.sin(angle) * range;
  let hitT = 1;
  let hitEdge: EdgeRef | null = null;
  let lastX = ox;
  let lastY = oy;
  traverse(ox, oy, ex, ey, (tx, ty, edge) => {
    // Parametric position of this boundary along the ray.
    const t = edge === 'W'
      ? (tx - ox) / (ex - ox || 1e-9)
      : (ty - oy) / (ey - oy || 1e-9);
    if (!edgeBlocksMovement(world, tx, ty, z, edge)) return false;
    const kind = edgeStructure(world, tx, ty, z, edge);
    if (kind === 'WINDOW' && barricadeHp(world, tx, ty, z, edge) <= 0) {
      const ref = { x: tx, y: ty, z, edge };
      if (smashWindow(world, ref)) {
        emitSound(ctx, { x: lastX, y: lastY, z }, 'WINDOW_SMASH', shooterId);
        ctx.bus.emit('EDGE_BROKEN', { edge: ref, kind: 'WINDOW' });
      }
      return false;
    }
    hitT = Math.max(0, Math.min(1, t));
    hitEdge = { x: tx, y: ty, z, edge };
    return true;
  }, (tx, ty) => {
    lastX = tx + 0.5;
    lastY = ty + 0.5;
    return !world.has(tx, ty, z, TileFlags.BLOCKS_VISION);
  });
  return { d: hitT * range, edge: hitEdge };
}

/** Tell the view where a bullet that hit nobody stopped in a wall, door or boards. */
function bulletImpact(ctx: SimContext, e: EdgeRef, ox: number, oy: number, angle: number, d: number): void {
  const fromX = e.edge === 'W' && ox < e.x ? e.x - 1 : e.x;
  const fromY = e.edge === 'N' && oy < e.y ? e.y - 1 : e.y;
  ctx.bus.emit('BULLET_IMPACT', { edge: e, x: ox + Math.cos(angle) * d, y: oy + Math.sin(angle) * d, fromX, fromY });
}

/** Ray-circle intersection distance along a unit ray, or null. */
export function rayHit(ox: number, oy: number, dx: number, dy: number, a: Actor, maxD: number): number | null {
  const fx = a.pos.x - ox;
  const fy = a.pos.y - oy;
  const t = fx * dx + fy * dy;
  if (t < 0 || t > maxD) return null;
  const px = fx - dx * t;
  const py = fy - dy * t;
  const r = a.radius + 0.08;
  return px * px + py * py <= r * r ? t : null;
}

/** Fire the equipped firearm (Left-Click while in AIM_STANCE). */
export function fireWeapon(ctx: SimContext, h: Human, includeHumans: boolean): boolean {
  const weapon = weaponOf(h.equipped);
  if (weapon.kind !== 'FIREARM' || h.combat.cooldown > 0 || h.actor.dead) return false;
  if (h.loadedAmmo <= 0) {
    h.combat.cooldown = 0.3;
    if (h === ctx.state.player) message(ctx, '*click* Out of ammo. Press R to reload.', 'warn');
    return false;
  }
  if (checkJam(ctx, h)) return false;
  h.loadedAmmo--;
  h.combat.cooldown = weapon.swingTime;
  const a = h.actor;
  const z = viewLevel(a);
  const spread = scatterHalfAngle(h, weapon);
  const base = facingAngle(a);
  if (isProjectileWeapon(weapon)) return launchProjectile(ctx, h, weapon, base + ctx.state.rng.range(-spread, spread), includeHumans);
  afterShot(ctx, h);
  emitSound(ctx, a.pos, weapon.ammoItem === 'ShotgunShells' ? 'SHOTGUN' : 'GUNSHOT_9MM', a.id, weapon.soundRadius);
  const pellets = weapon.pellets ?? 1;
  for (let p = 0; p < pellets; p++) {
    const angle = base + ctx.state.rng.range(-spread, spread);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const ox = a.pos.x + dx * (a.radius + 0.05);
    const oy = a.pos.y + dy * (a.radius + 0.05);
    const { d: wallD, edge: wallEdge } = rayWallDistance(ctx, ox, oy, angle, weapon.range, z, a.id);
    ctx.bus.emit('SHOT_FIRED', { shooterId: a.id, origin: { x: ox, y: oy, z }, angle, range: wallD });
    let best: { d: number; zi: number; hi: number; ai: number } | null = null;
    ctx.state.zombies.forEach((zz, zi) => {
      if (zz.actor.dead || viewLevel(zz.actor) !== z) return;
      const d = rayHit(ox, oy, dx, dy, zz.actor, wallD);
      if (d !== null && (!best || d < best.d)) best = { d, zi, hi: -1, ai: -1 };
    });
    const humans = includeHumans ? livingHumans(ctx.state).filter((o) => o !== h) : [];
    humans.forEach((o, hi) => {
      if (viewLevel(o.actor) !== z) return;
      const d = rayHit(ox, oy, dx, dy, o.actor, wallD);
      if (d !== null && (!best || d < best.d)) best = { d, zi: -1, hi, ai: -1 };
    });
    if (ctx.state.animals) {
      ctx.state.animals.forEach((an, ai) => {
        if (an.dead || an.owned || viewLevel(an.actor) !== z) return;
        const d = rayHit(ox, oy, dx, dy, an.actor, wallD);
        if (d !== null && (!best || d < best.d)) best = { d, zi: -1, hi: -1, ai };
      });
    }
    const hit = best as { d: number; zi: number; hi: number; ai: number } | null;
    if (!hit) {
      if (wallEdge) bulletImpact(ctx, wallEdge, ox, oy, angle, wallD);
      continue;
    }
    const s = skillsOf(h);
    const headshot = ctx.state.rng.chance(0.12 + 0.02 * skillLevel(s, 'Firearms'));
    const dmg = weapon.damage * ctx.state.rng.range(0.8, 1.2) * (headshot ? 3 : 1);
    if (hit.zi >= 0) {
      const target = ctx.state.zombies[hit.zi]!;
      const killed = damageZombie(ctx, target, dmg, a.id, weapon.knockdown, headshot ? undefined : 'FIREARM');
      ctx.bus.emit('SHOT_HIT', { shooterId: a.id, targetId: target.actor.id, killed });
    } else if (hit.ai >= 0) {
      const target = ctx.state.animals[hit.ai]!;
      const killed = damageAnimal(ctx, target, dmg, a.id);
      ctx.bus.emit('SHOT_HIT', { shooterId: a.id, targetId: target.actor.id, killed });
    } else {
      const victim = humans[hit.hi]!;
      weaponWoundsHuman(ctx, h, victim, 'FIREARM', dmg / (headshot ? 3 : 1), headshot);
      ctx.bus.emit('SHOT_HIT', { shooterId: a.id, targetId: victim.actor.id, killed: victim.actor.dead });
    }
  }
  return true;
}

/** Rounds or fuel units that a reload would move from inventory into the magazine/tank. */
export function reloadAmount(h: Human): number {
  const weapon = weaponOf(h.equipped);
  if (!weapon.ammoItem || !weapon.magazine) return 0;
  if (weapon.ammoItem === 'Gasoline') {
    return h.loadedAmmo < weapon.magazine && countOf(h.inventory.items, 'Gasoline') > 0
      ? weapon.magazine - h.loadedAmmo
      : 0;
  }
  return Math.min(weapon.magazine - h.loadedAmmo, countOf(h.inventory.items, weapon.ammoItem));
}

/** Complete a reload (called when the RELOAD timed action finishes). */
export function finishReload(h: Human): number {
  const weapon = weaponOf(h.equipped);
  const n = reloadAmount(h);
  if (n <= 0 || !weapon.ammoItem) return 0;
  if (weapon.ammoItem === 'Gasoline') {
    removeItem(h.inventory.items, 'Gasoline', 1);
    const added = (weapon.magazine ?? 25) - h.loadedAmmo;
    h.loadedAmmo = weapon.magazine ?? 25;
    return added;
  }
  removeItem(h.inventory.items, weapon.ammoItem, n);
  h.loadedAmmo += n;
  return n;
}
