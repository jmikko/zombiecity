import { GAME_SECONDS_PER_DAY, getTimeOfDay } from '../core/clock';
import type { GameState } from './game_state';
import { occupationById } from '../data/skills_registry';
import { survivedSeconds } from './stats';
import { BASE_TIERS, baseBuilding } from './entities/base_score';
import { addressOf } from './world/house_keys';
import { isInfected } from './respawn';

/**
 * The run as a newspaper obituary for the end screen: a headline and a short
 * story built from the stats, the run log's milestones, the base and the cause
 * of death — something worth reading (and sharing) instead of a bare table.
 * Pure: reads the state, never changes it.
 */

export interface Obituary { headline: string; body: string; }

const HOME_KINDS = new Set(['HOUSE', 'APARTMENTS', 'FARMHOUSE', 'CABIN', 'TRAILER']);

function span(sec: number): string {
  const d = Math.floor(sec / GAME_SECONDS_PER_DAY);
  const h = Math.floor((sec % GAME_SECONDS_PER_DAY) / 3600);
  if (d === 0) return h <= 1 ? 'barely an hour' : `${h} hours`;
  return `${d} day${d === 1 ? '' : 's'}${h > 0 ? ` and ${h} hour${h === 1 ? '' : 's'}` : ''}`;
}

const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

export function obituary(state: GameState): Obituary {
  const p = state.player;
  const won = state.campaign?.step === 'WON';
  const day = getTimeOfDay(state.clock).day;
  const occ = occupationById(p.skills.occupation).name.toLowerCase();
  const article = /^[aeiou]/.test(occ) ? 'an' : 'a';
  const who = !p.name || p.name === 'You' ? 'A survivor' : p.name;
  const job = p.skills.occupation === 'unemployed' ? ' with no job left to lose' : `, ${article} ${occ},`;
  const k = state.stats.kills;
  const parts: string[] = [];
  parts.push(`${who}${job} held out for ${span(survivedSeconds(state))} after the outbreak.`);
  parts.push(k === 0 ? 'They never raised a hand against the dead.' : k < 10 ? `They put down ${k} of the dead.` : k < 50 ? `They put down ${k} of the dead — more than most.` : `They put down ${k} of the dead. Survivors will tell stories about that.`);
  const nights = state.story?.nightsSurvived ?? 0;
  if (nights > 0) parts.push(`They lived through ${nights === 1 ? 'a horde night' : `${nights} horde nights`}.`);
  const b = baseBuilding(state);
  if (b) {
    const tier = BASE_TIERS[state.story?.baseTier ?? 0]!.name.toLowerCase();
    const where = HOME_KINDS.has(b.kind) ? ` at ${addressOf(state.seed, b)}` : '';
    parts.push(`Home was ${/^[aeiou]/.test(tier) ? 'an' : 'a'} ${tier}${where}.`);
  }
  const fallen = (state.runLog?.entries ?? []).filter((e) => e.kind === 'MILESTONE' && e.text.startsWith('Put down ')).map((e) => e.text.slice(9).replace(/, risen as one of them$/, ''));
  if (fallen.length > 0) parts.push(`They had to put down ${fallen.length === 1 ? fallen[0] : `${fallen.slice(0, -1).join(', ')} and ${fallen[fallen.length - 1]}`} after ${fallen.length === 1 ? 'they' : 'those friends'} rose again.`);
  if (won) parts.push('They made it out.');
  else if (state.gameOver) {
    parts.push(`In the end: ${lower(state.gameOver)}.`);
    if (isInfected(p) && state.mapKind !== 'tutorial') parts.push('They did not stay down.');
  }
  const headline = won ? `SURVIVOR ESCAPES THE COUNTY ON DAY ${day}` : k >= 50 ? `LOCAL LEGEND FALLS ON DAY ${day}` : `SURVIVOR LOST ON DAY ${day}`;
  return { headline, body: parts.join(' ') };
}
