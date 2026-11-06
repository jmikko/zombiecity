import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { Human, ZombieState } from '../game_state';
import { livingHumans } from '../game_state';
import { weaponOf, itemWeight, type WeaponStats } from '../../data/items_registry';
import { ZOMBIES } from '../../data/zombies_registry';
import { meleeSpeedMult, inflictWound } from '../entities/body_health';
import { spendEndurance, LOW_ENDURANCE } from '../entities/survival_vitals';
import { skillLevel, type SkillsState } from '../entities/skills_tracker';
import { isProne, viewLevel, type Actor } from '../entities/actor';
import { lineOfSight } from '../world/raycast';
import { nearbyOpenings, smashWindow } from '../world/construction';
import { angleTo, dist, degToRad } from '../../core/vec';
import { BodyRegionId } from '../../core/types';
import { damageZombie, knockDown, weaponWoundsHuman } from './damage';
import { wearWeapon } from '../entities/item_condition';
import { damageAnimal, type AnimalState } from '../entities/animals';
import { swingAtParkedCar } from '../entities/alarms';

/** Deliberate melee: aimed arcs, stamina costs, shoves, knockdowns and stomps. */

export const LOW_ENDURANCE_SWING_MULT = 0.65;   // -35% swing speed below 25 endurance
export const LOW_ENDURANCE_DAMAGE_MULT = 0.5;   // -50% melee damage below 25 endurance
export const STOMP_BASE_DAMAGE = 1.0;
export const STOMP_HEAD_MULT = 3.0;
export const SHOVE_RANGE = 1.25;
export const SHOVE_KNOCKDOWN = 0.55;
export const SHOVE_COST = 4;
export const SHOVE_COOLDOWN = 0.7;
export const IMPACT_FRACTION = 0.4;             // impact happens 40% into the swing

export function skillsOf(h: Human): SkillsState | null {
  return 'skills' in h ? (h as { skills: SkillsState }).skills : null;
}

export function weaponSkill(w: WeaponStats): 'Blunt' | 'Blade' | null {
  return w.kind === 'BLUNT' ? 'Blunt' : w.kind === 'BLADE' ? 'Blade' : null;
}

export function meleeEnduranceCost(itemId: string | null): number {
  return 2 + itemWeight(itemId) * 3.5;
}

/** Melee stats of a held item; firearms are swung as a weak pistol-whip. */
export function meleeProfile(itemId: string | null): WeaponStats {
  const w = weaponOf(itemId);
  if (w.kind !== 'FIREARM') return w;
  return { ...w, kind: 'BLUNT', damage: 0.5, range: 0.9, arcDeg: 60, swingTime: 0.7, maxHits: 1, knockdown: 0.2, soundRadius: 8 };
}

/** Sim seconds per swing, after injuries, exhaustion and skill. */
export function swingDuration(h: Human, weapon: WeaponStats): number {
  const s = skillsOf(h);
  const skill = weaponSkill(weapon);
  let speed = meleeSpeedMult(h.body) * (1 + 0.04 * (skill ? skillLevel(s, skill) : 0));
  if (h.vitals.endurance < LOW_ENDURANCE) speed *= LOW_ENDURANCE_SWING_MULT;
  return weapon.swingTime / speed;
}

export function meleeDamage(ctx: SimContext, h: Human, weapon: WeaponStats): number {
  const s = skillsOf(h);
  const skill = weaponSkill(weapon);
  let dmg = weapon.damage * (1 + 0.1 * (skill ? skillLevel(s, skill) : 0)) * (1 + 0.04 * skillLevel(s, 'Strength'));
  if (h.vitals.endurance < LOW_ENDURANCE) dmg *= LOW_ENDURANCE_DAMAGE_MULT;
  return dmg * ctx.state.rng.range(0.85, 1.15);
}

