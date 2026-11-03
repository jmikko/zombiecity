import type { Simulation } from '../../sim/sim_loop';
import {
  weightClass, trendArrow, moodXpMult, START_WEIGHT, type BodyCondition,
} from '../../sim/entities/body_condition';
import { FITNESS_DECAY_AFTER } from '../../sim/entities/body_condition_update';
import { exerciseBlocker } from '../../sim/entities/exercise';
import { bar, esc } from './dom';

/** K screen: body weight with trend, calories, fitness upkeep, mood and active medicines. */

const DRUG_NAMES: Record<keyof BodyCondition['drugs'], string> = {
  antibiotics: 'Antibiotics', sleepingPill: 'Sleeping pill', groggy: 'Groggy', vitamins: 'Vitamins', betaBlocker: 'Beta blockers',
};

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
    ? '<span class="warnc">Out of shape — Fitness is slipping. Exercise!</span>'
    : `<span class="good">Active</span> <span class="dim">(${(idle / 3600).toFixed(0)}h since last workout)</span>`;
  const drugs = c ? (Object.keys(c.drugs) as (keyof BodyCondition['drugs'])[]).filter((k) => c.drugs[k] > 0)
    .map((k) => `${DRUG_NAMES[k]} ${(c.drugs[k] / 3600).toFixed(1)}h`) : [];
  const why = exerciseBlocker(sim, p);
  return `<div class="skill"><div class="skill-top"><b>Body</b>
      <span class="${wcCls}">${weight.toFixed(1)} kg ${arrow}</span>
      <span class="lvl">${esc(wc)} · ${trend >= 0 ? '+' : ''}${trend.toFixed(2)} kg/day</span></div>
    <div class="dim small">Today: ${Math.round(c?.kcalIn ?? 0)} kcal in · ${Math.round(c?.kcalOut ?? 0)} kcal burned${c && c.stomach > 1 ? ` · digesting ${Math.round(c.stomach)}` : ''}</div>
    <div class="dim small">Healthy range 65–95 kg. Underweight: weaker, slow healing. Overweight: slower sprint and recovery.</div>
    <div class="small">Fitness: ${fitness}</div>
    ${bar('Unhappiness', unhappy, 100, '#7a8ab8', true)}
    ${xp < 1 ? `<div class="warnc small">Unhappy: XP gain ×${xp.toFixed(2)}, slower endurance recovery.</div>` : ''}
    ${drugs.length ? `<div class="small">Medicines: ${esc(drugs.join(' · '))}</div>` : ''}
    <button data-action="exercise" ${why ? `disabled title="${esc(why)}"` : 'title="5 game minutes of push-ups and squats (Fitness / Strength XP, less boredom)"'}>💪 Exercise</button></div>`;
}
