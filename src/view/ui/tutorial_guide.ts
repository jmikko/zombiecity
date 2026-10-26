import type { StepDef, TutorialStep } from '../../sim/tutorial_steps';
import { esc } from './dom';
import { formatInstructionKeys } from './tutorial_topics';

const INFRA_STEPS = new Set<TutorialStep>(['PLUMBING_SINK', 'GENERATOR_POWER', 'SOLAR_POWER', 'WIRE_GRID']);

const list = (items: string[]): string =>
  `<ul>${items.map((i) => `<li>${formatInstructionKeys(esc(i))}</li>`).join('')}</ul>`;

/** Objective + "what / why / build / use" sections for a page that carries a long-form guide. */
export function renderStepGuide(def: StepDef): string {
  const g = def.guide;
  if (!g) return `<div class="tut-step-desc">${formatInstructionKeys(esc(def.instruction))}</div>`;
  return `
    <div class="tut-guide-sections">
      <section><h5>🔎 What it is</h5><p>${esc(g.what)}</p></section>
      <section><h5>✅ Why build it</h5>${list(g.why)}</section>
      <section><h5>🛠️ How to build it</h5>${list(g.build)}</section>
      <section><h5>🎮 How to use it</h5>${list(g.use)}</section>
    </div>
    <div class="tut-objective"><b>🎯 Your task:</b> ${formatInstructionKeys(esc(def.instruction))}</div>`;
}

/** Supply and shortcut buttons for the base-infrastructure pages. */
export function renderInfraActions(step: TutorialStep): string {
  if (!INFRA_STEPS.has(step)) return '';
  const quick: Partial<Record<TutorialStep, string>> = {
    PLUMBING_SINK: '<button data-action="plumb-sink-btn">🚰 Plumb Facing Sink</button><button data-action="fill-bottles-btn">🫗 Fill Bottles at Sink</button>',
    SOLAR_POWER: '<button data-action="place-solar-btn">☀️ Install Solar Panel</button>',
    WIRE_GRID: '<button data-action="place-wire-btn">🔌 Lay Copper Wire Node</button>',
  };
  return `<div class="tut-whistle-row"><button data-action="take-supplies" data-cat="PLUMBING" class="primary tut-whistle-btn">⚡ Take Plumbing & Power Supplies</button></div>
    ${quick[step] ? `<div class="tut-quick-actions tut-infra-actions">${quick[step]}</div>` : ''}`;
}
