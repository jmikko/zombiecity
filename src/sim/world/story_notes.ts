import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, Human } from '../game_state';
import { BUILDINGS, type BuildingKind } from '../../data/buildings_registry';
import { ITEMS } from '../../data/items_registry';
import { DIARY_ENTRIES, LAST_MESSAGES, NOTE_EVENTS, NOTE_HINTS, NOTE_NAMES, NOTE_OPENINGS } from '../../data/story_fragments';
import type { BuildingPlan } from './building_gen';
import type { ContainerSpawn } from './map_types';
import { inRect } from './world_builder';
import { compassWord, logStory, storyHash } from './story_types';
import { markStash } from './story_stash';

/**
 * Environmental storytelling: seeded notes, diaries and last messages placed
 * in homes at generation time (their text is assembled from template
 * fragments when read), and annotated maps that mark a real stash.
 */

const HOMES = new Set(['HOUSE', 'APARTMENTS', 'FARMHOUSE', 'CABIN', 'TRAILER', 'MOTEL']);
const WORK = new Set(['HOSPITAL', 'CLINIC', 'POLICE_STATION', 'SCHOOL', 'LIBRARY', 'BAR', 'OFFICE', 'FIRE_STATION']);

/**
 * Drop story items into generated containers: ~30 % of homes get a note or a diary,
 * some workplaces a last message, ~6 % of buildings an annotated map. Uses its own hash
 * (no RNG draws), so the rest of the generated map is unchanged.
 */
export function addStoryLoot(key: number, plans: readonly BuildingPlan[], containers: ContainerSpawn[], home?: BuildingPlan | null): void {
  // Story items rolled from loot tables get their seed here too.
  for (const c of containers) c.loot.forEach((s, i) => { if (s.seed === undefined && ITEMS.get(s.itemId)?.reading?.story) s.seed = storyHash(key, c.x, c.y, c.z * 64 + i); });
  for (const b of plans) {
    if (b === home) continue;
    const inside = containers.filter((c) => inRect(b.rect, c.x, c.y));
    if (inside.length === 0) continue;
    const h = storyHash(key, b.id);
    const target = inside[h % inside.length] as ContainerSpawn;
    const roll = (storyHash(key, b.id, 3) % 1000) / 1000;
    const seed = storyHash(key, b.id, 5);
    if (HOMES.has(b.kind) && roll < 0.3) target.loot.push({ itemId: roll < 0.1 ? 'Diary' : 'Note', count: 1, seed });
    else if (WORK.has(b.kind) && roll < 0.2) target.loot.push({ itemId: 'LastMessage', count: 1, seed });
    if ((storyHash(key, b.id, 11) % 1000) / 1000 < 0.06) {
      const other = inside[storyHash(key, b.id, 13) % inside.length] as ContainerSpawn;
      other.loot.push({ itemId: 'AnnotatedMap', count: 1, seed: storyHash(key, b.id, 17) });
    }
  }
}

const pickOf = <T>(arr: readonly T[], h: number): T => arr[h % arr.length] as T;

/** A real non-home building a hint can point at, picked by seed among the 12 nearest. */
function hintPlace(state: GameState, seed: number, x: number, y: number): { place: string; dir: string } {
  const cands = state.buildings
    .filter((b) => !HOMES.has(b.kind))
    .map((b) => ({ b, d: Math.hypot((b.rect.x0 + b.rect.x1) / 2 - x, (b.rect.y0 + b.rect.y1) / 2 - y) }))
    .filter((c) => c.d > 8)
    .sort((p, q) => p.d - q.d || p.b.id - q.b.id)
    .slice(0, 12);
  if (cands.length === 0) return { place: 'old gas station', dir: 'east' };
  const b = pickOf(cands, seed).b;
  const name = BUILDINGS[b.kind as BuildingKind]?.name.toLowerCase() ?? b.kind.toLowerCase();
  return { place: name, dir: compassWord(x, y, (b.rect.x0 + b.rect.x1) / 2, (b.rect.y0 + b.rect.y1) / 2) };
}

function fill(t: string, v: Record<string, string>): string {
  return t.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? k);
}

/** The text of a story item with this seed, read at (x, y). */
export function storyText(state: GameState, kind: 'NOTE' | 'DIARY' | 'LAST_MESSAGE', seed: number, x: number, y: number): string {
  const day = String(1 + (seed % 3));
  const name = pickOf(NOTE_NAMES, storyHash(seed, 1));
  const hint = hintPlace(state, storyHash(seed, 2), x, y);
  const v = { name, day, ...hint };
  if (kind === 'LAST_MESSAGE') return `“${fill(pickOf(LAST_MESSAGES, storyHash(seed, 3)), v)}” — ${name}`;
  if (kind === 'DIARY') {
    const a = storyHash(seed, 4) % DIARY_ENTRIES.length;
    const b = (a + 1 + (storyHash(seed, 5) % (DIARY_ENTRIES.length - 1))) % DIARY_ENTRIES.length;
    return `${name}'s diary: “${fill(DIARY_ENTRIES[a] as string, v)} … ${fill(DIARY_ENTRIES[b] as string, v)}”`;
  }
  return `“${fill(pickOf(NOTE_OPENINGS, storyHash(seed, 6)), v)} ${pickOf(NOTE_EVENTS, storyHash(seed, 7))} ${fill(pickOf(NOTE_HINTS, storyHash(seed, 8)), v)}”`;
}

/**
 * Finish reading a story item (called from the READ action). Returns false for
 * other literature. Notes stay in the inventory (re-readable); maps are used up.
 */
export function finishStoryReading(ctx: SimContext, h: Human, itemId: string): boolean {
  const kind = ITEMS.get(itemId)?.reading?.story;
  if (!kind) return false;
  const s = ctx.state;
  const stack = [...h.inventory.items].reverse().find((it) => it.itemId === itemId);
  if (!stack) return true;
  stack.seed ??= storyHash(s.seed, h.actor.id, s.tick);
  const p = h.actor.pos;
  if (kind === 'MAP') {
    markStash(ctx, h, stack);
    return true;
  }
  const text = storyText(s, kind, stack.seed, p.x, p.y);
  if (h === s.player) {
    message(ctx, text, 'info');
    logStory(s, 'NOTE', text);
    h.vitals.stress = Math.min(100, h.vitals.stress + (kind === 'LAST_MESSAGE' ? 3 : 1));
  }
  return true;
}
