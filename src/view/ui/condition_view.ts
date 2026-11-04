import type { Simulation } from '../../sim/sim_loop';
import {
  weightClass, trendArrow, moodXpMult, START_WEIGHT, type BodyCondition,
} from '../../sim/entities/body_condition';
import { FITNESS_DECAY_AFTER } from '../../sim/entities/body_condition_update';
import { exerciseBlocker } from '../../sim/entities/exercise';
import { bar, esc } from './dom';
import { t } from '../../i18n';

/** K screen: body weight with trend, calories, fitness upkeep, mood and active medicines. */


export function conditionSection(sim: Simulation): string {
  const p = sim.state.player;
  const c = p.condition;
  const now = sim.state.clock.totalSeconds;
  const weight = c?.weight ?? START_WEIGHT;
  const trend = c?.trend ?? 0;
  const wc = weightClass(weight);
  const wcCls = wc === 'Normal' ? 'good' : wc === 'Emaciated' ? 'bad' : 'warnc';
  const arrow = trendArrow(trend);
  const unhappy = c?.unhappiness ?? 0;
  const xp = moodXpMult(unhappy);
  const idle = c ? now - c.lastWorkout : 0;
  const fitness = idle > FITNESS_DECAY_AFTER
    ? `<span class="warnc">${t('cond.outOfShape')}</span>`
    : `<span class="good">${t('cond.active')}</span> <span class="dim">${t('cond.sinceWorkout', { h: (idle / 3600).toFixed(0) })}</span>`;
  const drugs = c ? (Object.keys(c.drugs) as (keyof BodyCondition['drugs'])[]).filter((k) => c.drugs[k] > 0)
    .map((k) => `${t(`cond.drug.${k}`)} ${(c.drugs[k] / 3600).toFixed(1)}h`) : [];
  const why = exerciseBlocker(sim, p);
  return `<div class="skill"><div class="skill-top"><b>${t('cond.body')}</b>
      <span class="${wcCls}">${weight.toFixed(1)} kg ${arrow}</span>
      <span class="lvl">${esc(t(`moodle.${wc}`))} · ${t('cond.trend', { kg: `${trend >= 0 ? '+' : ''}${trend.toFixed(2)}` })}</span></div>
    <div class="dim small">${t('cond.today', { kin: Math.round(c?.kcalIn ?? 0), kout: Math.round(c?.kcalOut ?? 0) })}${c && c.stomach > 1 ? ` · ${t('cond.digesting', { n: Math.round(c.stomach) })}` : ''}</div>
    <div class="dim small">${t('cond.weightHelp')}</div>
    <div class="small">${t('cond.fitness')}: ${fitness}</div>
    ${bar(t('cond.unhappiness'), unhappy, 100, '#7a8ab8', true)}
    ${xp < 1 ? `<div class="warnc small">${t('cond.unhappy', { mult: xp.toFixed(2) })}</div>` : ''}
    ${drugs.length ? `<div class="small">${t('cond.medicines', { list: esc(drugs.join(' · ')) })}</div>` : ''}
    <button data-action="exercise" ${why ? `disabled title="${esc(why)}"` : `title="${t('cond.exerciseTip')}"`}>💪 ${t('cond.exercise')}</button></div>`;
}
