import { listSaves, SLOT_NAMES, type SlotId } from '../storage';
import type { SettingsForm } from './settings_ui';
import { el, esc, onAction } from './dom';

/** Esc / P: pause menu with save slots, loading, settings and quitting to the title screen. */

export interface PauseHooks {
  save(slot: SlotId): Promise<boolean>;
  load(slot: SlotId): Promise<boolean>;
  quit(): void;
  settings: SettingsForm;
}

const SAVE_SLOTS: SlotId[] = ['slot1', 'slot2', 'slot3'];

export class PauseUi {
  readonly root: HTMLElement;
  private view: 'main' | 'save' | 'load' | 'settings' = 'main';
  private note = '';

  constructor(parent: HTMLElement, private hooks: PauseHooks) {
    this.root = el('div', 'menu pause', parent);
    onAction(this.root, (a, d) => {
      if (a === 'resume') this.toggle(false);
      if (a === 'view') { this.view = d.view as PauseUi['view']; void this.draw(); }
      if (a === 'save') void this.hooks.save(d.slot as SlotId).then((ok) => { this.note = ok ? `Saved to ${SLOT_NAMES[d.slot as SlotId]}.` : 'Save failed.'; this.view = 'main'; void this.draw(); });
      if (a === 'load') void this.hooks.load(d.slot as SlotId).then((ok) => { if (ok) this.toggle(false); });
      if (a === 'quit') { this.toggle(false); this.hooks.quit(); }
    });
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  toggle(force?: boolean): void {
    const on = force ?? !this.open;
    this.root.classList.toggle('open', on);
    if (on) { this.view = 'main'; this.note = ''; void this.draw(); }
  }

  private async draw(): Promise<void> {
    const back = '<button data-action="view" data-view="main">Back</button>';
    let body = '';
    if (this.view === 'main') {
      body = `<h2>Paused</h2>${this.note ? `<div class="good">${esc(this.note)}</div>` : ''}<div class="menu-buttons">
        <button class="primary" data-action="resume">Resume</button>
        <button data-action="view" data-view="save">Save game</button>
        <button data-action="view" data-view="load">Load game</button>
        <button data-action="view" data-view="settings">Settings</button>
        <button data-action="quit">Quit to main menu <span class="dim small">(autosaves)</span></button></div>`;
    } else if (this.view === 'save' || this.view === 'load') {
      const saves = await listSaves();
      const slots: SlotId[] = this.view === 'save' ? SAVE_SLOTS : saves.map((s) => s.slot);
      const rows = slots.map((slot) => {
        const m = saves.find((s) => s.slot === slot);
        return `<div class="item"><span class="iname"><b>${esc(SLOT_NAMES[slot])}</b> <span class="dim">${m ? esc(m.when) : 'empty'}</span></span>
          <span class="ib"><button class="primary" data-action="${this.view}" data-slot="${slot}">${this.view === 'save' ? (m ? 'Overwrite' : 'Save') : 'Load'}</button></span></div>`;
      }).join('');
      body = `<h2>${this.view === 'save' ? 'Save game' : 'Load game'}</h2>${rows || '<div class="dim">No saves.</div>'}<div class="buttons">${back}</div>`;
    } else {
      body = `<h2>Settings</h2>${this.hooks.settings.render()}<div class="buttons">${back}</div>`;
    }
    this.root.innerHTML = `<div class="menu-card${this.view === 'settings' ? ' wide' : ''}">${body}</div>`;
    if (this.view === 'settings') this.hooks.settings.attach(this.root, () => void this.draw());
  }
}
