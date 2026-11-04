import { ACTION_LABELS, DEFAULT_BINDINGS, keyName, savePrefs, type ActionId, type Prefs } from '../prefs';
import { esc } from './dom';
import { a11ySettingsHtml } from '../a11y/a11y_prefs';
import { t, getLocale, LANGUAGES } from '../../i18n';

/**
 * Settings form (used by the main menu and the pause menu): audio levels,
 * hints and key rebinding. Changes apply immediately and are saved.
 */
export class SettingsForm {
  private waiting: ActionId | null = null;

  constructor(private prefs: Prefs, private onChange: (p: Prefs) => void) {}

  render(): string {
    const slider = (id: keyof Prefs, label: string): string =>
      `<label class="set-row">${label}<input type="range" min="0" max="100" data-pref="${id}" value="${Math.round((this.prefs[id] as number) * 100)}"></label>`;
    const binds = (Object.keys(ACTION_LABELS) as ActionId[]).map((a) => {
      const k = this.waiting === a ? `<i>${t('set.pressKey')}</i>` : `<kbd>${esc(keyName(this.prefs.bindings[a]))}</kbd>`;
      return `<div class="bind"><span>${esc(t(`action.${a}`))}</span><button data-action="rebind" data-bind="${a}">${k}</button></div>`;
    }).join('');
    const langs = LANGUAGES.map((l) => `<option value="${l.id}" ${getLocale() === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
    return `<div class="settings">
      <h3>${t('set.language')}</h3><label class="set-row"><span>${t('set.languageLabel')}</span><select data-pref="language" data-rerender="1">${langs}</select></label>
      <h3>${t('set.audio')}</h3>${slider('master', t('set.master'))}${slider('music', t('set.music'))}${slider('sfx', t('set.sfx'))}${slider('ambience', t('set.ambience'))}
      <label class="set-row"><span>${t('set.mute')}</span><input type="checkbox" data-pref="muted" ${this.prefs.muted ? 'checked' : ''}></label>
      <label class="set-row"><span>${t('set.spatial')}</span>
        <select data-pref="spatialOrientation">
          <option value="screen" ${this.prefs.spatialOrientation !== 'character' ? 'selected' : ''}>${t('set.spatialScreen')}</option>
          <option value="character" ${this.prefs.spatialOrientation === 'character' ? 'selected' : ''}>${t('set.spatialCharacter')}</option>
        </select>
      </label>
      <h3>${t('set.help')}</h3><label class="set-row"><span>${t('set.hints')}</span><input type="checkbox" data-pref="hints" ${this.prefs.hints ? 'checked' : ''}></label>
      <button data-action="reset-hints">${t('set.resetHints')}</button>${a11ySettingsHtml(this.prefs)}
      <h3>${t('set.controls')}</h3><div class="dim small">${t('set.mouseHelp')}</div>
      <div class="binds">${binds}</div><button data-action="reset-binds">${t('set.resetBinds')}</button>
    </div>`;
  }

  /** Wire inputs inside `root` (call after inserting `render()`). */
  attach(root: HTMLElement, rerender: () => void): void {
    const container = root.querySelector<HTMLElement>('.settings') ?? root;
    container.querySelectorAll<HTMLInputElement>('[data-pref]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.pref as keyof Prefs;
        if (input.type === 'checkbox') (this.prefs as unknown as Record<string, unknown>)[key] = input.checked;
        else (this.prefs as unknown as Record<string, unknown>)[key] = Number(input.value) / 100;
        this.commit();
      });
    });
    container.querySelectorAll<HTMLSelectElement>('select[data-pref]').forEach((select) => {
      select.addEventListener('change', () => {
        const key = select.dataset.pref as keyof Prefs;
        (this.prefs as unknown as Record<string, unknown>)[key] = select.value;
        this.commit();
        if (select.dataset.rerender) rerender();
      });
    });
    container.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((b) => {
      b.addEventListener('click', (e) => {
        const a = b.dataset.action;
        if (a !== 'rebind' && a !== 'reset-binds' && a !== 'reset-hints') return;
        e.preventDefault();
        if (a === 'rebind') this.waiting = b.dataset.bind as ActionId;
        if (a === 'reset-binds') this.prefs.bindings = { ...DEFAULT_BINDINGS };
        if (a === 'reset-hints') this.prefs.seenHints = [];
        this.commit();
        rerender();
      });
    });
  }

  /** Feed key presses while waiting for a rebind; returns true when consumed. */
  captureKey(code: string): boolean {
    if (!this.waiting) return false;
    if (code !== 'Escape') {
      // Swap with whatever action held this key.
      const prev = (Object.keys(this.prefs.bindings) as ActionId[]).find((a) => this.prefs.bindings[a] === code);
      if (prev) this.prefs.bindings[prev] = this.prefs.bindings[this.waiting];
      this.prefs.bindings[this.waiting] = code;
    }
    this.waiting = null;
    this.commit();
    return true;
  }

  get capturing(): boolean {
    return this.waiting !== null;
  }

  private commit(): void {
    savePrefs(this.prefs);
    this.onChange(this.prefs);
  }
}
