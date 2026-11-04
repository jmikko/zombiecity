import type { SimContext } from '../context';
import { message } from '../context';
import { XP_AWARDS, SKILLS, type SkillId } from '../../data/skills_registry';
import { grantXp } from './skills_tracker';
import { humanLoadRatio } from './wearables';
import { skillLevel } from './skills_tracker';
import { viewLevel } from './actor';
import { dist2 } from '../../core/vec';

/** Learn-by-doing: translate sim events and activity into player XP. */

export function award(ctx: SimContext, skill: SkillId, amount: number): void {
  const p = ctx.state.player;
  const lvl = grantXp(p.skills, skill, amount);
  if (lvl !== null) {
    ctx.bus.emit('LEVEL_UP', { actorId: p.actor.id, skill, level: lvl });
    const name = SKILLS.find((s) => s.id === skill)?.name ?? skill;
    message(ctx, `${name} increased to level ${lvl}!`, 'good');
  }
}

export function attachSkillHooks(ctx: SimContext): void {
  const pid = (): number => ctx.state.player.actor.id;
  ctx.bus.on('MELEE_HIT', (e) => {
    if (e.attackerId !== pid()) return;
    if (e.weaponKind === 'BLUNT') award(ctx, 'Blunt', XP_AWARDS.MELEE_HIT_WEAPON);
    if (e.weaponKind === 'BLADE') award(ctx, 'Blade', XP_AWARDS.MELEE_HIT_WEAPON);
    award(ctx, 'Strength', XP_AWARDS.MELEE_HIT_STRENGTH);
  });
  ctx.bus.on('MELEE_SWING', (e) => {
    if (e.attackerId === pid() && e.endurance > 50) award(ctx, 'Fitness', XP_AWARDS.FITNESS_PER_SWING);
  });
  ctx.bus.on('SHOT_HIT', (e) => {
    if (e.shooterId === pid()) award(ctx, 'Firearms', XP_AWARDS.SHOT_LANDED);
  });
  ctx.bus.on('PLANK_NAILED', (e) => {
    if (e.actorId === pid()) award(ctx, 'Carpentry', XP_AWARDS.PLANK_NAILED);
  });
  ctx.bus.on('CRATE_BUILT', (e) => {
    if (e.actorId === pid()) award(ctx, 'Carpentry', XP_AWARDS.CRATE_BUILT);
  });
  ctx.bus.on('MEDICAL_APPLIED', (e) => {
    if (e.actorId === pid() && e.action !== 'REMOVE_BANDAGE') award(ctx, 'FirstAid', XP_AWARDS.FIRST_AID);
  });
}

/** Per-tick activity XP: sprinting, heavy loads, sneaking near unaware zombies. */
export function trackPassiveSkills(ctx: SimContext, dt: number): void {
  const p = ctx.state.player;
  const a = p.actor;
  if (a.dead) return;
  const moving = Math.abs(a.vel.x) + Math.abs(a.vel.y) > 0.05;
  if (!moving) return;
  if (a.stance === 'SPRINT' && p.vitals.endurance > 50) award(ctx, 'Fitness', XP_AWARDS.FITNESS_PER_SEC * dt);
  if (humanLoadRatio(p, skillLevel(p.skills, 'Strength')) > 0.6) award(ctx, 'Strength', XP_AWARDS.STRENGTH_LOAD_PER_SEC * dt);
  if (a.stance === 'SNEAK') {
    const lvl = viewLevel(a);
    const unawareNearby = ctx.state.zombies.some((z) =>
      !z.actor.dead && viewLevel(z.actor) === lvl && z.ai.targetId !== a.id &&
      dist2(a.pos.x, a.pos.y, z.actor.pos.x, z.actor.pos.y) <= 144);
    if (unawareNearby) award(ctx, 'Sneaking', XP_AWARDS.SNEAK_PER_SEC * dt);
  }
}