/** Begin a melee swing (Left-Click). Firearms pistol-whip when not aiming. */
export function startMeleeSwing(ctx: SimContext, h: Human): boolean {
  if (h.combat.cooldown > 0 || h.combat.windup > 0 || h.actor.dead || isProne(h.actor)) return false;
  const held = h.equipped;
  const weapon = meleeProfile(held);
  if (weapon.ammoItem === 'Gasoline') {
    if (h.loadedAmmo <= 0) {
      h.combat.cooldown = 0.4;
      if (h === ctx.state.player) message(ctx, '*sputter* Out of gasoline! Press R to refuel.', 'warn');
      return false;
    }
    h.loadedAmmo = Math.max(0, h.loadedAmmo - 1);
  }
  const duration = swingDuration(h, weapon);
  h.combat.windup = duration * IMPACT_FRACTION;
  h.combat.cooldown = duration;
  h.combat.swingWeapon = held;
  spendEndurance(h.vitals, meleeEnduranceCost(held));
  ctx.bus.emit('MELEE_SWING', { attackerId: h.actor.id, weaponKind: weapon.kind, endurance: h.vitals.endurance });
  return true;
}

interface Target { zombie?: ZombieState; human?: Human; animal?: AnimalState; actor: Actor; d: number; }

function inArc(attacker: Actor, target: Actor, range: number, arcDeg: number): number | null {
  if (target.dead || viewLevel(target) !== viewLevel(attacker)) return null;
  const dx = target.pos.x - attacker.pos.x;
  const dy = target.pos.y - attacker.pos.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d > range + target.radius) return null;
  if (d > 0.35 && angleTo(attacker.facing, dx, dy) > degToRad(arcDeg / 2)) return null;
  return d;
}

/** Valid melee targets in front of an attacker, nearest first. */
export function meleeTargets(ctx: SimContext, h: Human, range: number, arcDeg: number, includeHumans: boolean): Target[] {
  const a = h.actor;
  const lvl = viewLevel(a);
  const out: Target[] = [];
  for (const z of ctx.state.zombies) {
    const d = inArc(a, z.actor, range, arcDeg);
    if (d !== null && lineOfSight(ctx.state.world, a.pos.x, a.pos.y, z.actor.pos.x, z.actor.pos.y, lvl)) out.push({ zombie: z, actor: z.actor, d });
  }
  if (includeHumans) {
    for (const other of livingHumans(ctx.state)) {
      if (other === h) continue;
      const d = inArc(a, other.actor, range, arcDeg);
      if (d !== null && lineOfSight(ctx.state.world, a.pos.x, a.pos.y, other.actor.pos.x, other.actor.pos.y, lvl)) out.push({ human: other, actor: other.actor, d });
    }
  }
  if (ctx.state.animals) {
    for (const an of ctx.state.animals) {
      if (an.dead || an.owned) continue;
      const d = inArc(a, an.actor, range, arcDeg);
      if (d !== null && lineOfSight(ctx.state.world, a.pos.x, a.pos.y, an.actor.pos.x, an.actor.pos.y, lvl)) out.push({ animal: an, actor: an.actor, d });
    }
  }
  return out.sort((p, q) => p.d - q.d);
}

