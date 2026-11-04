import type { Wound } from '../../core/types';
import type { PlayerState } from '../../sim/game_state';
import { ITEMS } from '../../data/items_registry';
import { countOf } from '../../sim/entities/inventory';
import { infectedWounds, type DrugTimer } from '../../sim/entities/body_condition';
import { esc } from './dom';

/** H screen additions: ordinary wound infection tags and the pill shelf. */

export function woundInfectionTags(w: Wound): string[] {
  if (w.infected) return ['<span class="badge bad">🦠 Infected — needs antibiotics</span>'];
  if (w.type !== 'FRACTURE' && !w.isDisinfected && (w.dirt ?? 0) > 40) return ['<span class="badge warn">⚠ Infection risk</span>'];
  return [];
}

const PILLS: { itemId: string; label: string; timer: DrugTimer | null; hint: string }[] = [
  { itemId: 'Antibiotics', label: '💊 Antibiotics', timer: 'antibiotics', hint: 'Cure / prevent wound infection (12 h)' },
  { itemId: 'Vitamins', label: '🍊 Vitamins', timer: 'vitamins', hint: 'Less fatigue, faster recovery from sickness (24 h)' },
  { itemId: 'BetaBlockers', label: '🫀 Beta Blockers', timer: 'betaBlocker', hint: 'Keep panic in check (4 h)' },
  { itemId: 'SleepingPills', label: '😴 Sleeping Pills', timer: 'sleepingPill', hint: 'Fall asleep at low fatigue; groggy after' },
];

export function medicineSection(p: PlayerState): string {
  const c = p.condition;
  const infected = infectedWounds(p) > 0;
  const buttons = PILLS.map((pill) => {
    const have = countOf(p.inventory.items, pill.itemId);
    const left = pill.timer && c ? c.drugs[pill.timer] / 3600 : 0;
    const rec = pill.itemId === 'Antibiotics' && infected && left <= 0 ? ' recommended' : '';
    const active = left > 0 ? ` <span class="dim">(${left.toFixed(1)}h)</span>` : '';
    return `<button data-action="use-med" data-item="${pill.itemId}" class="med-btn${rec}" title="${esc(pill.hint)}" ${have > 0 ? '' : 'disabled'}>` +
      `${esc(pill.label)} <span class="btn-count ${have > 0 ? 'good' : 'bad'}">${have}</span>${active}</button>`;
  }).join('');
  const groggy = c && c.drugs.groggy > 0 ? '<div class="warnc small">Groggy from sleeping pills — slower endurance recovery.</div>' : '';
  const name = (id: string): string => ITEMS.get(id)?.name ?? id;
  const doses = c ? Object.keys(c.doseLoad).filter((id) => (c.doseLoad[id] ?? 0) >= 2).map(name) : [];
  const warn = doses.length ? `<div class="warnc small">⚠ Recently dosed: ${esc(doses.join(', '))} — more may cause side effects.</div>` : '';
  return `<div class="detail-section"><div class="section-title">MEDICINES</div>
    <div class="med-actions-grid">${buttons}</div>${groggy}${warn}</div>`;
}
