import type { Simulation } from '../../sim/sim_loop';
import { hordeOutlook } from '../../sim/world/horde_night';
import { DAWN_HOUR, DUSK_HOUR } from '../../sim/world/escalation';
import { BASE_TIERS, baseBuilding, scoreBase } from '../../sim/entities/base_score';
import { t } from '../../i18n';
import { allGoalsDone, firstDayActive, firstDayGoals } from '../../sim/first_day';
import { esc } from './dom';

/** HUD lines under the clock: tonight's horde night (warning / countdown) and your base's tier. */

const hours = (h: number): string => (h >= 1 ? `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}m` : `${Math.max(1, Math.round(h * 60))}m`);

/** Base score is a full scan of the building: refresh it at most every few seconds. */
let cached: { at: number; html: string } = { at: -1e9, html: '' };

export function threatLines(sim: Simulation): string {
  const s = sim.state;
  const o = hordeOutlook(s, DUSK_HOUR, DAWN_HOUR);
  let out = '';
  if (o.phase === 'COMING') out += `<div class="clock-sub warnc"><b>${t('hud.hordeComing', { h: hours(o.hoursToDusk) })}</b></div>`;
  else if (o.phase === 'ACTIVE') out += `<div class="clock-sub bad horde-active"><b>${t('hud.hordeActive', { h: hours(o.hoursToDawn), kills: o.kills })}</b></div>`;
  if (s.tick - cached.at > 180 || s.tick < cached.at) {
    const b = baseBuilding(s);
    const tier = BASE_TIERS[s.story?.baseTier ?? 0]?.name ?? '';
    cached = { at: s.tick, html: b ? `<div class="clock-sub">${t('hud.base', { tier, score: scoreBase(s, b).total })}</div>` : '' };
  }
  return out + cached.html;
}

/** Sandbox first-day goals in the objective panel (gone once all are done). */
export function goalsLine(sim: Simulation): string {
  const s = sim.state;
  if (!firstDayActive(s) || !s.story?.goals || allGoalsDone(s)) return '';
  const rows = firstDayGoals(s).map((g) => `<div class="obj-detail${g.done ? ' dim' : ''}">${g.done ? '☑' : '☐'} ${esc(g.text)}</div>`).join('');
  return `<div class="obj-title">${esc(t('hud.firstDay'))}</div><div class="goals">${rows}</div>`;
}
