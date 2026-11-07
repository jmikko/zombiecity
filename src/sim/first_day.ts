import type { SimContext } from './context';
import { message } from './context';
import type { GameState } from './game_state';
import { ITEMS } from '../data/items_registry';
import { barricadeHp } from './world/tile_flags';
import { storyOf } from './world/story_types';

/**
 * First-day goals for sandbox runs. A new survivor wakes at home with no
 * direction; this gives the opening hours a shape that teaches the core loop:
 * arm yourself, scavenge, fortify, and sleep in a bed to make a base (which
 * starts the base tiers). An opening line frames the situation; each goal
 * is announced when done, then the list goes away. Never in campaign or tutorial.
 */

export interface Goal { id: string; text: string; done: boolean; }

const GOAL_IDS = ['weapon', 'search', 'board', 'base'] as const;
const INTRO_BIT = 1 << 7;
export const SEARCH_GOAL = 6;
export const BOARD_GOAL = 2;
const CHECK_TICKS = 30;

export const firstDayActive = (s: GameState): boolean =>
  s.settings.mode !== 'CAMPAIGN' && (s.mapKind === 'county' || s.mapKind === 'neighborhood') && !s.campaign;

/** Planked doors / windows in the player's current building (or base). */
function boardedEdges(s: GameState): number {
  const a = s.player.actor;
  const id = s.story?.baseId || s.world.get('buildingId', Math.floor(a.pos.x), Math.floor(a.pos.y), a.level);
  const b = id ? s.buildings.find((it) => it.id === id) : null;
  if (!b) return 0;
  let n = 0;
  for (let z = 0; z < Math.max(1, b.floors); z++) {
    for (let y = b.rect.y0; y <= b.rect.y1; y++) {
      for (let x = b.rect.x0; x <= b.rect.x1; x++) n += (barricadeHp(s.world, x, y, z, 'N') > 0 ? 1 : 0) + (barricadeHp(s.world, x, y, z, 'W') > 0 ? 1 : 0);
    }
  }
  return n;
}

function met(s: GameState, id: (typeof GOAL_IDS)[number]): boolean {
  switch (id) {
    case 'weapon': { const w = s.player.equipped ? ITEMS.get(s.player.equipped)?.weapon : undefined; return !!w && w.kind !== 'UNARMED'; }
    case 'search': return s.stats.containersSearched >= SEARCH_GOAL;
    case 'board': return boardedEdges(s) >= BOARD_GOAL;
    case 'base': return !!s.story?.baseId;
  }
}

const TEXT: Record<(typeof GOAL_IDS)[number], string> = {
  weapon: 'Find a weapon and hold it (Inventory: Equip)',
  search: `Search ${SEARCH_GOAL} containers for supplies (F)`,
  board: `Board up ${BOARD_GOAL} doors or windows at home (B: hammer, nails, planks)`,
  base: 'Sleep in a bed to make that house your base',
};
const DONE: Record<(typeof GOAL_IDS)[number], string> = {
  weapon: 'Armed. Swing with the left mouse button; Space shoves them off you.',
  search: 'Good haul. Keep an eye on hunger and thirst — food spoils, water runs out.',
  board: 'Boarded up. Two planks block their view; four make them work for it.',
  base: 'This is your base now. Fortify and stock it to raise its tier — see the clock panel.',
};

/** The goals and whether each is done (pure). */
export function firstDayGoals(s: GameState): Goal[] {
  const mask = s.story?.goals ?? 0;
  return GOAL_IDS.map((id, i) => ({ id, text: TEXT[id], done: (mask & (1 << i)) !== 0 }));
}

export const allGoalsDone = (s: GameState): boolean => firstDayGoals(s).every((g) => g.done);

export function updateFirstDay(ctx: SimContext): void {
  const s = ctx.state;
  if (s.tick % CHECK_TICKS !== 1 || !firstDayActive(s) || s.player.actor.dead) return;
  const mask = s.story?.goals ?? 0;
  if (mask === (1 << GOAL_IDS.length) - 1 + INTRO_BIT) return;
  const story = storyOf(s);
  if (!(mask & INTRO_BIT)) {
    story.goals = mask | INTRO_BIT;
    message(ctx, 'Day 1. The radio says stay indoors, but this house will not hold forever. Before dark: find a weapon, gather supplies and board up.', 'warn');
  }
  GOAL_IDS.forEach((id, i) => {
    const bit = 1 << i;
    if ((story.goals ?? 0) & bit || !met(s, id)) return;
    story.goals = (story.goals ?? 0) | bit;
    message(ctx, `✔ ${DONE[id]}`, 'good');
    if (allGoalsDone(s)) message(ctx, 'You are set up for now. From here on it is just you, the county and the dead. Survive.', 'good');
  });
}
