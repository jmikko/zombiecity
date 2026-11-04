import type { Simulation } from '../../sim/sim_loop';
import { SKILLS, occupationById, traitById } from '../../data/skills_registry';
import { xpProgress } from '../../sim/entities/skills_tracker';
import type { UiCommand } from '../../sim/intent';
import { conditionSection } from './condition_view';
import { el, esc, setHtml, onAction } from './dom';

/** C: character sheet with learn-by-doing XP bars. */
export class CharacterUi {
  readonly root: HTMLElement;

  constructor(parent: HTMLElement, private send?: (cmd: UiCommand) => void) {
    this.root = el('div', 'panel char-panel', parent);
    onAction(this.root, (a) => {
      if (a === 'close') this.toggle(false);
      if (a === 'exercise') this.send?.({ type: 'EXERCISE' });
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
    const occ = occupationById(p.skills.occupation);
    const traits = p.skills.traits.map((t) => traitById(t)?.name ?? t).join(', ') || 'none';
    const rows = SKILLS.map((def) => {
      const xp = xpProgress(p.skills, def.id);
      const pct = (xp.into / xp.span) * 100;
      const pips = Array.from({ length: 10 }, (_, i) => `<i class="${i < xp.level ? 'on' : ''}"></i>`).join('');
      return `<div class="skill"><div class="skill-top"><b>${esc(def.name)}</b><span class="pips">${pips}</span><span class="lvl">Lv ${xp.level}</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct.toFixed(1)}%;background:#6ab0e0"></div></div>
        <div class="dim small">${esc(def.trainedBy)} → ${esc(def.effect)}</div></div>`;
    }).join('');
    setHtml(this.root, `<div class="panel-head"><span>Character — ${esc(occ.name)}</span><button data-action="close">✕</button></div>
      <div class="dim">Traits: ${esc(traits)}</div>${conditionSection(sim)}${rows}`);
  }
}