/** Resolve a swing at its impact moment. */
export function resolveMelee(ctx: SimContext, h: Human, includeHumans: boolean): void {
  const w = meleeProfile(h.combat.swingWeapon);
  const arc = (h.vitals.panic ?? 0) > 60 ? w.arcDeg * 0.8 : w.arcDeg;
  const targets = meleeTargets(ctx, h, w.range, arc, includeHumans);
  const s = skillsOf(h);
  let hits = 0;
  let stealthKills = 0;
  for (const t of targets.slice(0, w.maxHits)) {
    hits++;
    if (t.zombie) {
      const z = t.zombie;
      const sneaking = h.actor.stance === 'SNEAK';
      const isBlade = w.kind === 'BLADE';
      const unaware = z.ai.mode !== 'ATTACK' && (z.ai.mode !== 'PURSUE' || z.ai.targetId !== h.actor.id);
      const toAttackerX = h.actor.pos.x - z.actor.pos.x;
      const toAttackerY = h.actor.pos.y - z.actor.pos.y;
      const behind = (toAttackerX * z.actor.facing.x + toAttackerY * z.actor.facing.y) < 0.1;
      const isStealth = sneaking && isBlade && unaware && behind;
      const dmg = isStealth ? Math.max(99, z.hp * 3) : meleeDamage(ctx, h, w);
      let kd = w.knockdown + 0.03 * skillLevel(s, 'Strength');
      if (ZOMBIES[z.type].shovesToKnockdown > 1) kd *= 0.3;
      const killed = damageZombie(ctx, z, dmg, h.actor.id, kd, w.kind);
      if (isStealth) {
        stealthKills++;
        if (h === ctx.state.player) message(ctx, 'Silent execution!', 'good');
      }
      ctx.bus.emit('MELEE_HIT', { attackerId: h.actor.id, targetId: z.actor.id, weaponKind: w.kind, damage: dmg, killed });
    } else if (t.human) {
      const dmg = meleeDamage(ctx, h, w);
      weaponWoundsHuman(ctx, h, t.human, w.kind, dmg);
      ctx.bus.emit('MELEE_HIT', { attackerId: h.actor.id, targetId: t.actor.id, weaponKind: w.kind, damage: dmg, killed: t.human.actor.dead });
    } else if (t.animal) {
      const dmg = meleeDamage(ctx, h, w);
      const killed = damageAnimal(ctx, t.animal, dmg, h.actor.id);
      ctx.bus.emit('MELEE_HIT', { attackerId: h.actor.id, targetId: t.actor.id, weaponKind: w.kind, damage: dmg, killed });
    }
  }
  if (hits > 0) {
    if (stealthKills > 0) emitSound(ctx, h.actor.pos, 'SNEAK_STEP', h.actor.id, 2);
    else emitSound(ctx, h.actor.pos, 'MELEE_HIT', h.actor.id, w.soundRadius);
    wearWeapon(ctx, h);
    return;
  }
  // Nothing alive in reach: a swing at a closed window smashes the glass.
  const a = h.actor;
  const lvl = viewLevel(a);
  for (const c of nearbyOpenings(ctx.state.world, a.pos.x, a.pos.y, lvl, w.range + 0.3, a.facing.x, a.facing.y)) {
    if (c.kind !== 'WINDOW') continue;
    const mx = c.ref.edge === 'N' ? c.ref.x + 0.5 : c.ref.x;
    const my = c.ref.edge === 'N' ? c.ref.y : c.ref.y + 0.5;
    if (angleTo(a.facing, mx - a.pos.x, my - a.pos.y) > degToRad(50)) continue;
    if (ctx.state.world.get(c.ref.edge === 'N' ? 'barricadeN' : 'barricadeW', c.ref.x, c.ref.y, c.ref.z) > 0) continue;
    if (!smashWindow(ctx.state.world, c.ref)) continue;
    emitSound(ctx, { x: mx, y: my, z: lvl }, 'WINDOW_SMASH', a.id);
    ctx.bus.emit('EDGE_BROKEN', { edge: c.ref, kind: 'WINDOW' });
    if (w.kind === 'UNARMED' && ctx.state.rng.chance(0.5)) {
      inflictWound(h.body, BodyRegionId.HandRight, 'LACERATION', ctx.state.rng);
      if (h === ctx.state.player) message(ctx, 'You cut your hand on the glass!', 'danger');
    } else if (h === ctx.state.player) message(ctx, 'The window shatters loudly.', 'warn');
    return;
  }
  if (h === ctx.state.player) swingAtParkedCar(ctx, ctx.state.player, w.range);
}

/** Returns true if there is a prone zombie to stomp or a standing target in shove reach. */
export function hasShoveTarget(ctx: SimContext, h: Human): boolean {
  if (h.actor.dead || isProne(h.actor)) return false;
  const a = h.actor;
  const lvl = viewLevel(a);
  const prone = ctx.state.zombies.some(
    (z) => !z.actor.dead && isProne(z.actor) && viewLevel(z.actor) === lvl
      && dist(a.pos.x, a.pos.y, z.actor.pos.x, z.actor.pos.y) <= 1.0
      && angleTo(a.facing, z.actor.pos.x - a.pos.x, z.actor.pos.y - a.pos.y) <= degToRad(65),
  );
  if (prone) return true;
  return meleeTargets(ctx, h, SHOVE_RANGE, 120, false).some((t) => !!t.zombie);
}

