import type { Wound } from '../../core/types';
import type { PlayerState } from '../../sim/game_state';
import { countOf } from '../../sim/entities/inventory';
import { infectedWounds, type DrugTimer } from '../../sim/entities/body_condition';
import { esc } from './dom';
import { t, itemName } from '../../i18n';

/** H screen additions: ordinary wound infection tags and the pill shelf. */

export function woundInfectionTags(w: Wound): string[] {
  if (w.infected) return [`<span class="badge bad">🦠 ${t('med.infected')}</span>`];
  if (w.type !== 'FRACTURE' && !w.isDisinfected && (w.dirt ?? 0) > 40) return [`<span class="badge warn">⚠ ${t('med.infectionRisk')}</span>`];
  return [];
}

const PILLS: { itemId: string; icon: string; timer: DrugTimer | null }[] = [
  { itemId: 'Antibiotics', icon: '💊', timer: 'antibiotics' },
  { itemId: 'Vitamins', icon: '🍊', timer: 'vitamins' },
  { itemId: 'BetaBlockers', icon: '🫀', timer: 'betaBlocker' },
  { itemId: 'SleepingPills', icon: '😴', timer: 'sleepingPill' },
];

export function medicineSection(p: PlayerState): string {
  const c = p.condition;
  const infected = infectedWounds(p) > 0;
  const buttons = PILLS.map((pill) => {
    const have = countOf(p.inventory.items, pill.itemId);
    const left = pill.timer && c ? c.drugs[pill.timer] / 3600 : 0;
    const rec = pill.itemId === 'Antibiotics' && infected && left <= 0 ? ' recommended' : '';
    const active = left > 0 ? ` <span class="dim">(${left.toFixed(1)}h)</span>` : '';
    return `<button data-action="use-med" data-item="${pill.itemId}" class="med-btn${rec}" title="${esc(t(`med.pill.${pill.itemId}`))}" ${have > 0 ? '' : 'disabled'}>` +
      `${pill.icon} ${esc(itemName(pill.itemId))} <span class="btn-count ${have > 0 ? 'good' : 'bad'}">${have}</span>${active}</button>`;
  }).join('');
  const groggy = c && c.drugs.groggy > 0 ? `<div class="warnc small">${t('med.groggy')}</div>` : '';
  const doses = c ? Object.keys(c.doseLoad).filter((id) => (c.doseLoad[id] ?? 0) >= 2).map(itemName) : [];
  const warn = doses.length ? `<div class="warnc small">⚠ ${t('med.dosed', { list: esc(doses.join(', ')) })}</div>` : '';
  return `<div class="detail-section"><div class="section-title">${t('med.medicines')}</div>
    <div class="med-actions-grid">${buttons}</div>${groggy}${warn}</div>`;
}
