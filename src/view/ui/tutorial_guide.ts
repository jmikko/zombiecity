import type { StepDef, TutorialStep } from '../../sim/tutorial_steps';
import { esc } from './dom';
import { formatInstructionKeys } from './tutorial_topics';
import { t } from '../../i18n';

const INFRA_STEPS = new Set<TutorialStep>(['PLUMBING_SINK', 'GENERATOR_POWER', 'SOLAR_POWER', 'WIRE_GRID']);

const list = (items: string[]): string =>
  `<ul>${items.map((i) => `<li>${formatInstructionKeys(esc(i))}</li>`).join('')}</ul>`;

/** Objective + "what / why / build / use" sections for a page that carries a long-form guide. */
export function renderStepGuide(def: StepDef): string {
  const g = def.guide;
  if (!g) return `<div class="tut-step-desc">${formatInstructionKeys(esc(def.instruction))}</div>`;
  return `
    <div class="tut-objective"><b>🎯 ${t('tut.task')}</b> ${formatInstructionKeys(esc(def.instruction))}</div>
    <div class="tut-guide-sections">
      <section><h5>🔎 ${t('tut.what')}</h5><p>${esc(g.what)}</p></section>
      <section><h5>✅ ${t('tut.why')}</h5>${list(g.why)}</section>
      <section><h5>🛠️ ${t('tut.how')}</h5>${list(g.build)}</section>
      <section><h5>🎮 ${t('tut.use')}</h5>${list(g.use)}</section>
    </div>`;
}

/** Supply and shortcut buttons for the base-infrastructure pages. */
export function renderInfraActions(step: TutorialStep): string {
  if (!INFRA_STEPS.has(step)) return '';
  const quick: Partial<Record<TutorialStep, string>> = {
    PLUMBING_SINK: `<button data-action="plumb-sink-btn">🚰 ${t('tut.btn.plumb')}</button><button data-action="fill-bottles-btn">🫗 ${t('tut.btn.fill')}</button>`,
    SOLAR_POWER: `<button data-action="place-solar-btn">☀️ ${t('tut.btn.solar')}</button>`,
    WIRE_GRID: `<button data-action="place-wire-btn">🔌 ${t('tut.btn.wire')}</button>`,
  };
  return `<div class="tut-whistle-row"><button data-action="take-supplies" data-cat="PLUMBING" class="primary tut-whistle-btn">⚡ ${t('tut.btn.power')}</button></div>
    ${quick[step] ? `<div class="tut-quick-actions tut-infra-actions">${quick[step]}</div>` : ''}`;
}
