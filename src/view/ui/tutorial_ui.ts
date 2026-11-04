import type { ZombieType } from '../../data/zombies_registry';
import { ZOMBIES } from '../../data/zombies_registry';
import type { PlaceWhat } from '../../sim/entities/placement';
import type { UiCommand } from '../../sim/intent';
import type { Simulation } from '../../sim/sim_loop';
import type { TutorialState, TutorialStep } from '../../sim/tutorial';
import { TUTORIAL_STEP_ORDER } from '../../sim/tutorial';
import { STEP_DEFS } from '../../sim/tutorial_steps';
import { el, esc, onAction } from './dom';
import {
  TRAINING_DIRECTIONS, ZOMBIE_TIPS, CATEGORY_ICONS,
} from './tutorial_topics';
import { renderStepGuide, renderInfraActions } from './tutorial_guide';
import { t, tOr, zombieName } from '../../i18n';

const CHEST_STEPS = new Set<TutorialStep>([
  'LOOT', 'INVENTORY_GEAR', 'BANDAGE', 'MELEE_COMBAT', 'STEALTH_KILL', 'FIREARMS', 'THROWABLES',
  'BARRICADE', 'CRAFTING_BUILDING', 'PLUMBING_SINK', 'GENERATOR_POWER', 'SOLAR_POWER', 'WIRE_GRID',
  'WILDERNESS', 'CORPSE_SANITATION',
]);

const TARGET_STEPS = new Set<TutorialStep>([
  'MELEE_COMBAT', 'SHOVE_STOMP', 'STEALTH_KILL', 'FIREARMS', 'THROWABLES',
]);

const CARPENTRY_STEPS = new Set<TutorialStep>([
  'BARRICADE', 'CRAFTING_BUILDING',
]);

export class TutorialRangeUi {
  readonly root: HTMLElement;
  private activeTab: 'GUIDE' | 'AUDIO' = 'GUIDE';
  private selectedType: ZombieType = 'SHAMBLER';
  private selectedDir = 'AHEAD';
  private distance = 8;
  private open = false;
  private lastTutorial: TutorialState | null = null;

  constructor(
    parent: HTMLElement,
    private readonly send: (cmd: UiCommand) => void,
    private readonly playVoice: (type: ZombieType, offset: { x: number; y: number }) => void,
    private readonly onExit: () => void,
    private readonly onOpenHealth?: () => void,
    private readonly onOpenMap?: () => void,
    private readonly onPlace?: (w: PlaceWhat) => void,
  ) {
    this.root = el('div', 'tutorial-panel', parent);
    this.bindEvents();
    this.render();
  }

  show(): void {
    this.open = true;
    this.root.classList.add('visible');
    this.render();
  }

  hide(): void {
    this.open = false;
    this.root.classList.remove('visible');
  }

  update(sim: Simulation): void {
    if (!this.open) return;
    const tut = sim.state.tutorial;
    if (!tut) return;
    const changed =
      !this.lastTutorial ||
      this.lastTutorial.step !== tut.step ||
      this.lastTutorial.completed !== tut.completed ||
      this.lastTutorial.reviewing !== tut.reviewing || this.lastTutorial.instruction !== tut.instruction ||
      Math.abs(this.lastTutorial.progress - tut.progress) > 0.1;
    if (changed) {
      this.lastTutorial = { ...tut };
      this.render();
    }
  }

  private getOffset(): { x: number; y: number } {
    const dir = TRAINING_DIRECTIONS.find((d) => d.id === this.selectedDir) ?? TRAINING_DIRECTIONS[0]!;
    if (dir.id === 'WALL') return { x: 8, y: -1 };
    const len = Math.hypot(dir.dx, dir.dy) || 1;
    return {
      x: Math.round((dir.dx / len) * this.distance),
      y: Math.round((dir.dy / len) * this.distance),
    };
  }

