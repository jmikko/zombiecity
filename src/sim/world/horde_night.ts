import { getTimeOfDay } from '../../core/clock';
import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState } from '../game_state';
import { pushRunLog } from '../run_log';
import { storyOf, type HordeNightTally } from './story_types';

/**
 * The build-up and the payoff of a horde night. Horde nights are seeded, so the
 * world can warn you hours ahead: at noon the crows leave in flocks, mid-afternoon
 * a far-off moaning rolls in, an hour before dusk it is close. During the night a
 * tally counts your kills, wounds and broken barricades; surviving to dawn gives a
 * report, a run-log entry and some relief (stress, boredom, unhappiness).
 * Horde-night timing itself lives in escalation.ts (no import cycle: it passes `isHordeNight`).
 */

/** Hours at which each omen is given (stage 1..3). */
export const OMEN_HOURS = [12, 16, 18] as const;
export const OMEN_TEXT = [
  'Huge flocks of crows are leaving the county, all flying the same way. Something big is moving out there — tonight will be bad.',
  'A low, endless moaning rolls in on the wind from every direction. The dead are gathering. Get ready for tonight.',
  'The moaning is close now. One hour to sundown: board up, load your guns, find a room with one way in.',
] as const;
/** Breaches closer than this to the player count toward the tally. */
const BREACH_RADIUS = 18;
const DAWN_STRESS_RELIEF = 25;

/** Highest omen stage due at `hour` (0 = none yet). */
export function omenStageAt(hour: number): number {
  let st = 0;
  for (let i = 0; i < OMEN_HOURS.length; i++) if (hour >= (OMEN_HOURS[i] as number)) st = i + 1;
  return st;
}

/** Give today's omens (each once). `tonight` = today is a horde night. */
export function updateOmens(ctx: SimContext, tonight: boolean, duskHour: number): void {
  const s = ctx.state;
  if (!tonight || s.player.actor.dead) return;
  const t = getTimeOfDay(s.clock);
  if (t.hour >= duskHour) return;
  const due = omenStageAt(t.hour);
  const story = storyOf(s);
  const given = story.omenDay === t.day ? story.omenStage ?? 0 : 0;
  if (due <= given) return;
  story.omenDay = t.day;
  story.omenStage = due;
  message(ctx, OMEN_TEXT[due - 1] as string, due >= 3 ? 'danger' : 'warn');
  ctx.bus.emit('HORDE_OMEN', { day: t.day, stage: due });
}

/** Open the night's tally at dusk. */
export function startTally(ctx: SimContext, day: number, hordes: number): void {
  const s = ctx.state;
  storyOf(s).tally = { day, kills: 0, wounds: 0, breaches: 0, hordes };
  ctx.bus.emit('HORDE_NIGHT', { phase: 'START', day, kills: 0, wounds: 0, breaches: 0 });
}

const tallyOf = (s: GameState): HordeNightTally | null => s.story?.tally ?? null;

export function attachHordeNight(ctx: SimContext): void {
  const pid = (): number => ctx.state.player.actor.id;
  ctx.bus.on('ZOMBIE_KILLED', (e) => {
    const t = tallyOf(ctx.state);
    if (t && e.killerId === pid()) t.kills++;
  });
  ctx.bus.on('WOUND_INFLICTED', (e) => {
    const t = tallyOf(ctx.state);
    if (t && e.victimId === pid()) t.wounds++;
  });
  ctx.bus.on('EDGE_BROKEN', (e) => {
    const t = tallyOf(ctx.state);
    if (!t) return;
    const p = ctx.state.player.actor.pos;
    if (Math.hypot(e.edge.x - p.x, e.edge.y - p.y) <= BREACH_RADIUS) t.breaches++;
  });
}

/** One line for the dawn report. */
export function dawnReport(t: HordeNightTally, nights: number): string {
  const parts = [`${t.kills} kill${t.kills === 1 ? '' : 's'}`, `${t.wounds} wound${t.wounds === 1 ? '' : 's'}`];
  if (t.breaches > 0) parts.push(`${t.breaches} breach${t.breaches === 1 ? '' : 'es'}`);
  const nth = nights === 1 ? 'your first horde night' : `horde night number ${nights}`;
  return `Dawn. You survived ${nth}: ${parts.join(', ')}.`;
}

/** Close the night at dawn: report, run log, relief. */
export function finishTally(ctx: SimContext): void {
  const s = ctx.state;
  const story = storyOf(s);
  const t = story.tally;
  if (!t) return;
  story.tally = undefined;
  if (s.player.actor.dead) return;
  story.nightsSurvived = (story.nightsSurvived ?? 0) + 1;
  const text = dawnReport(t, story.nightsSurvived);
  const quiet = t.kills === 0 && t.wounds === 0 ? ' They never found you.' : '';
  message(ctx, `${text}${quiet} The dead drift away with the light.`, 'good');
  pushRunLog(s, 'MILESTONE', text.replace(/^Dawn\. /, ''));
  const v = s.player.vitals;
  v.stress = Math.max(0, v.stress - DAWN_STRESS_RELIEF);
  v.boredom = Math.max(0, v.boredom - 15);
  const c = s.player.condition;
  if (c) c.unhappiness = Math.max(0, c.unhappiness - 10);
  ctx.bus.emit('HORDE_NIGHT', { phase: 'END', day: t.day, kills: t.kills, wounds: t.wounds, breaches: t.breaches });
}

export type HordeOutlook =
  | { phase: 'NONE' }
  | { phase: 'COMING'; hoursToDusk: number }
  | { phase: 'ACTIVE'; hoursToDawn: number; kills: number };

/** What the HUD should say about tonight (pure; reads only state). */
export function hordeOutlook(state: GameState, duskHour: number, dawnHour: number): HordeOutlook {
  const t = getTimeOfDay(state.clock);
  const story = state.story;
  if (!story) return { phase: 'NONE' };
  const h = t.hour + t.minute / 60;
  if (story.tally) return { phase: 'ACTIVE', hoursToDawn: h >= duskHour ? 24 - h + dawnHour : Math.max(0, dawnHour - h), kills: story.tally.kills };
  if (story.omenDay === t.day && (story.omenStage ?? 0) > 0 && h < duskHour) return { phase: 'COMING', hoursToDusk: duskHour - h };
  return { phase: 'NONE' };
}
