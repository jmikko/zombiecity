import { BodyRegionId, type WoundType } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { Human, NpcState, ZombieState } from '../game_state';
import { riseAsZombie, willRise } from '../world/fallen';
import { allocId, livingHumans, findHuman } from '../game_state';
import { addItem } from '../entities/inventory';
import { inflictWound, REGION_NAMES, REGION_ORDER } from '../entities/body_health';
import { ZOMBIES, KNOCKDOWN_TIME, BLOAT_RADIUS, BLOAT_INFECTION } from '../../data/zombies_registry';
import { rollProtection, hasFaceGuard } from '../entities/wearables';
import { ITEMS, type WeaponKind } from '../../data/items_registry';
import { faceToward } from '../entities/actor';
import { difficultyOf } from '../settings';

/** Shared damage application for zombies and humans. */

export function knockDown(z: ZombieState): void {
  z.actor.proneTimer = KNOCKDOWN_TIME;
  z.attackWindup = 0;
  if (z.ai.mode !== 'PRONE') z.ai.resumeMode = z.ai.mode === 'ATTACK' ? 'PURSUE' : z.ai.mode;
  z.ai.mode = 'PRONE';
}

/** A hit this heavy (after armour) interrupts a zombie's lunge; it can't strike again for STAGGER_SECONDS. */
export const STAGGER_DAMAGE = 1.2;
export const STAGGER_SECONDS = 0.6;

/** Apply damage to a zombie. Returns true if it died. */
export function damageZombie(
  ctx: SimContext, z: ZombieState, amount: number, attackerId: number, knockdownChance: number, kind?: WeaponKind,
): boolean {
  if (z.actor.dead) return false;
  const def = ZOMBIES[z.type];
  z.hp -= amount * (kind ? def.armor?.[kind] ?? 1 : 1);
  if (z.hp <= 0) {
    z.hp = 0;
    z.actor.dead = true;
    z.actor.vel = { x: 0, y: 0 };
    z.ai.path = [];
    ctx.bus.emit('ZOMBIE_KILLED', { zombieId: z.actor.id, killerId: attackerId });
    const killer = findHuman(ctx.state, attackerId);
    if (killer) killer.vitals.stress = Math.min(100, killer.vitals.stress + 4);
    if (def.burst) burstBloater(ctx, z);
    return true;
  }
  if ((z.type === 'SHAMBLER' || z.type === 'SPRINTER') && (amount >= 1.2 || kind === 'BLUNT') && ctx.state.rng.chance(0.35)) {
    z.type = 'CRAWLER';
    z.actor.radius = ZOMBIES.CRAWLER.radius;
    z.actor.stance = 'PRONE';
    z.actor.proneTimer = 0;
    if (attackerId === ctx.state.player.actor.id) {
      message(ctx, "You shattered the zombie's legs! It crawls now.", 'good');
    }
  } else if (!def.permanentlyProne && z.actor.proneTimer <= 0 && knockdownChance > 0 && ctx.state.rng.chance(knockdownChance)) {
    knockDown(z);
  }
  // A heavy blow staggers: it breaks a lunge that is winding up and buys a moment before the next.
  if (z.attackWindup > 0 && amount * (kind ? def.armor?.[kind] ?? 1 : 1) >= STAGGER_DAMAGE) {
    z.attackWindup = 0;
    z.attackCooldown = Math.max(z.attackCooldown, STAGGER_SECONDS);
  }
  // Being hit always alerts the zombie to its attacker.
  if (z.ai.mode === 'DORMANT' || z.ai.mode === 'WANDER' || z.ai.mode === 'INVESTIGATE_SOUND') {
    z.ai.mode = 'PURSUE';
    z.ai.targetId = attackerId;
    z.ai.needsPath = true;
  }
  return false;
}

