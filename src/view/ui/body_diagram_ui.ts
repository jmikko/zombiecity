import type { Simulation } from '../../sim/sim_loop';
import type { UiCommand } from '../../sim/intent';
import { BodyRegionId, type Wound } from '../../core/types';
import { region, effectiveBleed, totalBleed, isBleeding, type MedicalAction, REGION_ORDER } from '../../sim/entities/body_health';
import { injuredArms, meleeSpeedMult, aimScatterMult, moveSpeedMult, canSprint } from '../../sim/entities/body_penalties';
import { countOf } from '../../sim/entities/inventory';
import { regionCoverage, type Coverage } from '../../sim/entities/item_info';
import { conditionBar } from './item_rows';
import { el, esc, setHtml, onAction, bar } from './dom';
import { REGION_METADATA, renderMannequinSvg } from './body_silhouette';
import { woundInfectionTags, medicineSection } from './medicine_view';
import { t, itemName } from '../../i18n';

const regionText = (id: BodyRegionId, f: 'name' | 'sub' | 'role'): string => t(`body.region.${id}.${f}`);

/** H: anatomical inspection & field medical treatment workstation. */

function describeWound(w: Wound): string {
  const bleed = effectiveBleed(w);
  const tags: string[] = [];
  if (bleed > 0) tags.push(`<span class="badge bad pulse">🩸 -${bleed.toFixed(2)} HP/s</span>`);
  if (w.isBandaged) {
    tags.push(w.bandageDirty ? `<span class="badge warn">⚠️ ${t('body.tag.dirty')}</span>` : `<span class="badge good">🩹 ${t('body.tag.bandaged')}</span>`);
  } else if (w.type !== 'FRACTURE') {
    tags.push(`<span class="badge bad">${t('body.tag.untreated')}</span>`);
  }
  if (w.isStitched) tags.push(`<span class="badge good">🪡 ${t('body.tag.stitched')}</span>`);
  else if (w.type === 'DEEP_WOUND') tags.push(`<span class="badge warn">${t('body.tag.needsSuture')}</span>`);
  if (w.isSplinted) tags.push(`<span class="badge good">🪵 ${t('body.tag.splinted')}</span>`);
  else if (w.type === 'FRACTURE') tags.push(`<span class="badge bad">${t('body.tag.needsSplint')}</span>`);
  if (w.isDisinfected) tags.push(`<span class="badge good">🧪 ${t('body.tag.sterilized')}</span>`);
  if (w.causesZombieInfection) tags.push(`<span class="badge bad blink">☣ ${t('body.tag.biohazard')}</span>`);
  tags.push(...woundInfectionTags(w));

  const h = Math.max(0, w.healRemaining / 3600);
  const typeName = t(`body.wound.${w.type}`);
  return `
    <div class="wound-card">
      <div class="wound-head">
        <span class="wound-type">${esc(typeName)}</span>
        <span class="wound-time dim">${t('body.timeLeft', { h: h.toFixed(1) })}</span>
      </div>
      <div class="wound-tags">${tags.join(' ')}</div>
    </div>`;
}

