import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, Human } from '../game_state';
import type { Container, ItemStack } from '../entities/inventory';
import { addItem, takeItem } from '../entities/inventory';
import { STASH_KITS } from '../../data/story_fragments';
import { addMapNote } from './map_notes';
import { inRect } from './world_builder';
import { compassWord, logStory, storyHash, storyOf } from './story_types';

/**
 * Annotated maps: reading one picks a real, unsearched container inside a
 * building elsewhere (deterministically from the map's seed), fills it with a
 * stash kit and pins it on the player's map.
 */

export const STASH_MIN_DIST = 40;
export const STASH_MAX_DIST = 320;

/** Every container in the world: active ones plus those parked in frozen county chunks. */
export function allContainers(state: GameState): Container[] {
  const out = [...state.containers];
  if (state.stream) for (const k of Object.keys(state.stream.frozen).sort()) out.push(...(state.stream.frozen[k]?.containers ?? []));
  return out;
}

/** The container a map with this seed marks, seen from (x, y); null if none qualifies. */
export function stashTarget(state: GameState, seed: number, x: number, y: number): Container | null {
  const taken = new Set(storyOf(state).stashes);
  const inBuilding = (c: Container): boolean => state.buildings.some((b) => inRect(b.rect, c.x, c.y));
  const pool = (min: number): Container[] => allContainers(state).filter((c) => {
    if (c.searched || taken.has(c.id) || c.z !== 0) return false;
    const d = Math.hypot(c.x - x, c.y - y);
    return d >= min && d <= STASH_MAX_DIST && inBuilding(c);
  });
  let cands = pool(STASH_MIN_DIST);
  if (cands.length === 0) cands = pool(12);
  if (cands.length === 0) return null;
  let best: Container | null = null;
  let bestH = Infinity;
  for (const c of cands) {
    const h = storyHash(seed, c.id);
    if (h < bestH || (h === bestH && best && c.id < best.id)) { bestH = h; best = c; }
  }
  return best;
}

export function markStash(ctx: SimContext, h: Human, stack: ItemStack): void {
  const s = ctx.state;
  const seed = stack.seed ?? 0;
  const p = h.actor.pos;
  const c = stashTarget(s, seed, p.x, p.y);
  if (!c) {
    if (h === s.player) message(ctx, 'The pencil marks are smudged beyond reading. Whatever was circled is long gone.', 'warn');
    return;
  }
  for (const it of STASH_KITS[seed % STASH_KITS.length] ?? []) addItem(c.items, it.itemId, it.count);
  c.name = 'Hidden Stash';
  storyOf(s).stashes.push(c.id);
  const idx = h.inventory.items.lastIndexOf(stack);
  if (idx >= 0) h.inventory.items.splice(idx, 1);
  else takeItem(h.inventory.items, stack.itemId, 1);
  const dir = compassWord(p.x, p.y, c.x, c.y);
  const dist = Math.round(Math.hypot(c.x - p.x, c.y - p.y));
  addMapNote(s, { x: c.x, y: c.y, text: 'Stash (annotated map)', icon: 'LOOT', color: '#e8c050' });
  const text = `A circled spot ${dist} tiles to the ${dir}: "supplies — under the floor". Marked on your map (M).`;
  if (h === s.player) {
    message(ctx, text, 'good');
    logStory(s, 'NOTE', text);
  }
}
