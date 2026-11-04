import type { Simulation } from '../../sim/sim_loop';
import type { UiCommand } from '../../sim/intent';
import { BodyRegionId, type Wound } from '../../core/types';
import { region, effectiveBleed, totalBleed, isBleeding, type MedicalAction, REGION_ORDER } from '../../sim/entities/body_health';
import { injuredArms, meleeSpeedMult, aimScatterMult, moveSpeedMult, canSprint } from '../../sim/entities/body_penalties';
import { countOf } from '../../sim/entities/inventory';
import { regionCoverage, type Coverage } from '../../sim/entities/item_info';
import { ITEMS } from '../../data/items_registry';
import { conditionBar } from './item_rows';
import { el, esc, setHtml, onAction, bar } from './dom';
import { REGION_METADATA, renderMannequinSvg } from './body_silhouette';
import { woundInfectionTags, medicineSection } from './medicine_view';

/** H: anatomical inspection & field medical treatment workstation. */

function describeWound(w: Wound): string {
  const bleed = effectiveBleed(w);
  const tags: string[] = [];
  if (bleed > 0) tags.push(`<span class="badge bad pulse">🩸 -${bleed.toFixed(2)} HP/s</span>`);
  if (w.isBandaged) {
    tags.push(w.bandageDirty ? '<span class="badge warn">⚠️ Dirty Dressing</span>' : '<span class="badge good">🩹 Bandaged</span>');
  } else if (w.type !== 'FRACTURE') {
    tags.push('<span class="badge bad">Untreated</span>');
  }
  if (w.isStitched) tags.push('<span class="badge good">🪡 Stitched</span>');
  else if (w.type === 'DEEP_WOUND') tags.push('<span class="badge warn">Needs Suture</span>');
  if (w.isSplinted) tags.push('<span class="badge good">🪵 Splinted</span>');
  else if (w.type === 'FRACTURE') tags.push('<span class="badge bad">Needs Splint</span>');
  if (w.isDisinfected) tags.push('<span class="badge good">🧪 Sterilized</span>');
  if (w.causesZombieInfection) tags.push('<span class="badge bad blink">☣ Biohazard</span>');
  tags.push(...woundInfectionTags(w));

  const h = Math.max(0, w.healRemaining / 3600);
  const typeName = w.type.replace('_', ' ').toLowerCase();
  return `
    <div class="wound-card">
      <div class="wound-head">
        <span class="wound-type">${esc(typeName)}</span>
        <span class="wound-time dim">~${h.toFixed(1)}h left</span>
      </div>
      <div class="wound-tags">${tags.join(' ')}</div>
    </div>`;
}

function coverLine(c: Coverage): string {
  const name = ITEMS.get(c.stack.itemId)?.name ?? c.stack.itemId;
  return `
    <div class="cover-card">
      <div class="cover-info">
        <span class="cover-name">🛡 ${esc(name)}</span>
        ${conditionBar(c.condition)}
      </div>
      <div class="cover-stats dim">
        <span>Bite <b>${Math.round(c.bite * 100)}%</b></span> · 
        <span>Scratch <b>${Math.round(c.scratch * 100)}%</b></span>
      </div>
    </div>`;
}

export class BodyDiagramUi {
  readonly root: HTMLElement;
  selected: BodyRegionId = BodyRegionId.TorsoUpper;

