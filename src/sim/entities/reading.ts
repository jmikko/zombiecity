import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, Human } from '../game_state';
import { SeenState } from '../../core/types';
import { ITEMS } from '../../data/items_registry';
import { adjustMood } from './body_condition_update';
import { countOf, removeItem } from './inventory';
import { startAction } from './actions';
import { viewLevel } from './actor';
import { finishStoryReading } from '../world/story_notes';

/**
 * Reading literature: magazines (reduce boredom) and skill books (grant XP boost).
 * Reading cannot begin or continue if any living zombie is within line of sight.
 */

export function canSeeZombie(state: GameState, h: Human): boolean {
  if (h !== state.player) return false;
  const hLvl = viewLevel(h.actor);
  for (const z of state.zombies) {
    if (z.actor.dead) continue;
    const zx = Math.floor(z.actor.pos.x);
    const zy = Math.floor(z.actor.pos.y);
    const zl = viewLevel(z.actor);
    if (zl === hLvl && state.world.seen(zx, zy, zl) === SeenState.VISIBLE) {
      return true;
    }
  }
  return false;
}

export function startReading(ctx: SimContext, h: Human, itemId: string): boolean {
  if (countOf(h.inventory.items, itemId) < 1) return false;
  const def = ITEMS.get(itemId);
  if (!def || !def.reading) return false;

  if (canSeeZombie(ctx.state, h)) {
    if (h === ctx.state.player) message(ctx, 'Cannot read with zombies in sight!', 'warn');
    return false;
  }

  // Duration in sim seconds: 1 sim second = 1 game minute (e.g. 30 sim-s = 30 game-min)
  const duration = def.reading.minutes;
  startAction(h, { kind: 'READ', duration, itemId });
  if (h === ctx.state.player) message(ctx, `Reading ${def.name}…`);
  return true;
}

export function finishReading(ctx: SimContext, h: Human, itemId: string): void {
  const def = ITEMS.get(itemId);
  if (!def || !def.reading) return;
  if (finishStoryReading(ctx, h, itemId)) return;
  if (h === ctx.state.player) adjustMood(ctx.state.player, def.reading.boredom > 0 ? -10 : -5, ctx.state.clock.totalSeconds);

  if (def.reading.boredom > 0) {
    // Magazine
    h.vitals.boredom = Math.max(0, h.vitals.boredom - def.reading.boredom);
    removeItem(h.inventory.items, itemId, 1);
    if (h === ctx.state.player) message(ctx, `Finished reading ${def.name}. Boredom relieved.`, 'good');
  } else if (def.reading.skill) {
    // Skill book
    if (h === ctx.state.player) {
      const p = ctx.state.player;
      p.skills.readBooks ??= [];
      if (!p.skills.readBooks.includes(itemId)) {
        p.skills.readBooks.push(itemId);
      }
    }
    const skillName = def.reading.skill;
    const lo = def.reading.minLevel ?? 0;
    const hi = def.reading.maxLevel ?? 3;
    if (h === ctx.state.player) {
      message(ctx, `Finished reading ${def.name}. ${skillName} XP ×3 while level ${lo}–${hi}.`, 'good');
    }
  }
}
