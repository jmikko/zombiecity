import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState } from '../game_state';
import type { BuildingInfo } from '../world/map_types';
import { barricadeHp } from '../world/tile_flags';
import { isPowered } from '../world/environment';
import { ITEMS } from '../../data/items_registry';
import { storyOf } from '../world/story_types';

/**
 * Your base: the building you last slept in. Every 10 game minutes it is scored
 * from what you have put into it — planks on its doors and windows, traps around
 * it, power, water, stored food, crops and companions posted there — and ranked
 * Shelter → Hideout → Outpost → Stronghold → Fortress. Reaching a tier is
 * announced; a stronger base draws bigger horde nights (it is noisy, lit and
 * smells of people), and sleeping in a good one eases stress.
 */

export const BASE_TIERS = [
  { name: 'Shelter', min: 0 },
  { name: 'Hideout', min: 12 },
  { name: 'Outpost', min: 30 },
  { name: 'Stronghold', min: 55 },
  { name: 'Fortress', min: 85 },
] as const;

export interface BaseScore {
  total: number;
  defense: number;    // planks and traps
  utilities: number;  // power and water
  supplies: number;   // food and crops
  people: number;     // companions posted there
}

const SCORE_TICKS = 600;
const MARGIN = 6;

const near = (b: BuildingInfo, x: number, y: number, m: number): boolean =>
  x >= b.rect.x0 - m && x < b.rect.x1 + m && y >= b.rect.y0 - m && y < b.rect.y1 + m;

/** The player's base building (null until they sleep indoors in a building). */
export function baseBuilding(state: GameState): BuildingInfo | null {
  const id = state.story?.baseId;
  return id ? state.buildings.find((b) => b.id === id) ?? null : null;
}

/** Score a building as a base (pure). */
export function scoreBase(state: GameState, b: BuildingInfo): BaseScore {
  const w = state.world;
  let planks = 0;
  for (let z = 0; z < Math.max(1, b.floors); z++) {
    for (let y = b.rect.y0; y <= b.rect.y1; y++) {
      for (let x = b.rect.x0; x <= b.rect.x1; x++) {
        planks += Math.ceil(barricadeHp(w, x, y, z, 'N') / 25) + Math.ceil(barricadeHp(w, x, y, z, 'W') / 25);
      }
    }
  }
  const traps = state.traps.filter((t) => t.armed && near(b, t.x, t.y, MARGIN)).length;
  const defense = Math.min(40, planks * 2) + Math.min(20, traps * 4);
  const cx = Math.floor((b.rect.x0 + b.rect.x1) / 2);
  const cy = Math.floor((b.rect.y0 + b.rect.y1) / 2);
  // Only power you provide counts: a running generator, or wired / solar power once the grid is down.
  const gridDown = state.env.powerOffAt >= 0 && state.clock.totalSeconds >= state.env.powerOffAt;
  const powered = state.env.generators.some((g) => g.on && near(b, g.x, g.y, MARGIN)) || (gridDown && isPowered(state, cx + 0.5, cy + 0.5, 0));
  let water = false;
  for (const k of Object.keys(state.env.barrels)) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    if (near(b, x, y, 3)) { water = true; break; }
  }
  if (!water) water = state.plumbedSinks.some((k) => { const [x, y] = k.split(',').map(Number) as [number, number]; return near(b, x, y, 0); });
  const utilities = (powered ? 12 : 0) + (water ? 8 : 0);
  let food = 0;
  for (const c of state.containers) {
    if (!near(b, c.x, c.y, 0)) continue;
    for (const it of c.items) if (ITEMS.get(it.itemId)?.food) food += it.count;
  }
  const crops = state.crops.filter((c) => !c.dead && near(b, c.x, c.y, 10)).length;
  const supplies = Math.min(15, Math.floor(food / 2)) + Math.min(10, crops);
  const posted = state.npcs.filter((n) => n.companion && !n.actor.dead && n.order !== 'FOLLOW' && n.order !== 'CARRY' && near(b, n.actor.pos.x, n.actor.pos.y, 4)).length;
  const people = Math.min(18, posted * 6);
  return { total: defense + utilities + supplies + people, defense, utilities, supplies, people };
}

export function tierOf(total: number): number {
  let t = 0;
  for (let i = 0; i < BASE_TIERS.length; i++) if (total >= BASE_TIERS[i]!.min) t = i;
  return t;
}

/** Extra hordes a horde night sends at your base: +1 from Outpost, +2 from Stronghold. */
export function baseThreatBonus(state: GameState): number {
  const t = state.story?.baseTier ?? 0;
  return t >= 3 ? 2 : t >= 2 ? 1 : 0;
}

export function attachBaseScore(ctx: SimContext): void {
  ctx.bus.on('SLEEP', (e) => {
    const s = ctx.state;
    if (!e.asleep || e.reason !== 'bed' || e.actorId !== s.player.actor.id) return;
    const a = s.player.actor;
    const id = s.world.get('buildingId', Math.floor(a.pos.x), Math.floor(a.pos.y), a.level);
    if (!id || !s.buildings.some((b) => b.id === id)) return;
    const story = storyOf(s);
    if (story.baseId === id) return;
    story.baseId = id;
    story.baseTier = tierOf(scoreBase(s, s.buildings.find((b) => b.id === id)!).total);
    message(ctx, `You've made this place your base: a ${BASE_TIERS[story.baseTier]!.name.toLowerCase()}. Board it up, stock it and post people here to make it stronger.`, 'info');
  });
}

export function updateBaseScore(ctx: SimContext): void {
  const s = ctx.state;
  if (s.tick % SCORE_TICKS !== 7) return;
  const b = baseBuilding(s);
  if (!b) return;
  const story = storyOf(s);
  const tier = tierOf(scoreBase(s, b).total);
  const was = story.baseTier ?? 0;
  if (tier === was) return;
  story.baseTier = tier;
  const name = BASE_TIERS[tier]!.name;
  ctx.bus.emit('BASE_TIER', { buildingId: b.id, tier, name });
  if (tier > was) {
    const warn = tier === 2 ? ' Word travels: bigger hordes will come for it.' : tier === 3 ? ' It is loud and bright — the biggest hordes will find it.' : '';
    message(ctx, `Your base is now a ${name}!${warn}`, 'good');
  } else message(ctx, `Your base has slipped to a ${name}.`, 'warn');
}

/** Sleep at your base: stress eases faster in a well-kept one (multiplier on sleep stress relief). */
export function baseRestBonus(state: GameState): number {
  const b = baseBuilding(state);
  if (!b) return 1;
  const a = state.player.actor;
  if (state.world.get('buildingId', Math.floor(a.pos.x), Math.floor(a.pos.y), a.level) !== b.id) return 1;
  return 1 + 0.15 * (state.story?.baseTier ?? 0);
}
