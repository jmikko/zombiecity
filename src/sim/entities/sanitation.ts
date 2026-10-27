import type { SimContext } from '../context';
import { message, emitSound } from '../context';
import type { GameState, Human, ZombieState } from '../game_state';
import { livingHumans } from '../game_state';
import { countOf } from './inventory';
import { viewLevel } from './actor';
import { isIndoors } from './body_temperature';
import { canCook } from './utilities';
import { grantXp } from './skills_tracker';

export type CorpseStage = 'FRESH' | 'BLOATED' | 'ROTTING' | 'SKELETON';

export const STAGE_BLOATED_AGE = 2880;   // 2 game days in sim seconds
export const STAGE_ROTTING_AGE = 7200;   // 5 game days
export const STAGE_SKELETON_AGE = 14400; // 10 game days

export function corpseStage(age: number): CorpseStage {
  if (age < STAGE_BLOATED_AGE) return 'FRESH';
  if (age < STAGE_ROTTING_AGE) return 'BLOATED';
  if (age < STAGE_SKELETON_AGE) return 'ROTTING';
  return 'SKELETON';
}

export function updateCorpseMiasma(ctx: SimContext, dtGame: number): void {
  const s = ctx.state;
  for (const h of livingHumans(s)) {
    const a = h.actor;
    const lvl = viewLevel(a);
    let rottingCount = 0;
    for (const z of s.zombies) {
      if (!z.actor.dead || viewLevel(z.actor) !== lvl) continue;
      if (corpseStage(z.corpseAge) !== 'ROTTING') continue;
      const d = Math.hypot(z.actor.pos.x - a.pos.x, z.actor.pos.y - a.pos.y);
      if (d <= 3.5) rottingCount++;
    }
    if (rottingCount >= 2) {
      h.vitals.sickness = Math.min(100, (h.vitals.sickness ?? 0) + (dtGame / 3600) * 2.5);
      if (isIndoors(s, h)) {
        h.vitals.stress = Math.min(100, (h.vitals.stress ?? 0) + (dtGame / 3600) * 3.5);
      }
    }
  }
}

export function buryCorpse(ctx: SimContext, h: Human, zombieId: number): boolean {
  const hasTool = countOf(h.inventory.items, 'Shovel') > 0 || countOf(h.inventory.items, 'Trowel') > 0 || h.equipped === 'Shovel' || h.equipped === 'Trowel';
  if (!hasTool) {
    message(ctx, 'You need a Shovel or Garden Trowel to bury a corpse.', 'warn');
    return false;
  }
  const idx = ctx.state.zombies.findIndex((z) => z.actor.id === zombieId && z.actor.dead);
  if (idx < 0) {
    message(ctx, 'No dead body nearby to bury.', 'warn');
    return false;
  }
  ctx.state.zombies.splice(idx, 1);
  emitSound(ctx, h.actor.pos, 'HAMMERING', h.actor.id, 6);
  if ('skills' in h && (h as any).skills) {
    grantXp((h as any).skills, 'Farming', 25);
  }
  message(ctx, 'Buried the decomposing corpse in an unmarked grave. Safehouse sanitation restored.', 'good');
  corpseHandled(ctx);
  return true;
}

export function burnCorpse(ctx: SimContext, h: Human, zombieId: number): boolean {
  const hasHeat = canCook(ctx.state, h) || countOf(h.inventory.items, 'Lighter') > 0 || countOf(h.inventory.items, 'Matches') > 0;
  if (!hasHeat) {
    message(ctx, 'You need a campfire, lighter or matches to incinerate a corpse.', 'warn');
    return false;
  }
  const idx = ctx.state.zombies.findIndex((z) => z.actor.id === zombieId && z.actor.dead);
  if (idx < 0) {
    message(ctx, 'No corpse found to burn.', 'warn');
    return false;
  }
  ctx.state.zombies.splice(idx, 1);
  emitSound(ctx, h.actor.pos, 'FIRE', h.actor.id, 10);
  message(ctx, 'Incinerated the infected corpse to ash.', 'good');
  corpseHandled(ctx);
  return true;
}

/** The sanitation tutorial page completes once a corpse has been buried or burned. */
function corpseHandled(ctx: SimContext): void {
  const t = ctx.state.tutorial;
  if (t?.step === 'CORPSE_SANITATION') t.progress = Math.max(t.progress, 1);
}

const canDig = (h: Human): boolean => ['Shovel', 'Trowel'].some((id) => countOf(h.inventory.items, id) > 0 || h.equipped === id);
const canBurn = (state: GameState, h: Human): boolean => countOf(h.inventory.items, 'Lighter') > 0 || countOf(h.inventory.items, 'Matches') > 0 || canCook(state, h);
const STAGE_TEXT: Record<CorpseStage, string> = { FRESH: 'fresh', BLOATED: 'bloated', ROTTING: 'rotting', SKELETON: 'skeletal' };

/** F prompt on a zombie corpse: bury with a shovel or trowel, otherwise burn with a lighter. */
export function corpseLabel(state: GameState, h: Human, z: ZombieState): string {
  const stage = STAGE_TEXT[corpseStage(z.corpseAge)];
  if (canDig(h)) return `Bury the ${stage} corpse (shovel)`;
  if (canBurn(state, h)) return `Burn the ${stage} corpse (lighter)`;
  return `A ${stage} corpse: bury it with a Shovel or Trowel, or burn it with a Lighter`;
}

/** F on a corpse: bury it if you can dig, else burn it if you have fire, else say what is needed. */
export function useCorpse(ctx: SimContext, h: Human, zombieId: number): void {
  if (canDig(h)) buryCorpse(ctx, h, zombieId);
  else if (canBurn(ctx.state, h)) burnCorpse(ctx, h, zombieId);
  else message(ctx, 'Bury the body with a Shovel or Garden Trowel, or burn it with a Lighter or Matches. Rotting bodies make everyone nearby sick.', 'warn');
}
