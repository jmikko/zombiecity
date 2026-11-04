import { listSaves, type SlotId } from '../storage';
import { t } from '../../i18n';
import type { SettingsForm } from './settings_ui';
import { el, esc, onAction } from './dom';
import { exportSlot, importSaveFile } from '../save_files';

/** Esc / P: pause menu with save slots, loading, settings and quitting to the title screen. */

export interface PauseHooks {
  save(slot: SlotId): Promise<boolean>;
  load(slot: SlotId): Promise<boolean>;
  quit(): void;
  settings: SettingsForm;
  /** Download the input replay of this session; returns an error message or null. */
  replay(): string | null;
}

const SAVE_SLOTS: SlotId[] = ['slot1', 'slot2', 'slot3'];

export class PauseUi {
  readonly root: HTMLElement;
  private view: 'main' | 'save' | 'load' | 'settings' = 'main';
  private note = '';
  private noteBad = false;

  constructor(parent: HTMLElement, private hooks: PauseHooks) {
    this.root = el('div', 'menu pause', parent);
    onAction(this.root, (a, d) => {
      if (a === 'resume') this.toggle(false);
      if (a === 'view') { this.view = d.view as PauseUi['view']; this.note = ''; void this.draw(); }
      if (a === 'save') void this.hooks.save(d.slot as SlotId).then((ok) => this.say(ok ? t('pause.savedTo', { slot: t(`slot.${d.slot}`) }) : t('pause.saveFailed'), !ok, 'main'));
      if (a === 'load') void this.hooks.load(d.slot as SlotId).then((ok) => { if (ok) this.toggle(false); });
      if (a === 'quit') { this.toggle(false); this.hooks.quit(); }
      if (a === 'replay') this.say(this.hooks.replay() ?? t('common.replayDownloaded'), false, 'main');
      if (a === 'export') void exportSlot(d.slot as SlotId).then((err) => { if (err) this.say(err, true, 'load'); });
      if (a === 'import') void this.importFile();
    });
  }

  private say(text: string, bad: boolean, view: PauseUi['view']): void {
    this.note = text;
    this.noteBad = bad;
    this.view = view;
    void this.draw();
  }

  private async importFile(): Promise<void> {
    const err = await importSaveFile('import');
    if (err === 'cancelled') return;
    if (err) { this.say(err, true, 'load'); return; }
    if (await this.hooks.load('import')) this.toggle(false);
    else this.say(t('saves.importNotStarted'), true, 'load');
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  toggle(force?: boolean): void {
    const on = force ?? !this.open;
    this.root.classList.toggle('open', on);
    if (on) { this.view = 'main'; this.note = ''; this.noteBad = false; void this.draw(); }
  }

  private async draw(): Promise<void> {
    const back = `<button data-action="view" data-view="main">${t('common.back')}</button>`;
    let body = '';
    const note = this.note ? `<div class="${this.noteBad ? 'warn' : 'good'}">${esc(this.note)}</div>` : '';
    if (this.view === 'main') {
      body = `<h2>${t('pause.title')}</h2>${note}<div class="menu-buttons">
        <button class="primary" data-action="resume">${t('pause.resume')}</button>
        <button data-action="view" data-view="save">${t('pause.saveGame')}</button>
        <button data-action="view" data-view="load">${t('menu.loadGame')}</button>
        <button data-action="view" data-view="settings">${t('menu.settings')}</button>
        <button data-action="replay">${t('common.downloadReplay')} <span class="dim small">${t('pause.replayNote')}</span></button>
        <button data-action="quit">${t('pause.quit')} <span class="dim small">${t('pause.quitNote')}</span></button></div>`;
    } else if (this.view === 'save' || this.view === 'load') {
      const saves = await listSaves();
      const slots: SlotId[] = this.view === 'save' ? SAVE_SLOTS : saves.map((s) => s.slot);
      const rows = slots.map((slot) => {
        const m = saves.find((s) => s.slot === slot);
        return `<div class="item"><span class="iname"><b>${esc(t(`slot.${slot}`))}</b> <span class="dim">${m ? esc(m.when) : t('saves.empty')}</span></span>
          <span class="ib"><button class="primary" data-action="${this.view}" data-slot="${slot}">${this.view === 'save' ? (m ? t('saves.overwrite') : t('saves.save')) : t('saves.load')}</button>${m ? `<button data-action="export" data-slot="${slot}" title="${t('saves.exportTip')}">${t('saves.export')}</button>` : ''}</span></div>`;
      }).join('');
      const imp = this.view === 'load' ? `<button data-action="import" title="${t('saves.importTip')}">${t('saves.import')}</button>` : '';
      body = `<h2>${this.view === 'save' ? t('pause.saveGame') : t('menu.loadGame')}</h2>${this.view === 'load' ? note : ''}${rows || `<div class="dim">${t('saves.none')}</div>`}<div class="buttons">${imp}${back}</div>`;
    } else {
      body = `<h2>${t('menu.settings')}</h2>${this.hooks.settings.render()}<div class="buttons">${back}</div>`;
    }
    this.root.innerHTML = `<div class="menu-card${this.view === 'settings' ? ' wide' : ''}">${body}</div>`;
    if (this.view === 'settings') this.hooks.settings.attach(this.root, () => void this.draw());
  }
}