/** A bloater pops: infectious bile splashes everyone close by without a face guard. */
function burstBloater(ctx: SimContext, z: ZombieState): void {
  const a = z.actor;
  emitSound(ctx, a.pos, 'BLOAT', a.id);
  for (const h of livingHumans(ctx.state)) {
    if (Math.round(h.actor.pos.z) !== Math.round(a.pos.z)) continue;
    if (Math.hypot(h.actor.pos.x - a.pos.x, h.actor.pos.y - a.pos.y) > BLOAT_RADIUS) continue;
    h.vitals.sickness = Math.min(100, h.vitals.sickness + 30);
    const guarded = hasFaceGuard(h);
    if (!guarded && ctx.state.rng.chance(BLOAT_INFECTION)) h.body.zombieInfected = true;
    if (h === ctx.state.player) {
      message(ctx, guarded ? 'The bloater bursts — bile splatters across your visor.' : 'The bloater bursts all over you! You feel sick…', guarded ? 'warn' : 'danger');
    }
  }
}

const DEFAULT_REGION_WEIGHTS: [BodyRegionId, number][] = [
  [BodyRegionId.HandLeft, 9], [BodyRegionId.HandRight, 9], [BodyRegionId.ArmLeft, 11], [BodyRegionId.ArmRight, 11],
  [BodyRegionId.TorsoUpper, 14], [BodyRegionId.TorsoLower, 10], [BodyRegionId.Neck, 4], [BodyRegionId.Head, 5],
  [BodyRegionId.LegLeft, 8], [BodyRegionId.LegRight, 8], [BodyRegionId.FootLeft, 5], [BodyRegionId.FootRight, 5],
];

export function pickRegion(ctx: SimContext, allowed: BodyRegionId[] | null): BodyRegionId {
  const pool = allowed ? DEFAULT_REGION_WEIGHTS.filter(([id]) => allowed.includes(id)) : DEFAULT_REGION_WEIGHTS;
  return ctx.state.rng.weighted(pool, ([, w]) => w)[0];
}

export function killHumanIfDead(ctx: SimContext, h: Human, cause: string): void {
  if (h.actor.dead || h.body.health > 0) return;
  h.actor.dead = true;
  h.actor.vel = { x: 0, y: 0 };
  h.action = null;
  if (h !== ctx.state.player && willRise(ctx.state, h, cause)) {
    // Killed by the dead or infected: the body will get up again, gear and all (world/fallen.ts).
    riseAsZombie(ctx.state, h as NpcState);
  } else if (h !== ctx.state.player) {
    // Survivors leave their gear behind on the body.
    const items = h.inventory.items.map((s) => ({ ...s }));
    const ammo = h.equipped ? ITEMS.get(h.equipped)?.weapon?.ammoItem : undefined;
    if (ammo && h.loadedAmmo > 0) addItem(items, ammo, h.loadedAmmo);
    h.inventory.items = [];
    ctx.state.containers.push({
      id: allocId(ctx.state), x: Math.floor(h.actor.pos.x), y: Math.floor(h.actor.pos.y), z: Math.round(h.actor.pos.z),
      name: `Body of ${h.name}`, items, searched: false,
    });
  }
  ctx.bus.emit('ACTOR_DIED', { actorId: h.actor.id, cause });
}

/** A zombie's grab/bite connects with a human: create a specific wound. */
export function zombieWoundsHuman(ctx: SimContext, z: ZombieState, victim: Human): void {
  const def = ZOMBIES[z.type];
  const rng = ctx.state.rng;
  const regionId = pickRegion(ctx, def.targetRegions);
  let type: WoundType;
  if (z.type === 'BRUTE' && rng.chance(0.12)) type = 'FRACTURE';
  else {
    // Difficulty scales how nasty wounds on the player are (bites / lacerations more likely).
    const harsh = victim === ctx.state.player ? difficultyOf(ctx.state.settings).damageTakenMult : 1;
    const roll = rng.next() / (def.damageMult * harsh);
    type = roll < 0.18 ? 'BITE' : roll < 0.5 ? 'LACERATION' : 'SCRATCH';
  }
  const blocked = rollProtection(ctx, victim, regionId, type);
  if (blocked) {
    if (victim === ctx.state.player) message(ctx, `Your ${blocked.toLowerCase()} stops the ${type === 'BITE' ? 'bite' : 'claws'}!`, 'good');
    return;
  }
  const w = inflictWound(victim.body, regionId, type, rng, { infectious: true });
  ctx.bus.emit('WOUND_INFLICTED', { victimId: victim.actor.id, region: regionId, type, infectious: w.causesZombieInfection, source: def.name });
  if (victim === ctx.state.player) {
    message(ctx, `A ${def.name.toLowerCase()} ${type === 'BITE' ? 'bites' : 'claws'} your ${REGION_NAMES[regionId].toLowerCase()}! (${type.toLowerCase().replace('_', ' ')})`, 'danger');
  }
  victim.action = null;
  killHumanIfDead(ctx, victim, `Killed by a ${def.name}`);
}