  constructor(parent: HTMLElement, private send: (cmd: UiCommand) => void) {
    this.root = el('div', 'panel body-panel', parent);
    onAction(this.root, (action, data) => {
      if (action === 'select') this.selected = data.region as BodyRegionId;
      if (action === 'treat') this.send({ type: 'MEDICAL', action: data.kind as MedicalAction, region: this.selected });
      if (action === 'use-painkillers') this.send({ type: 'USE', itemId: 'Painkillers' });
      if (action === 'use-med' && data.item) this.send({ type: 'USE', itemId: data.item });
      if (action === 'cycle-prev') this.cycle(-1);
      if (action === 'cycle-next') this.cycle(1);
      if (action === 'close') this.root.classList.remove('open');
    });
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  toggle(force?: boolean): void {
    this.root.classList.toggle('open', force);
  }

  private cycle(step: number): void {
    const idx = REGION_ORDER.indexOf(this.selected);
    const nextIdx = (idx + step + REGION_ORDER.length) % REGION_ORDER.length;
    this.selected = REGION_ORDER[nextIdx] as BodyRegionId;
  }

  update(sim: Simulation): void {
    if (!this.open) return;
    const p = sim.state.player;
    const body = p.body;
    const v = p.vitals;
    const inv = p.inventory.items;
    const r = region(body, this.selected);
    const meta = REGION_METADATA[this.selected];
    const cover = regionCoverage(p, this.selected);
    const bleeding = isBleeding(body);
    const painkillerCount = countOf(inv, 'Painkillers');

    // Build medical action buttons with smart context
    const hasUnbandaged = r.wounds.some((w) => w.type !== 'FRACTURE' && !w.isBandaged);
    const hasDirty = r.wounds.some((w) => w.bandageDirty);
    const hasUnstitched = r.wounds.some((w) => (w.type === 'DEEP_WOUND' || w.type === 'LACERATION') && !w.isStitched);
    const hasUnsplinted = r.wounds.some((w) => w.type === 'FRACTURE' && !w.isSplinted);
    const hasUndisinfected = r.wounds.some((w) => w.type !== 'FRACTURE' && !w.isDisinfected);
    const hasAnyBandage = r.wounds.some((w) => w.isBandaged);

    const medBtn = (kind: MedicalAction, label: string, item: string | null, needed: boolean, rec: boolean): string => {
      const have = item ? countOf(inv, item) : 1;
      const can = have > 0 && needed;
      const recCls = rec && can ? ' recommended' : '';
      const countLabel = item ? `<span class="btn-count ${have > 0 ? 'good' : 'bad'}">${have}</span>` : '';
      return `<button data-action="treat" data-kind="${kind}" class="med-btn${recCls}" ${can ? '' : 'disabled'}>${esc(label)} ${countLabel}</button>`;
    };

    const painPillBtn = painkillerCount > 0 && body.painkillerTimer <= 0 && v.pain > 10
      ? `<button data-action="use-painkillers" class="pain-btn" title="Dulls pain for 4 hours">💊 Take Painkillers (${painkillerCount})</button>`
      : '';

    const busy = p.action?.kind === 'MEDICAL'
      ? `<div class="action-busy"><span class="busy-dot"></span> Performing medical treatment…</div>`
      : '';

    const overallHealthCls = body.health > 75 ? 'good' : body.health > 40 ? 'warnc' : 'bad';
    const statusText = body.health >= 100 ? 'Optimal' : body.health > 70 ? 'Stable' : body.health > 35 ? 'Severe Trauma' : 'Critical Condition';

    // Region pill mini-selector for accessibility
    const selectorPills = REGION_ORDER.map((id) => {
      const isSel = id === this.selected;
      const reg = region(body, id);
      const m = REGION_METADATA[id];
      const hasBleed = reg.wounds.some((w) => effectiveBleed(w) > 0);
      const pillCls = ['reg-pill', isSel ? 'active' : '', hasBleed ? 'bleed' : reg.wounds.length ? 'hurt' : ''].filter(Boolean).join(' ');
      return `<button data-action="select" data-region="${id}" class="${pillCls}">${esc(m.name)}${reg.wounds.length ? ` <b class="badge-dot"></b>` : ''}</button>`;
    }).join('');

    setHtml(this.root, `
      <div class="panel-head medical-head">
        <div class="head-title">
          <span class="heart-pulse">❤️</span>
          <span class="head-text">Medical Status — <b class="${overallHealthCls}">${body.health.toFixed(0)}%</b> <span class="status-badge ${overallHealthCls}">${statusText}</span></span>
        </div>
        <div class="head-actions">
          ${painPillBtn}
          <button data-action="close" class="close-btn" title="Close (H / Esc)">✕</button>
        </div>
      </div>

      <div class="bio-banner">
        <div class="bio-metric">
          <span class="bio-label">Hemorrhage</span>
          <span class="bio-val ${bleeding ? 'bad pulse' : 'good'}">${bleeding ? `-${totalBleed(body).toFixed(2)}/s` : 'None'}</span>
        </div>
        <div class="bio-metric">
          <span class="bio-label">Systemic Pain</span>
          <span class="bio-val ${v.pain > 40 ? 'bad' : v.pain > 10 ? 'warnc' : 'good'}">${Math.round(v.pain)}%${body.painkillerTimer > 0 ? ` (Dull)` : ''}</span>
        </div>
        <div class="bio-metric">
          <span class="bio-label">Zombie Infection</span>
          <span class="bio-val ${body.zombieInfected ? 'bad blink' : 'good'}">${body.zombieInfected ? 'POSITIVE ☣' : 'Clear'}</span>
        </div>
        <div class="bio-metric">
          <span class="bio-label">Locomotion</span>
          <span class="bio-val ${canSprint(body) ? 'good' : 'bad'}">${canSprint(body) ? 'Sprint OK' : 'No Sprint'}</span>
        </div>
      </div>

      <div class="body-layout">
        <div class="silhouette-column">
          <div class="mannequin-wrapper">
            ${renderMannequinSvg(body, p, this.selected)}
          </div>
          <div class="mannequin-controls">
            <button data-action="cycle-prev" class="cycle-btn">◄ Prev</button>
            <span class="cycle-hint dim">${esc(meta.name)}</span>
            <button data-action="cycle-next" class="cycle-btn">Next ►</button>
          </div>
          <div class="mannequin-legend">
            <span class="leg-item"><i class="leg-dot healthy"></i> Healthy</span>
            <span class="leg-item"><i class="leg-dot bleeding"></i> Bleeding</span>
            <span class="leg-item"><i class="leg-dot bandaged"></i> Bandaged</span>
            <span class="leg-item"><i class="leg-dot dirty"></i> Dirty</span>
            <span class="leg-item"><i class="leg-dot armored"></i> Protected</span>
          </div>
          <div class="reg-pills-wrap">${selectorPills}</div>
        </div>

        <div class="detail-column">
          <div class="detail-header">
            <div class="detail-title-row">
              <h3>${esc(meta.name)}</h3>
              <span class="dim small">${esc(meta.subtitle)}</span>
            </div>
            <div class="region-hp-bar">
              ${bar('Integrity', r.hp, 100, r.hp > 70 ? 'var(--sev-ok, #4ade80)' : r.hp > 35 ? 'var(--sev-mid, #f59e0b)' : 'var(--sev-bad, #ef4444)')}
            </div>
            <div class="clinical-role dim">${esc(meta.clinicalRole)}</div>
          </div>

          <div class="detail-section">
            <div class="section-title">TRAUMA & WOUNDS (${r.wounds.length})</div>
            <div class="wounds-list">
              ${r.wounds.length ? r.wounds.map(describeWound).join('') : '<div class="healthy-notice"><span class="good">✓</span> No injuries in this region. Tissue healthy.</div>'}
            </div>
          </div>

          <div class="detail-section">
            <div class="section-title">PROTECTION & ARMOR</div>
            <div class="cover-list">
              ${cover.length ? cover.map(coverLine).join('') : '<div class="unprotected-alert warnc">⚠️ Unprotected — Nothing worn protects this region.</div>'}
            </div>
          </div>

          <div class="detail-section">
            <div class="section-title">FIELD TREATMENTS</div>
            <div class="med-actions-grid">
              ${medBtn('BANDAGE', '🩹 Bandage', 'Bandage', hasUnbandaged, hasUnbandaged)}
              ${medBtn('DIRTY_BANDAGE', '🧻 Rag Bandage', 'RippedSheet', hasUnbandaged, false)}
              ${medBtn('DISINFECT', '🧪 Disinfect', 'Disinfectant', hasUndisinfected, false)}
              ${medBtn('STITCH', '🪡 Suture', 'SutureNeedle', hasUnstitched, hasUnstitched)}
              ${medBtn('SPLINT', '🪵 Splint', 'Splint', hasUnsplinted, hasUnsplinted)}
              ${medBtn('REMOVE_BANDAGE', '✂️ Remove Bandage', null, hasAnyBandage, hasDirty)}
            </div>
            ${busy}
          </div>

          ${medicineSection(p)}

          <div class="penalties-card">
            <div class="pen-stat"><span>Melee Swing:</span> <b>×${meleeSpeedMult(body).toFixed(2)}</b></div>
            <div class="pen-stat"><span>Aim Scatter:</span> <b>×${aimScatterMult(body).toFixed(2)}</b></div>
            <div class="pen-stat"><span>Movement:</span> <b>×${moveSpeedMult(body).toFixed(2)}</b></div>
            <div class="pen-stat"><span>Injured Arms:</span> <b>${injuredArms(body)} / 2</b></div>
          </div>
        </div>
      </div>`);
  }
}
