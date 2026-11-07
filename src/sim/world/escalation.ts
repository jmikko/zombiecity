import { getTimeOfDay } from '../../core/clock';
import { clamp } from '../../core/vec';
import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState } from '../game_state';
import { ZOMBIE_TYPES, ZOMBIES, type ZombieType } from '../../data/zombies_registry';
import { createHorde } from '../ai/meta_director';
import { difficultyOf } from '../settings';
import { storyOf, storyRoll } from './story_types';
import { finishTally, startTally, updateOmens } from './horde_night';
import { baseThreatBonus } from '../entities/base_score';

/**
 * Escalation over time: from day 5 a growing share of new spawns are
 * sprinters (on top of the sandbox sprinter ratio, which 0 switches off), and
 * seeded "horde nights" — rarer early, more frequent later — are announced at
 * dusk by a distant chorus of moans, after which hordes converge on the
 * player's area until dawn.
 */

export const ESCALATION_START_DAY = 5;
export const HORDE_NIGHT_FIRST_DAY = 4;
export const DUSK_HOUR = 19;
export const DAWN_HOUR = 5;
const RETARGET_TICKS = 600;

const dayOf = (state: GameState): number => getTimeOfDay(state.clock).day;

/** Extra sprinter share for the current day (0 before day 5, up to 35 %). */
export function escalationShare(day: number): number {
  return day < ESCALATION_START_DAY ? 0 : clamp(0.05 + 0.04 * (day - ESCALATION_START_DAY), 0, 0.35);
}

/** Chance that a new spawn is a sprinter, honouring the sandbox sprinter ratio. */
export function sprinterShare(state: GameState): number {
  const extra = escalationShare(dayOf(state));
  const ratio = state.settings.custom?.sprinterRatio;
  if (ratio !== undefined) return ratio <= 0 ? 0 : Math.min(0.95, ratio + extra);
  return extra;
}

/** Type for a director spawn (hordes): sprinter by share, else by spawn weight. */
export function escalatedZombieType(state: GameState): ZombieType {
  const share = sprinterShare(state);
  if ((share > 0 || state.settings.custom?.sprinterRatio !== undefined) && state.rng.chance(share)) return 'SPRINTER';
  return state.rng.weighted(ZOMBIE_TYPES, (t) => ZOMBIES[t].spawnWeight);
}

/** Generated (sector) spawns: shamblers become sprinters by the share, chosen by position hash. */
export function escalateSpawnType(state: GameState, type: ZombieType, x: number, y: number): ZombieType {
  if (type !== 'SHAMBLER') return type;
  return storyRoll(state.seed ^ 0x73707269, Math.floor(x * 8), Math.floor(y * 8)) < sprinterShare(state) ? 'SPRINTER' : type;
}

/** Is `day` a horde night? Seeded per county; likelier as the days go by and with horde frequency. */
export function isHordeNight(state: GameState, day: number): boolean {
  if (day < HORDE_NIGHT_FIRST_DAY || state.mapKind === 'tutorial') return false;
  const p = Math.min(0.6, 0.12 + 0.05 * (day - HORDE_NIGHT_FIRST_DAY)) * Math.min(2, difficultyOf(state.settings).hordeMult);
  return storyRoll(state.seed ^ 0x686f7264, day) < p;
}

/** Number of hordes a horde night on `day` summons. */
export const hordeNightHordes = (day: number): number => Math.min(5, 2 + Math.floor((day - HORDE_NIGHT_FIRST_DAY) / 3));

function summon(ctx: SimContext, day: number): void {
  const s = ctx.state;
  const p = s.player.actor.pos;
  const story = storyOf(s);
  story.hordeIds = [];
  const count = hordeNightHordes(day) + baseThreatBonus(s);
  for (let i = 0; i < count; i++) {
    const h = createHorde(ctx, s.rng.int(8, 14));
    if (s.stream) {
      const ang = s.rng.range(0, Math.PI * 2);
      const r = s.rng.range(90, 150);
      h.x = clamp(p.x + Math.cos(ang) * r, 8, s.world.width - 8);
      h.y = clamp(p.y + Math.sin(ang) * r, 8, s.world.height - 8);
    }
    h.target = { x: p.x, y: p.y, z: 0 };
    h.wander = false;
    s.director.hordes.push(h);
    story.hordeIds.push(h.id);
  }
  message(ctx, 'As the sun sets, a distant chorus of moans rises from every direction. Tonight is a horde night — they are coming for you.', 'danger');
  startTally(ctx, day, count);
}

/** Dusk check and night-long re-targeting of the summoned hordes onto the player. */
export function updateEscalation(ctx: SimContext): void {
  const s = ctx.state;
  if (s.tick % 60 !== 0) return;
  const t = getTimeOfDay(s.clock);
  updateOmens(ctx, isHordeNight(s, t.day), DUSK_HOUR);
  if (t.hour >= DUSK_HOUR && (s.story?.hordeNightDay ?? 0) < t.day && isHordeNight(s, t.day)) {
    storyOf(s).hordeNightDay = t.day;
    summon(ctx, t.day);
  }
  const story = s.story;
  if (!story) return;
  const night = (story.hordeNightDay === t.day && t.hour >= DUSK_HOUR) || (story.hordeNightDay === t.day - 1 && t.hour < DAWN_HOUR);
  if (!night) {
    if (story.hordeIds.length > 0) story.hordeIds = [];
    if (story.tally) finishTally(ctx);
    return;
  }
  if (s.tick % RETARGET_TICKS !== 0) return;
  const p = s.player.actor.pos;
  for (const h of s.director.hordes) {
    if (!story.hordeIds.includes(h.id)) continue;
    h.target = { x: p.x, y: p.y, z: 0 };
    h.wander = false;
  }
}
