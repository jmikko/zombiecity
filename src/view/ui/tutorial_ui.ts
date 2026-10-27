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
        ? '✓ Complete'
        : tut.step === 'STEALTH_LURE' || tut.step === 'SURVIVE'
        ? `${Math.floor(tut.progress)} / ${tut.target} ${tut.step === 'SURVIVE' ? 'zombies down' : 'whistles'}`
        : tut.target > 1
        ? `${tut.progress.toFixed(1)}s / ${tut.target.toFixed(1)}s`
        : pct >= 100
        ? '✓ Done'
        : 'In progress'
      : '';

    const isReview = !!tut?.reviewing;
    const guideBody = `
      <div class="tut-guide-box">
        <div class="tut-step-meta">
          <span class="tut-badge">${icon} ${esc(cat)}</span>
          <span class="tut-counter">${isReview ? '📖 Reviewing ' : ''}Step ${stepIdx + 1} of ${totalSteps}</span>
        </div>
        <h4 class="tut-step-title">${esc(stepDef.title)}</h4>
        ${renderStepGuide(stepDef)}
        <div class="tut-tip-box">
          <span class="tut-tip-label">💡 Survival Pro Tip:</span>
          <span>${esc(stepDef.hint)}</span>
        </div>
        ${tut?.step === 'STEALTH_LURE' ? `<div class="tut-whistle-row"><button data-action="whistle-btn" class="primary tut-whistle-btn">📣 Whistle / Whisper (Press X or Click)</button></div>` : ''}
        ${tut?.step === 'BANDAGE' ? `<div class="tut-whistle-row"><button data-action="open-health-btn" class="primary tut-whistle-btn">🩺 Open Health Diagram (Press H or Click)</button></div>` : ''}
        ${tut?.step === 'STEALTH_KILL' ? `<div class="tut-whistle-row"><button data-action="equip-knife-btn" class="primary tut-whistle-btn">🔪 Equip Hunting Knife</button></div>` : ''}
        ${tut?.step && TARGET_STEPS.has(tut.step) ? `<div class="tut-whistle-row"><button data-action="spawn-target-btn" class="primary tut-whistle-btn">🧟 Spawn Test Zombie Target</button></div>` : ''}
        ${tut?.step === 'THROWABLES' ? `<div class="tut-whistle-row"><button data-action="take-supplies" data-cat="THROWABLES" class="primary tut-whistle-btn">⏰ Take Distractions & Molotovs</button></div>` : ''}
        ${tut?.step && CARPENTRY_STEPS.has(tut.step) ? `<div class="tut-whistle-row"><button data-action="take-supplies" data-cat="CARPENTRY" class="primary tut-whistle-btn">🔨 Take Carpentry Supplies (Hammer, Nails, Planks)</button></div>` : ''}
        ${tut ? renderInfraActions(tut.step) : ''}
        ${tut?.step === 'WILDERNESS' ? `<div class="tut-whistle-row"><button data-action="take-supplies" data-cat="WILDERNESS" class="primary tut-whistle-btn">🌾 Take Farming & Trapping Supplies</button></div>` : ''}
        ${tut?.step === 'CORPSE_SANITATION' ? `<div class="tut-whistle-row"><button data-action="take-supplies" data-cat="SANITATION" class="primary tut-whistle-btn">🧹 Take Sanitation Supplies (Shovel, Lighter)</button></div>` : ''}
        ${tut?.step === 'MAP_RADIO' ? `<div class="tut-whistle-row"><button data-action="open-map-btn" class="primary tut-whistle-btn">🗺️ Open Training Map (Press M or Click)</button></div><div class="tut-whistle-row" style="margin-top:6px"><button data-action="take-supplies" data-cat="RADIO" class="tut-whistle-btn">📻 Take Emergency Radio & Batteries</button></div>` : ''}
        ${tut?.step && CHEST_STEPS.has(tut.step) ? `<div class="tut-chest-box">📦 <b>Supply Chest:</b> Walk up to the wooden crate on the central dais and press <kbd>F</kbd> to loot all weapons & supplies! Press <kbd>I</kbd> for inventory.</div>` : ''}

        <div class="tut-progress-wrap">
          <div class="tut-progress-bar" style="width: ${tut?.completed ? 100 : pct}%"></div>
          <span class="tut-progress-text">${esc(progressText)}</span>
        </div>

        <div class="tut-nav-row">
          <button data-action="prev-step" ${stepIdx === 0 ? 'disabled' : ''}>◄ Previous</button>
          <button data-action="next-step" class="primary">${tut?.completed || pct >= 100 || isReview ? 'Next Step ►' : 'Complete & Next ►'}</button>
        </div>

        <label class="tut-row select-row">
          <b>Jump to Any Topic:</b>
          <select name="tut-step-select">${stepOptions}</select>
        </label>
      </div>

      <div class="tut-quick-actions">
        <button data-action="spawn-dummy">🧟 Spawn Test Zombie</button>
        <button data-action="clear-zombies">🧹 Clear Zombies</button>
        <button data-action="spawn-survivor" style="grid-column: 1 / -1">🤝 Spawn Friendly Survivor</button>
      </div>
    `;

    const types = (Object.keys(ZOMBIES) as ZombieType[]).map((t) =>
      `<option value="${t}" ${t === this.selectedType ? 'selected' : ''}>${esc(ZOMBIES[t].name)}</option>`,
    ).join('');

    const dirs = TRAINING_DIRECTIONS.map((d) =>
      `<label class="tut-choice"><input type="radio" name="tut-dir" value="${d.id}" ${d.id === this.selectedDir ? 'checked' : ''}>
       <span>${esc(d.label)}</span></label>`,
    ).join('');

    const audioBody = `
      <div class="tut-audio-box">
        <label class="tut-row"><b>Zombie Threat:</b>
          <select name="tut-zombie">${types}</select>
        </label>
        <div class="tut-tip">${esc(ZOMBIE_TIPS[this.selectedType])}</div>

        <div class="tut-section-title">Sound Direction:</div>
        <div class="tut-dirs">${dirs}</div>

        <label class="tut-row"><b>Distance:</b>
          <select name="tut-dist">
            <option value="4" ${this.distance === 4 ? 'selected' : ''}>Close (4 tiles)</option>
            <option value="8" ${this.distance === 8 ? 'selected' : ''}>Medium (8 tiles)</option>
            <option value="15" ${this.distance === 15 ? 'selected' : ''}>Far (15 tiles)</option>
          </select>
        </label>

        <div class="tut-actions">
          <button data-action="test-voice" class="primary">🔊 Play 3D Voice</button>
          <button data-action="spawn-dummy">🧟 Spawn Stationary Dummy</button>
          <button data-action="spawn-pursuer">🏃 Spawn Pursuing Threat</button>
          <button data-action="clear-zombies">🧹 Clear All Zombies</button>
        </div>

        <div class="tut-hint-box">
          <b>🎧 Headphone Tips:</b><br>
          • <b>Ahead vs Behind:</b> Crisp highs ahead; warm muffled tone behind.<br>
          • Press <kbd>Q</kbd> / <kbd>E</kbd> to rotate camera & sound field.<br>
          • Select "Behind Test Wall" to test wall lowpass muffling.
        </div>
      </div>
    `;

    this.root.innerHTML = `
      <div class="tut-card">
        <div class="tut-header">
          <h3>🎓 Survivor Academy & Training</h3>
          <button data-action="exit" class="tut-close" title="Exit to Main Menu">✕</button>
        </div>
        <div class="tut-tabs">
          <button data-action="set-tab" data-tab="GUIDE" class="${this.activeTab === 'GUIDE' ? 'active' : ''}">📖 Guide & Objectives</button>
          <button data-action="set-tab" data-tab="AUDIO" class="${this.activeTab === 'AUDIO' ? 'active' : ''}">🎧 Audio & Range</button>
        </div>
        <div class="tut-body">
          ${this.activeTab === 'GUIDE' ? guideBody : audioBody}
        </div>
      </div>
    `;
  }
}