function coverLine(c: Coverage): string {
  const name = itemName(c.stack.itemId);
  return `
    <div class="cover-card">
      <div class="cover-info">
        <span class="cover-name">🛡 ${esc(name)}</span>
        ${conditionBar(c.condition)}
      </div>
      <div class="cover-stats dim">
        <span>${t('body.bite')} <b>${Math.round(c.bite * 100)}%</b></span> · 
        <span>${t('body.scratch')} <b>${Math.round(c.scratch * 100)}%</b></span>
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
      ? `<button data-action="use-painkillers" class="pain-btn" title="${t('body.painTip')}">💊 ${t('body.takePainkillers', { n: painkillerCount })}</button>`
      : '';

    const busy = p.action?.kind === 'MEDICAL'
      ? `<div class="action-busy"><span class="busy-dot"></span> ${t('body.busy')}</div>`
      : '';

    const overallHealthCls = body.health > 75 ? 'good' : body.health > 40 ? 'warnc' : 'bad';
    const statusText = t(body.health >= 100 ? 'body.status.optimal' : body.health > 70 ? 'body.status.stable' : body.health > 35 ? 'body.status.severe' : 'body.status.critical');

    // Region pill mini-selector for accessibility
    const selectorPills = REGION_ORDER.map((id) => {
      const isSel = id === this.selected;
      const reg = region(body, id);
      const hasBleed = reg.wounds.some((w) => effectiveBleed(w) > 0);
      const pillCls = ['reg-pill', isSel ? 'active' : '', hasBleed ? 'bleed' : reg.wounds.length ? 'hurt' : ''].filter(Boolean).join(' ');
      return `<button data-action="select" data-region="${id}" class="${pillCls}">${esc(regionText(id, 'name'))}${reg.wounds.length ? ` <b class="badge-dot"></b>` : ''}</button>`;
    }).join('');

    setHtml(this.root, `
      <div class="panel-head medical-head">
        <div class="head-title">
          <span class="heart-pulse">❤️</span>
          <span class="head-text">${t('body.title')} — <b class="${overallHealthCls}">${body.health.toFixed(0)}%</b> <span class="status-badge ${overallHealthCls}">${statusText}</span></span>
        </div>
        <div class="head-actions">
          ${painPillBtn}
          <button data-action="close" class="close-btn" title="${t('body.closeTip')}">✕</button>
        </div>
      </div>

      <div class="bio-banner">
        <div class="bio-metric">
          <span class="bio-label">${t('body.hemorrhage')}</span>
          <span class="bio-val ${bleeding ? 'bad pulse' : 'good'}">${bleeding ? `-${totalBleed(body).toFixed(2)}/s` : t('body.none')}</span>
        </div>
        <div class="bio-metric">
          <span class="bio-label">${t('body.pain')}</span>
          <span class="bio-val ${v.pain > 40 ? 'bad' : v.pain > 10 ? 'warnc' : 'good'}">${Math.round(v.pain)}%${body.painkillerTimer > 0 ? ` ${t('body.dull')}` : ''}</span>
        </div>
        <div class="bio-metric">
          <span class="bio-label">${t('body.infection')}</span>
          <span class="bio-val ${body.zombieInfected ? 'bad blink' : 'good'}">${body.zombieInfected ? t('body.positive') : t('body.clear')}</span>
        </div>
        <div class="bio-metric">
          <span class="bio-label">${t('body.locomotion')}</span>
          <span class="bio-val ${canSprint(body) ? 'good' : 'bad'}">${canSprint(body) ? t('body.sprintOk') : t('body.noSprint')}</span>
        </div>
      </div>

      <div class="body-layout">
        <div class="silhouette-column">
          <div class="mannequin-wrapper">
            ${renderMannequinSvg(body, p, this.selected)}
          </div>
          <div class="mannequin-controls">
            <button data-action="cycle-prev" class="cycle-btn">◄ ${t('body.prev')}</button>
            <span class="cycle-hint dim">${esc(regionText(meta.id, 'name'))}</span>
            <button data-action="cycle-next" class="cycle-btn">${t('body.next')} ►</button>
          </div>
          <div class="mannequin-legend">
            <span class="leg-item"><i class="leg-dot healthy"></i> ${t('body.leg.healthy')}</span>
            <span class="leg-item"><i class="leg-dot bleeding"></i> ${t('body.leg.bleeding')}</span>
            <span class="leg-item"><i class="leg-dot bandaged"></i> ${t('body.leg.bandaged')}</span>
            <span class="leg-item"><i class="leg-dot dirty"></i> ${t('body.leg.dirty')}</span>
            <span class="leg-item"><i class="leg-dot armored"></i> ${t('body.leg.protected')}</span>
          </div>
          <div class="reg-pills-wrap">${selectorPills}</div>
        </div>

        <div class="detail-column">
          <div class="detail-header">
            <div class="detail-title-row">
              <h3>${esc(regionText(meta.id, 'name'))}</h3>
              <span class="dim small">${esc(regionText(meta.id, 'sub'))}</span>
            </div>
            <div class="region-hp-bar">
              ${bar(t('body.integrity'), r.hp, 100, r.hp > 70 ? 'var(--sev-ok, #4ade80)' : r.hp > 35 ? 'var(--sev-mid, #f59e0b)' : 'var(--sev-bad, #ef4444)')}
            </div>
            <div class="clinical-role dim">${esc(regionText(meta.id, 'role'))}</div>
          </div>

          <div class="detail-section">
            <div class="section-title">${t('body.wounds', { n: r.wounds.length })}</div>
            <div class="wounds-list">
              ${r.wounds.length ? r.wounds.map(describeWound).join('') : `<div class="healthy-notice"><span class="good">✓</span> ${t('body.noWounds')}</div>`}
            </div>
          </div>

          <div class="detail-section">
            <div class="section-title">${t('body.protection')}</div>
            <div class="cover-list">
              ${cover.length ? cover.map(coverLine).join('') : `<div class="unprotected-alert warnc">⚠️ ${t('body.unprotected')}</div>`}
            </div>
          </div>

          <div class="detail-section">
            <div class="section-title">${t('body.treatments')}</div>
            <div class="med-actions-grid">
              ${medBtn('BANDAGE', `🩹 ${t('body.treat.BANDAGE')}`, 'Bandage', hasUnbandaged, hasUnbandaged)}
              ${medBtn('DIRTY_BANDAGE', `🧻 ${t('body.treat.DIRTY_BANDAGE')}`, 'RippedSheet', hasUnbandaged, false)}
              ${medBtn('DISINFECT', `🧪 ${t('body.treat.DISINFECT')}`, 'Disinfectant', hasUndisinfected, false)}
              ${medBtn('STITCH', `🪡 ${t('body.treat.STITCH')}`, 'SutureNeedle', hasUnstitched, hasUnstitched)}
              ${medBtn('SPLINT', `🪵 ${t('body.treat.SPLINT')}`, 'Splint', hasUnsplinted, hasUnsplinted)}
              ${medBtn('REMOVE_BANDAGE', `✂️ ${t('body.treat.REMOVE_BANDAGE')}`, null, hasAnyBandage, hasDirty)}
            </div>
            ${busy}
          </div>

          ${medicineSection(p)}

          <div class="penalties-card">
            <div class="pen-stat"><span>${t('body.pen.melee')}:</span> <b>×${meleeSpeedMult(body).toFixed(2)}</b></div>
            <div class="pen-stat"><span>${t('body.pen.aim')}:</span> <b>×${aimScatterMult(body).toFixed(2)}</b></div>
            <div class="pen-stat"><span>${t('body.pen.move')}:</span> <b>×${moveSpeedMult(body).toFixed(2)}</b></div>
            <div class="pen-stat"><span>${t('body.pen.arms')}:</span> <b>${injuredArms(body)} / 2</b></div>
          </div>
        </div>
      </div>`);
  }
}
