import type { Simulation } from '../../sim/sim_loop';
import type { UiCommand } from '../../sim/intent';
import { BodyRegionId, type Wound } from '../../core/types';
import { REGION_NAMES, region, effectiveBleed, type MedicalAction } from '../../sim/entities/body_health';
import { injuredArms, meleeSpeedMult, aimScatterMult, moveSpeedMult, canSprint } from '../../sim/entities/body_penalties';
import { countOf } from '../../sim/entities/inventory';
import { regionCoverage, type Coverage } from '../../sim/entities/item_info';
import { ITEMS } from '../../data/items_registry';
import { conditionBar } from './item_rows';
import { el, esc, setHtml, onAction } from './dom';

/** H: anatomical inspection & treatment menu. */

const LAYOUT: (BodyRegionId | null)[][] = [
  [null, BodyRegionId.Head, null],
  [null, BodyRegionId.Neck, null],
  [BodyRegionId.ArmRight, BodyRegionId.TorsoUpper, BodyRegionId.ArmLeft],
  [BodyRegionId.HandRight, BodyRegionId.TorsoLower, BodyRegionId.HandLeft],
  [BodyRegionId.LegRight, null, BodyRegionId.LegLeft],
  [BodyRegionId.FootRight, null, BodyRegionId.FootLeft],
];

function woundColor(wounds: Wound[]): string {
  if (wounds.length === 0) return '#2f4a33';
  if (wounds.some((w) => effectiveBleed(w) > 0)) return '#8a2020';
  if (wounds.some((w) => w.bandageDirty)) return '#8a6a20';
  return '#6a5a2a';
}

function describe(w: Wound): string {
  const tags: string[] = [];
  const bleed = effectiveBleed(w);
  if (bleed > 0) tags.push(`<span class="bad">bleeding ${bleed.toFixed(2)}/s</span>`);
  if (w.isBandaged) tags.push(w.bandageDirty ? '<span class="warnc">dirty bandage</span>' : 'bandaged');
  if (w.isDisinfected) tags.push('disinfected');
  if (w.isStitched) tags.push('stitched');
  if (w.isSplinted) tags.push('splinted');
  const h = Math.max(0, w.healRemaining / 3600);
  return `<div class="wound"><b>${esc(w.type.replace('_', ' ').toLowerCase())}</b> — ${tags.join(', ') || 'untreated'} <span class="dim">(~${h.toFixed(1)} h to heal)</span></div>`;
}

function coverLine(c: Coverage): string {
  const name = ITEMS.get(c.stack.itemId)?.name ?? c.stack.itemId;
  return `<div class="cover">🛡 ${esc(name)} ${conditionBar(c.condition)} <span class="dim">bite ${Math.round(c.bite * 100)}% / scratch ${Math.round(c.scratch * 100)}%</span></div>`;
}

/** Best bite block among the pieces covering a region (for the grid badge). */
function bestBite(cov: Coverage[]): number {
  return cov.reduce((m, c) => Math.max(m, c.bite), 0);
}

export class BodyDiagramUi {
  readonly root: HTMLElement;
  selected: BodyRegionId = BodyRegionId.TorsoUpper;

  constructor(parent: HTMLElement, private send: (cmd: UiCommand) => void) {
    this.root = el('div', 'panel body-panel', parent);
    onAction(this.root, (action, data) => {
      if (action === 'select') this.selected = data.region as BodyRegionId;
      if (action === 'treat') this.send({ type: 'MEDICAL', action: data.kind as MedicalAction, region: this.selected });
      if (action === 'close') this.root.classList.remove('open');
    });
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  toggle(force?: boolean): void {
    this.root.classList.toggle('open', force);
  }

  update(sim: Simulation): void {
    if (!this.open) return;
    const p = sim.state.player;
    const body = p.body;
    const grid = LAYOUT.map((row) => row.map((id) => {
      if (!id) return '<div class="cell empty"></div>';
      const r = region(body, id);
      const cov = regionCoverage(p, id);
      const sel = id === this.selected ? ' sel' : '';
      const shield = cov.length ? `<span class="shield" title="Best bite block">🛡${Math.round(bestBite(cov) * 100)}%</span>` : '';
      return `<div class="cell${sel}${cov.length ? '' : ' bare'}" data-action="select" data-region="${id}" style="background:${woundColor(r.wounds)}">${esc(REGION_NAMES[id])}${r.wounds.length ? `<span class="count">${r.wounds.length}</span>` : ''}${shield}</div>`;
    }).join('')).join('');
    const r = region(body, this.selected);
    const cover = regionCoverage(p, this.selected);
    const inv = p.inventory.items;
    const btn = (kind: MedicalAction, label: string, item: string | null): string => {
      const have = item ? countOf(inv, item) : 1;
      return `<button data-action="treat" data-kind="${kind}" ${have > 0 && r.wounds.length > 0 ? '' : 'disabled'}>${esc(label)}${item ? ` (${have})` : ''}</button>`;
    };
    const busy = p.action?.kind === 'MEDICAL' ? '<div class="dim">Treating…</div>' : '';
    setHtml(this.root, `
      <div class="panel-head"><span>Health — ${body.health.toFixed(0)}%</span><button data-action="close">✕</button></div>
      <div class="body-wrap">
        <div class="body-grid">${grid}</div>
        <div class="body-detail">
          <h3>${esc(REGION_NAMES[this.selected])}</h3>
          ${r.wounds.length ? r.wounds.map(describe).join('') : '<div class="dim">No injuries.</div>'}
          <h4>Protection</h4>
          ${cover.length ? cover.map(coverLine).join('') : '<div class="warnc">Unprotected — nothing you wear covers this.</div>'}
          <div class="buttons">
            ${btn('BANDAGE', 'Bandage', 'Bandage')}
            ${btn('DIRTY_BANDAGE', 'Rag bandage', 'RippedSheet')}
            ${btn('DISINFECT', 'Disinfect', 'Disinfectant')}
            ${btn('STITCH', 'Stitch', 'SutureNeedle')}
            ${btn('SPLINT', 'Splint', 'Splint')}
            ${btn('REMOVE_BANDAGE', 'Remove bandage', null)}
          </div>${busy}
          <div class="effects dim">
            Injured arms: ${injuredArms(body)} · swing speed ×${meleeSpeedMult(body).toFixed(2)} · aim scatter ×${aimScatterMult(body).toFixed(2)}<br>
            Move speed ×${moveSpeedMult(body).toFixed(2)} · sprint ${canSprint(body) ? 'OK' : '<span class="bad">impossible</span>'}<br>🛡 = worn protection (best bite block) · dashed outline = unprotected
          </div>
        </div>
      </div>`);
  }
}