  private bindEvents(): void {
    onAction(this.root, (action, data) => {
      const off = this.getOffset();
      switch (action) {
        case 'set-tab':
          this.activeTab = data.tab as 'GUIDE' | 'AUDIO';
          this.render();
          break;
        case 'prev-step':
          this.send({ type: 'PREV_TUTORIAL_STEP' });
          break;
        case 'next-step':
          this.send({ type: 'NEXT_TUTORIAL_STEP' });
          break;
        case 'whistle-btn':
          this.send({ type: 'WHISTLE' });
          break;
        case 'open-health-btn':
          this.onOpenHealth?.();
          this.send({ type: 'INSPECT_HEALTH' });
          break;
        case 'open-map-btn':
          this.onOpenMap?.();
          break;
        case 'take-supplies': this.send({ type: 'TAKE_TUTORIAL_SUPPLIES', category: data.cat as any }); break;
        case 'plumb-sink-btn':
          this.send({ type: 'TAKE_TUTORIAL_SUPPLIES', category: 'PLUMBING' });
          this.send({ type: 'PLUMB_SINK' });
          break;
        case 'place-wire-btn':
        case 'place-solar-btn':
          this.send({ type: 'TAKE_TUTORIAL_SUPPLIES', category: 'PLUMBING' });
          if (this.onPlace) this.onPlace({ kind: action === 'place-solar-btn' ? 'SOLAR' : 'WIRE' });
          else this.send({ type: 'PLACE_WIRE', isSolar: action === 'place-solar-btn' });
          break;
        case 'fill-bottles-btn':
          this.send({ type: 'TAKE_TUTORIAL_SUPPLIES', category: 'PLUMBING' });
          this.send({ type: 'FILL_BOTTLES' });
          break;
        case 'grab-carpentry-btn': this.send({ type: 'GRAB_CARPENTRY_KIT' }); break;
        case 'equip-knife-btn': this.send({ type: 'EQUIP_TUTORIAL_KNIFE' }); break;
        case 'spawn-target-btn': this.send({ type: 'SPAWN_TUTORIAL_ZOMBIE', zombieType: this.selectedType, offset: { x: -3, y: -3 }, mode: 'DORMANT' }); break;
        case 'test-voice': this.playVoice(this.selectedType, off); break;
        case 'spawn-dummy': this.send({ type: 'SPAWN_TUTORIAL_ZOMBIE', zombieType: this.selectedType, offset: off, mode: 'DORMANT' }); break;
        case 'spawn-pursuer': this.send({ type: 'SPAWN_TUTORIAL_ZOMBIE', zombieType: this.selectedType, offset: off, mode: 'PURSUE' }); break;
        case 'clear-zombies': this.send({ type: 'CLEAR_TUTORIAL_ZOMBIES' }); break;
        case 'spawn-survivor': this.send({ type: 'SPAWN_TUTORIAL_SURVIVOR' }); break;
        case 'spawn-dog': this.send({ type: 'SPAWN_TUTORIAL_DOG' }); break;
        case 'exit': this.hide(); this.onExit(); break;
      }
    });

    this.root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.tagName !== 'INPUT' && target.tagName !== 'SELECT' && target.tagName !== 'TEXTAREA') {
        (document.activeElement as HTMLElement | null)?.blur();
      }
    });

    this.root.addEventListener('change', (e) => {
      const target = e.target as HTMLSelectElement | HTMLInputElement;
      if (target.name === 'tut-step-select') {
        this.send({ type: 'SET_TUTORIAL_STEP', step: target.value as TutorialStep });
      }
      if (target.name === 'tut-zombie') this.selectedType = target.value as ZombieType;
      if (target.name === 'tut-dir') this.selectedDir = target.value;
      if (target.name === 'tut-dist') this.distance = Number(target.value);
      target.blur();
      this.render();
    });
  }

  private render(): void {
    if (!this.open) return;
    const tut = this.lastTutorial;
    const stepIdx = tut ? tut.stepIndex : 0;
    const totalSteps = tut ? tut.totalSteps : TUTORIAL_STEP_ORDER.length;
    const stepDef = tut ? STEP_DEFS[tut.step] : STEP_DEFS.SNEAK;
    const cat = stepDef.category;
    const icon = CATEGORY_ICONS[cat] ?? '📖';

    const stepOptions = TUTORIAL_STEP_ORDER.map((step, idx) => {
      const d = STEP_DEFS[step];
      const selected = tut?.step === step ? 'selected' : '';
      const stepNum = idx + 1;
      const cIcon = CATEGORY_ICONS[d.category] ?? '';
      return `<option value="${step}" ${selected}>${stepNum}. ${cIcon} ${esc(d.title)}</option>`;
    }).join('');

    const pct = tut && tut.target > 0 ? Math.min(100, Math.round((tut.progress / tut.target) * 100)) : 0;
    const progressText = tut
      ? tut.completed
        ? t('tut.complete')
        : tut.step === 'STEALTH_LURE' || tut.step === 'SURVIVE'
        ? t(tut.step === 'SURVIVE' ? 'tut.zombiesDown' : 'tut.whistles', { n: Math.floor(tut.progress), target: tut.target })
        : tut.target > 1
        ? `${tut.progress.toFixed(1)}s / ${tut.target.toFixed(1)}s`
        : pct >= 100
        ? t('tut.done')
        : t('tut.inProgress')
      : '';

    const isReview = !!tut?.reviewing;
    const guideBody = `
      <div class="tut-guide-box">
        <div class="tut-step-meta">
          <span class="tut-badge">${icon} ${esc(tOr(`tut.cat.${cat}`, cat))}</span>
          <span class="tut-counter">${isReview ? `📖 ${t('tut.reviewing')} ` : ''}${t('tut.stepOf', { n: stepIdx + 1, total: totalSteps })}</span>
        </div>
        <h4 class="tut-step-title">${esc(stepDef.title)}</h4>
        ${renderStepGuide(stepDef)}
        <div class="tut-tip-box">
          <span class="tut-tip-label">💡 ${t('tut.proTip')}</span>
          <span>${esc(stepDef.hint)}</span>
        </div>
        ${tut?.step === 'STEALTH_LURE' ? `<div class="tut-whistle-row"><button data-action="whistle-btn" class="primary tut-whistle-btn">📣 ${t('tut.btn.whistle')}</button></div>` : ''}
        ${tut?.step === 'BANDAGE' ? `<div class="tut-whistle-row"><button data-action="open-health-btn" class="primary tut-whistle-btn">🩺 ${t('tut.btn.health')}</button></div>` : ''}
        ${tut?.step === 'STEALTH_KILL' ? `<div class="tut-whistle-row"><button data-action="equip-knife-btn" class="primary tut-whistle-btn">🔪 ${t('tut.btn.knife')}</button></div>` : ''}
        ${tut?.step && TARGET_STEPS.has(tut.step) ? `<div class="tut-whistle-row"><button data-action="spawn-target-btn" class="primary tut-whistle-btn">🧟 ${t('tut.btn.target')}</button></div>` : ''}
        ${tut?.step === 'THROWABLES' ? `<div class="tut-whistle-row"><button data-action="take-supplies" data-cat="THROWABLES" class="primary tut-whistle-btn">⏰ ${t('tut.btn.throwables')}</button></div>` : ''}
        ${tut?.step && CARPENTRY_STEPS.has(tut.step) ? `<div class="tut-whistle-row"><button data-action="take-supplies" data-cat="CARPENTRY" class="primary tut-whistle-btn">🔨 ${t('tut.btn.carpentry')}</button></div>` : ''}
        ${tut ? renderInfraActions(tut.step) : ''}
        ${tut?.step === 'WILDERNESS' ? `<div class="tut-whistle-row"><button data-action="take-supplies" data-cat="WILDERNESS" class="primary tut-whistle-btn">🌾 ${t('tut.btn.wilderness')}</button></div>` : ''}
        ${tut?.step === 'CORPSE_SANITATION' ? `<div class="tut-whistle-row"><button data-action="take-supplies" data-cat="SANITATION" class="primary tut-whistle-btn">🧹 ${t('tut.btn.sanitation')}</button></div>` : ''}
        ${tut?.step === 'DOG_COMPANION' ? `<div class="tut-whistle-row"><button data-action="spawn-dog" class="primary tut-whistle-btn">🐕 ${t('tut.btn.dog')}</button></div>` : ''}
        ${tut?.step === 'MAP_RADIO' ? `<div class="tut-whistle-row"><button data-action="open-map-btn" class="primary tut-whistle-btn">🗺️ ${t('tut.btn.map')}</button></div><div class="tut-whistle-row" style="margin-top:6px"><button data-action="take-supplies" data-cat="RADIO" class="tut-whistle-btn">📻 ${t('tut.btn.radio')}</button></div>` : ''}
        ${tut?.step && CHEST_STEPS.has(tut.step) ? `<div class="tut-chest-box">📦 ${t('tut.chest')}</div>` : ''}

        <div class="tut-progress-wrap">
          <div class="tut-progress-bar" style="width: ${tut?.completed ? 100 : pct}%"></div>
          <span class="tut-progress-text">${esc(progressText)}</span>
        </div>

        <div class="tut-nav-row">
          <button data-action="prev-step" ${stepIdx === 0 ? 'disabled' : ''}>◄ ${t('tut.prev')}</button>
          <button data-action="next-step" class="primary">${tut?.completed || pct >= 100 || isReview ? t('tut.next') : t('tut.completeNext')} ►</button>
        </div>

        <label class="tut-row select-row">
          <b>${t('tut.jump')}</b>
          <select name="tut-step-select">${stepOptions}</select>
        </label>
      </div>

      <div class="tut-quick-actions">
        <button data-action="spawn-dummy">🧟 ${t('tut.btn.spawnZombie')}</button>
        <button data-action="clear-zombies">🧹 ${t('tut.btn.clear')}</button>
        <button data-action="spawn-survivor" style="grid-column: 1 / -1">🤝 ${t('tut.btn.survivor')}</button>
      </div>
    `;

    const types = (Object.keys(ZOMBIES) as ZombieType[]).map((zt) =>
      `<option value="${zt}" ${zt === this.selectedType ? 'selected' : ''}>${esc(zombieName(zt))}</option>`,
    ).join('');

    const dirs = TRAINING_DIRECTIONS.map((d) =>
      `<label class="tut-choice"><input type="radio" name="tut-dir" value="${d.id}" ${d.id === this.selectedDir ? 'checked' : ''}>
       <span>${esc(t(`tut.dir.${d.id}`))}</span></label>`,
    ).join('');

    const audioBody = `
      <div class="tut-audio-box">
        <label class="tut-row"><b>${t('tut.zombieThreat')}</b>
          <select name="tut-zombie">${types}</select>
        </label>
        <div class="tut-tip">${esc(tOr(`tut.tip.${this.selectedType}`, ZOMBIE_TIPS[this.selectedType]))}</div>

        <div class="tut-section-title">${t('tut.soundDir')}</div>
        <div class="tut-dirs">${dirs}</div>

        <label class="tut-row"><b>${t('tut.distance')}</b>
          <select name="tut-dist">
            <option value="4" ${this.distance === 4 ? 'selected' : ''}>${t('tut.dist.close')}</option>
            <option value="8" ${this.distance === 8 ? 'selected' : ''}>${t('tut.dist.medium')}</option>
            <option value="15" ${this.distance === 15 ? 'selected' : ''}>${t('tut.dist.far')}</option>
          </select>
        </label>

        <div class="tut-actions">
          <button data-action="test-voice" class="primary">🔊 ${t('tut.btn.voice')}</button>
          <button data-action="spawn-dummy">🧟 ${t('tut.btn.dummy')}</button>
          <button data-action="spawn-pursuer">🏃 ${t('tut.btn.pursuer')}</button>
          <button data-action="clear-zombies">🧹 ${t('tut.btn.clearAll')}</button>
        </div>

        <div class="tut-hint-box">${t('tut.headphones')}</div>
      </div>
    `;

    this.root.innerHTML = `
      <div class="tut-card">
        <div class="tut-header">
          <h3>🎓 ${t('tut.title')}</h3>
          <button data-action="exit" class="tut-close" title="${t('tut.exitTip')}">✕</button>
        </div>
        <div class="tut-tabs">
          <button data-action="set-tab" data-tab="GUIDE" class="${this.activeTab === 'GUIDE' ? 'active' : ''}">📖 ${t('tut.tab.guide')}</button>
          <button data-action="set-tab" data-tab="AUDIO" class="${this.activeTab === 'AUDIO' ? 'active' : ''}">🎧 ${t('tut.tab.audio')}</button>
        </div>
        <div class="tut-body">
          ${this.activeTab === 'GUIDE' ? guideBody : audioBody}
        </div>
      </div>
    `;
  }
}
