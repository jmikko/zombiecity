import type { ColorBlindMode, Prefs } from '../prefs';

/**
 * PURE: resolve the optional accessibility prefs (absent in older stored prefs)
 * into concrete view settings, plus the settings-form markup for them.
 */

export interface A11ySettings {
  soundCues: boolean;
  captions: boolean;
  /** 0.8..1.5, applied as the --ui-scale zoom on #ui. */
  uiScale: number;
  largeText: boolean;
  palette: ColorBlindMode;
  /** Multiplier on camera-shake trauma. */
  shakeScale: number;
  /** Multiplier on lightning / muzzle-flash brightness. */
  flashScale: number;
  minimap: boolean;
}

export const UI_SCALE_MIN = 0.8;
export const UI_SCALE_MAX = 1.5;
const PALETTES: readonly ColorBlindMode[] = ['none', 'deuteranopia', 'protanopia', 'tritanopia'];

export function resolveA11y(p: Partial<Prefs>): A11ySettings {
  const raw = Number(p.uiScale);
  const scale = Number.isFinite(raw) && raw > 0 ? raw : 1;
  return {
    soundCues: p.soundCues === true,
    captions: p.captions === true,
    uiScale: Math.round(Math.max(UI_SCALE_MIN, Math.min(UI_SCALE_MAX, scale)) * 100) / 100,
    largeText: p.largeText === true,
    palette: PALETTES.includes(p.colorBlind as ColorBlindMode) ? p.colorBlind as ColorBlindMode : 'none',
    shakeScale: p.reduceShake ? 0.2 : 1,
    flashScale: p.reduceFlashes ? 0.25 : 1,
    minimap: p.minimap !== false,
  };
}

/** Stable key: re-apply only when something changed. */
export function a11yKey(s: A11ySettings): string {
  return `${+s.soundCues}${+s.captions}${s.uiScale}${+s.largeText}${s.palette}${s.shakeScale}${s.flashScale}${+s.minimap}`;
}

const PALETTE_LABEL: Record<ColorBlindMode, string> = {
  none: 'Default', deuteranopia: 'Deuteranopia (red-green)', protanopia: 'Protanopia (red-weak)', tritanopia: 'Tritanopia (blue-yellow)',
};

/** Accessibility section of the settings form (wired by SettingsForm.attach via data-pref). */
export function a11ySettingsHtml(p: Partial<Prefs>): string {
  const s = resolveA11y(p);
  const check = (id: keyof Prefs, label: string, on: boolean): string =>
    `<label class="set-row"><span>${label}</span><input type="checkbox" data-pref="${id}" ${on ? 'checked' : ''}></label>`;
  const opts = PALETTES.map((m) => `<option value="${m}" ${s.palette === m ? 'selected' : ''}>${PALETTE_LABEL[m]}</option>`).join('');
  return `<h3>Accessibility</h3>
    ${check('soundCues', 'Visual sound cues', s.soundCues)}
    ${check('captions', 'Sound captions', s.captions)}
    ${check('minimap', 'Minimap', s.minimap)}
    <label class="set-row">UI scale (${Math.round(s.uiScale * 100)} %)<input type="range" min="${UI_SCALE_MIN * 100}" max="${UI_SCALE_MAX * 100}" step="5" data-pref="uiScale" value="${Math.round(s.uiScale * 100)}"></label>
    ${check('largeText', 'Larger text', s.largeText)}
    ${check('reduceShake', 'Reduce screen shake', s.shakeScale < 1)}
    ${check('reduceFlashes', 'Reduce flashes', s.flashScale < 1)}
    <label class="set-row"><span>Colour palette</span><select data-pref="colorBlind">${opts}</select></label>`;
}
