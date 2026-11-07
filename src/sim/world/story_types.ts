import type { GameState } from '../game_state';

/** Serializable world-story bookkeeping (optional on GameState; absent in old saves). */

export type ZombieOutfit =
  | 'DOCTOR' | 'NURSE' | 'PATIENT' | 'POLICE' | 'FIREFIGHTER' | 'SOLDIER' | 'FARMER'
  | 'JANITOR' | 'TEACHER' | 'WORKER' | 'CLERK' | 'BARTENDER' | 'SURVIVOR' | 'INMATE';

export interface StoryLogEntry { t: number; kind: 'NOTE' | 'BROADCAST'; text: string; }

export interface StoryState {
  /** Notes read and bulletins heard, oldest first (capped). */
  log: StoryLogEntry[];
  /** Broadcast ids already logged (each bulletin is journaled once). */
  heard: string[];
  /** Last day a horde night was announced (0 = none yet). */
  hordeNightDay: number;
  /** Hordes summoned by the current horde night (re-targeted on the player until dawn). */
  hordeIds: number[];
  /** Container ids turned into annotated-map stashes. */
  stashes: number[];
  /** Horde-night omens: the day and the last stage given (horde_night.ts). */
  omenDay?: number; omenStage?: number;
  /** The running horde night's tally (dusk to dawn). */
  tally?: HordeNightTally;
  nightsSurvived?: number;
  /** Building the player sleeps in (their base) and its last announced tier (base_score.ts). */
  baseId?: number; baseTier?: number;
  /** Homes whose key has dropped (house_keys.ts). */
  keys?: number[];
  /** First-day goals done (bits) + intro shown (first_day.ts). */
  goals?: number;
}

export interface HordeNightTally { day: number; kills: number; wounds: number; breaches: number; hordes: number; }

export const STORY_LOG_MAX = 60;

export function storyOf(state: GameState): StoryState {
  state.story ??= { log: [], heard: [], hordeNightDay: 0, hordeIds: [], stashes: [] };
  return state.story;
}

export function logStory(state: GameState, kind: StoryLogEntry['kind'], text: string): void {
  const s = storyOf(state);
  s.log.push({ t: state.clock.totalSeconds, kind, text });
  if (s.log.length > STORY_LOG_MAX) s.log.splice(0, s.log.length - STORY_LOG_MAX);
}

/** Small deterministic integer hash (no RNG draws, so generation streams stay untouched). */
export function storyHash(...parts: number[]): number {
  let h = 2166136261 >>> 0;
  for (const p of parts) {
    h ^= p >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995) >>> 0;
  }
  return (h ^ (h >>> 15)) >>> 0;
}

/** storyHash mapped to [0, 1). */
export const storyRoll = (...parts: number[]): number => storyHash(...parts) / 4294967296;

/** Compass direction of (tx, ty) seen from (x, y), screen-aligned like the director's messages. */
export function compassWord(x: number, y: number, tx: number, ty: number): string {
  const dx = tx - x;
  const dy = ty - y;
  const ns = Math.abs(dy) > Math.abs(dx) * 0.4 ? (dy > 0 ? 'south' : 'north') : '';
  const ew = Math.abs(dx) > Math.abs(dy) * 0.4 ? (dx > 0 ? 'east' : 'west') : '';
  return ns && ew ? `${ns}-${ew}` : ns || ew || 'here';
}
