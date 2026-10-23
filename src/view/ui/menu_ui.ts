import { OCCUPATIONS, TRAITS } from '../../data/skills_registry';
import type { NewGameOptions } from '../../sim/spawn';
import { el, esc, onAction } from './dom';

/** New-game (occupation / traits / seed) and game-over screens. */
export class MenuUi {
  readonly root: HTMLElement;

  constructor(parent: HTMLElement, private onStart: (o: NewGameOptions) => void, private onLoad: () => boolean) {
    this.root = el('div', 'menu', parent);
    onAction(this.root, (action) => {
      if (action === 'start') this.start();
      if (action === 'load' && this.onLoad()) this.hide();
    });
  }

  showNewGame(defaults: { seed: number; map: 'test' | 'neighborhood' | 'county'; hasSave: boolean }): void {
    const occ = OCCUPATIONS.map((o) => `<option value="${o.id}">${esc(o.name)} — ${esc(o.description)}</option>`).join('');
    const traits = TRAITS.map((t) => `<label class="trait"><input type="checkbox" value="${t.id}"> ${esc(t.name)} <span class="dim">${esc(t.description)}</span></label>`).join('');
    this.root.innerHTML = `<div class="menu-card">
      <h1>ZOMBIE CITY</h1><div class="dim">An isometric survival simulation. This is how you died.</div>
      <label>Occupation <select id="m-occ">${occ}</select></label>
      <div class="traits">${traits}</div>
      <div class="row"><label>Map <select id="m-map"><option value="neighborhood">Procedural neighbourhood</option><option value="test">Phase 1 test house</option></select></label>
      <label>Seed <input id="m-seed" type="number" value="${defaults.seed}"></label></div>
      <div class="buttons"><button data-action="start" class="primary">Start</button>${defaults.hasSave ? '<button data-action="load">Load quick save (F9)</button>' : ''}</div>
    </div>`;
    (this.root.querySelector('#m-map') as HTMLSelectElement).value = defaults.map;
    this.root.classList.add('open');
  }

  showGameOver(cause: string, survived: string): void {
    this.root.innerHTML = `<div class="menu-card"><h1>YOU DIED</h1><div>${esc(cause)}</div><div class="dim">${esc(survived)}</div>
      <div class="buttons"><button data-action="load">Load quick save</button><button class="primary" onclick="location.reload()">New game</button></div></div>`;
    this.root.classList.add('open');
  }

  hide(): void {
    this.root.classList.remove('open');
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  private start(): void {
    const q = <T extends HTMLElement>(sel: string): T => this.root.querySelector(sel) as T;
    const traits = [...this.root.querySelectorAll<HTMLInputElement>('.trait input:checked')].map((i) => i.value);
    this.onStart({
      seed: Number(q<HTMLInputElement>('#m-seed').value) || 1,
      map: q<HTMLSelectElement>('#m-map').value as 'test' | 'neighborhood',
      occupation: q<HTMLSelectElement>('#m-occ').value,
      traits,
    });
    this.hide();
  }
}
