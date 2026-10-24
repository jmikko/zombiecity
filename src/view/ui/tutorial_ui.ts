import type { ZombieType } from '../../data/zombies_registry';
import { ZOMBIES } from '../../data/zombies_registry';
import type { UiCommand } from '../../sim/intent';
import { el, esc, onAction } from './dom';

/**
 * 3D Audio & Zombie Voice Training Range Overlay.
 * Allows the player to test headphone spatialization and practice identifying
 * distinct zombie types by sound from any direction.
 */

export interface DirectionOption {
  id: string;
  label: string;
  dx: number;
  dy: number;
}

export const TRAINING_DIRECTIONS: DirectionOption[] = [
  { id: 'AHEAD', label: 'Ahead (Top of screen — Crisp)', dx: -1, dy: -1 },
  { id: 'RIGHT', label: 'Right (East)', dx: 1, dy: -1 },
  { id: 'BEHIND', label: 'Behind (Bottom of screen — Muffled)', dx: 1, dy: 1 },
  { id: 'LEFT', label: 'Left (West)', dx: -1, dy: 1 },
  { id: 'WALL', label: 'Behind Test Wall (Occluded)', dx: 1, dy: 0 },
];

export const ZOMBIE_TIPS: Record<ZombieType, string> = {
  SHAMBLER: 'Hollow, dragging moan. Standard slow rotter.',
  SPRINTER: 'Frenzied rabid snarl & panting. High threat: run or draw weapon!',
  BRUTE: 'Subterranean sub-bass roar & chest growl. Heavy juggernaut.',
  SCREAMER: 'Shrill weeping banshee flutter. Alerts nearby hordes if not silenced!',
  CRAWLER: 'Low raspy floor scrape & choking wheeze. Lurks below sightlines.',
  RIOT: 'Muffled, hollow groan trapped in a helmet visor. Resistant to blunt/blades.',
  BLOATER: 'Disgusting wet bubbling bile gurgles. Explodes into infectious bile!',
  STALKER: 'Chittering throat clicks & icy shadow hiss. Stealth predator.',
  SOLDIER: 'Harsh, choked military combat bark. Tactical armor.',
};

export class TutorialRangeUi {
  readonly root: HTMLElement;
  private selectedType: ZombieType = 'SHAMBLER';
  private selectedDir = 'AHEAD';
  private distance = 8; // tiles
  private open = false;

  constructor(
    parent: HTMLElement,
    private readonly send: (cmd: UiCommand) => void,
    private readonly playVoice: (type: ZombieType, offset: { x: number; y: number }) => void,
    private readonly onExit: () => void,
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

  private getOffset(): { x: number; y: number } {
    const dir = TRAINING_DIRECTIONS.find((d) => d.id === this.selectedDir) ?? TRAINING_DIRECTIONS[0]!;
    if (dir.id === 'WALL') return { x: 8, y: -1 }; // Positioned inside the test shelter
    const len = Math.hypot(dir.dx, dir.dy) || 1;
    return {
      x: Math.round((dir.dx / len) * this.distance),
      y: Math.round((dir.dy / len) * this.distance),
    };
  }

  private bindEvents(): void {
    onAction(this.root, (action) => {
      const off = this.getOffset();
      switch (action) {
        case 'test-voice':
          this.playVoice(this.selectedType, off);
          break;
        case 'spawn-dummy':
          this.send({ type: 'SPAWN_TUTORIAL_ZOMBIE', zombieType: this.selectedType, offset: off, mode: 'DORMANT' });
          break;
        case 'spawn-pursuer':
          this.send({ type: 'SPAWN_TUTORIAL_ZOMBIE', zombieType: this.selectedType, offset: off, mode: 'PURSUE' });
          break;
        case 'clear-zombies':
          this.send({ type: 'CLEAR_TUTORIAL_ZOMBIES' });
          break;
        case 'exit':
          this.hide();
          this.onExit();
          break;
      }
    });

    this.root.addEventListener('change', (e) => {
      const target = e.target as HTMLSelectElement | HTMLInputElement;
      if (target.name === 'tut-zombie') this.selectedType = target.value as ZombieType;
      if (target.name === 'tut-dir') this.selectedDir = target.value;
      if (target.name === 'tut-dist') this.distance = Number(target.value);
      this.render();
    });
  }

  private render(): void {
    if (!this.open) return;
    const types = (Object.keys(ZOMBIES) as ZombieType[]).map((t) =>
      `<option value="${t}" ${t === this.selectedType ? 'selected' : ''}>${esc(ZOMBIES[t].name)}</option>`,
    ).join('');

    const dirs = TRAINING_DIRECTIONS.map((d) =>
      `<label class="tut-choice"><input type="radio" name="tut-dir" value="${d.id}" ${d.id === this.selectedDir ? 'checked' : ''}>
       <span>${esc(d.label)}</span></label>`,
    ).join('');

    const tip = ZOMBIE_TIPS[this.selectedType];

    this.root.innerHTML = `
      <div class="tut-card">
        <div class="tut-header">
          <h3>🎧 3D Audio & Zombie Voice Training</h3>
          <button data-action="exit" class="tut-close" title="Exit Training">✕</button>
        </div>
        <div class="tut-body">
          <label class="tut-row"><b>Zombie Threat:</b>
            <select name="tut-zombie">${types}</select>
          </label>
          <div class="tut-tip">${esc(tip)}</div>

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
            • <b>Ahead vs Behind:</b> Ahead sounds have crisp high frequencies; sounds behind are shadowed by your ear flaps (warm, muffled tone).<br>
            • Press <kbd>Q</kbd> / <kbd>E</kbd> to rotate camera & 3D sound field.<br>
            • Select "Behind Test Wall" to test wall/door lowpass muffling.
          </div>
        </div>
      </div>
    `;
  }
}