/** Spacebar: stomp a prone zombie's head, otherwise shove standing ones back. */
export function shoveOrStomp(ctx: SimContext, h: Human): 'STOMP' | 'SHOVE' | 'NONE' {
  if (h.combat.shoveCooldown > 0 || h.actor.dead || isProne(h.actor)) return 'NONE';
  const a = h.actor;
  const lvl = viewLevel(a);
  h.combat.shoveCooldown = SHOVE_COOLDOWN;
  spendEndurance(h.vitals, SHOVE_COST);
  const prone = ctx.state.zombies
    .filter((z) => !z.actor.dead && isProne(z.actor) && viewLevel(z.actor) === lvl)
    .map((z) => ({ z, d: dist(a.pos.x, a.pos.y, z.actor.pos.x, z.actor.pos.y) }))
    .filter((p) => p.d <= 1.0 && (p.d < 0.4 || angleTo(a.facing, p.z.actor.pos.x - a.pos.x, p.z.actor.pos.y - a.pos.y) <= degToRad(65)))
    .sort((p, q) => p.d - q.d);
  const stompTarget = prone[0];
  if (stompTarget) {
    const dmg = STOMP_BASE_DAMAGE * STOMP_HEAD_MULT * (h.vitals.endurance < LOW_ENDURANCE ? LOW_ENDURANCE_DAMAGE_MULT : 1);
    const killed = damageZombie(ctx, stompTarget.z, dmg, a.id, 0, 'BLUNT');
    ctx.bus.emit('STOMP', { attackerId: a.id, targetId: stompTarget.z.actor.id, killed });
    emitSound(ctx, a.pos, 'MELEE_HIT', a.id, 6);
    return 'STOMP';
  }
  const s = skillsOf(h);
  let any = false;
  for (const t of meleeTargets(ctx, h, SHOVE_RANGE, 120, false)) {
    const z = t.zombie;   // targets also hold animals (hunting); a shove only moves the dead
    if (!z || isProne(z.actor)) continue;
    any = true;
    const dx = z.actor.pos.x - a.pos.x;
    const dy = z.actor.pos.y - a.pos.y;
    const d = Math.max(0.01, Math.sqrt(dx * dx + dy * dy));
    z.actor.push = { x: (dx / d) * 3.2, y: (dy / d) * 3.2 };
    z.attackWindup = 0;
    z.attackCooldown = Math.max(z.attackCooldown, 0.6);
    const def = ZOMBIES[z.type];
    z.shoveHits = z.shoveDecay > 0 ? z.shoveHits + 1 : 1;
    z.shoveDecay = 4;
    let knocked = false;
    if (z.shoveHits >= def.shovesToKnockdown && ctx.state.rng.chance(SHOVE_KNOCKDOWN + 0.03 * skillLevel(s, 'Strength'))) {
      knockDown(z);
      knocked = true;
      z.shoveHits = 0;
    }
    ctx.bus.emit('SHOVE', { attackerId: a.id, targetId: z.actor.id, knockedDown: knocked });
  }
  return any ? 'SHOVE' : 'NONE';
}

/** Tick cooldowns and resolve pending swing impacts. */
export function updateCombat(ctx: SimContext, h: Human, dt: number, includeHumans: boolean): void {
  const c = h.combat;
  if (c.cooldown > 0) c.cooldown = Math.max(0, c.cooldown - dt);
  if (c.shoveCooldown > 0) c.shoveCooldown = Math.max(0, c.shoveCooldown - dt);
  if (c.windup > 0) {
    c.windup -= dt;
    if (c.windup <= 0) {
      c.windup = 0;
      if (!h.actor.dead) resolveMelee(ctx, h, includeHumans);
    }
  }
}