/**
 * Weapon damage units → human health, so weapons rank against people as they do against zombies
 * (a shambler has 3 units): a 9mm chest hit takes ~65 of 100, a headshot kills outright.
 */
export const HUMAN_DAMAGE_SCALE = 28;
/** Where a hit lands matters: heads and necks are lethal, hands and feet are not. */
export const HIT_REGION_MULT: Record<BodyRegionId, number> = {
  [BodyRegionId.Head]: 3, [BodyRegionId.Neck]: 2.5, [BodyRegionId.TorsoUpper]: 1.2, [BodyRegionId.TorsoLower]: 1,
  [BodyRegionId.ArmLeft]: 0.6, [BodyRegionId.ArmRight]: 0.6, [BodyRegionId.HandLeft]: 0.4, [BodyRegionId.HandRight]: 0.4,
  [BodyRegionId.LegLeft]: 0.7, [BodyRegionId.LegRight]: 0.7, [BodyRegionId.FootLeft]: 0.4, [BodyRegionId.FootRight]: 0.4,
};
/** Body shots: the firearm headshot roll decides the head separately. */
const BODY_SHOT_REGIONS = REGION_ORDER.filter((r) => r !== BodyRegionId.Head);
/** Share of the impact that still lands when clothing or armour stops the wound. */
const BLOCKED_IMPACT = 0.35;

/** A human weapon hits another human. `damage` is the weapon's raw damage (no headshot multiplier). */
export function weaponWoundsHuman(
  ctx: SimContext, attacker: Human, victim: Human, kind: WeaponKind, damage: number, headshot = false,
): void {
  const rng = ctx.state.rng;
  const regionId = headshot ? BodyRegionId.Head : pickRegion(ctx, kind === 'FIREARM' ? BODY_SHOT_REGIONS : null);
  let impact = damage * HUMAN_DAMAGE_SCALE * HIT_REGION_MULT[regionId];
  if (victim === ctx.state.player) impact *= difficultyOf(ctx.state.settings).damageTakenMult;
  let type: WoundType | null = null;
  if (kind === 'FIREARM') type = 'DEEP_WOUND';
  else if (kind === 'BLADE') type = rng.chance(0.3) ? 'DEEP_WOUND' : 'LACERATION';
  else if (kind === 'BLUNT') type = rng.chance(0.1) ? 'FRACTURE' : rng.chance(0.3) ? 'LACERATION' : null;
  if (type && rollProtection(ctx, victim, regionId, type)) {
    type = null;
    impact *= BLOCKED_IMPACT;
  }
  if (type) {
    // The wound's own damage is part of the impact (and its floor).
    const before = victim.body.health;
    inflictWound(victim.body, regionId, type, rng);
    impact -= before - victim.body.health;
    ctx.bus.emit('WOUND_INFLICTED', { victimId: victim.actor.id, region: regionId, type, infectious: false, source: attacker.name });
  }
  victim.body.health = Math.max(0, victim.body.health - Math.max(0, impact));
  faceToward(victim.actor, attacker.actor.pos.x, attacker.actor.pos.y);
  emitSound(ctx, victim.actor.pos, 'MELEE_HIT', attacker.actor.id);
  if (victim === ctx.state.player) message(ctx, `${attacker.name} hits your ${REGION_NAMES[regionId].toLowerCase()}!`, 'danger');
  for (const n of ctx.state.npcs) {
    if (n !== victim || attacker !== ctx.state.player || n.hostile) continue;
    if (n.companion) { message(ctx, `${n.name}: "Hey! Watch where you swing!"`, 'warn'); continue; }
    n.hostile = true;
    message(ctx, `${n.name} turns hostile!`, 'warn');
  }
  killHumanIfDead(ctx, victim, `Killed by ${attacker.name}`);
}
