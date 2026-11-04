/**
 * Player preferences kept in localStorage (view only): audio levels, hints and
 * key bindings. Every access is guarded — storage may be unavailable.
 */

export type ActionId =
  | 'up' | 'down' | 'left' | 'right' | 'sprint' | 'sneak' | 'interact' | 'barricade' | 'reload' | 'flashlight'
  | 'grab' | 'lock' | 'shove' | 'health' | 'inventory' | 'character' | 'trade' | 'map' | 'journal' | 'guide'
  | 'mute' | 'pause' | 'help' | 'quicksave' | 'quickload' | 'debug' | 'rotateLeft' | 'rotateRight'
  | 'vehicle' | 'siren' | 'whistle' | 'context' | 'minimap' | 'photo';

export const ACTION_LABELS: Record<ActionId, string> = {
  up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', sprint: 'Sprint (hold)', sneak: 'Sneak (toggle)',
  interact: 'Interact / sleep / vault', barricade: 'Barricade', reload: 'Reload', flashlight: 'Flashlight', grab: 'Lift / place furniture',
  lock: 'Lock / unlock door', shove: 'Shove / stomp / jump fence', health: 'Health', inventory: 'Inventory', character: 'Skills', trade: 'Talk / trade',
  map: 'Map', journal: 'Journal', guide: 'Field Guide (Almanac)', mute: 'Mute', pause: 'Pause menu', help: 'Toggle help', quicksave: 'Quick save', quickload: 'Quick load', debug: 'Debug overlay',
  rotateLeft: 'Rotate view left (CCW)', rotateRight: 'Rotate view right (CW)',
  vehicle: 'Board / exit vehicle',
  siren: 'Vehicle siren / horn',
  whistle: 'Whistle / whisper lure',
  context: 'Action menu at cursor (or right-click)',
  minimap: 'Toggle minimap',
  photo: 'Photo mode',
};

export const DEFAULT_BINDINGS: Record<ActionId, string> = {
  up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', sneak: 'KeyC', interact: 'KeyF', barricade: 'KeyB',
  reload: 'KeyR', flashlight: 'KeyV', grab: 'KeyG', lock: 'KeyL', shove: 'Space', health: 'KeyH', inventory: 'KeyI', character: 'KeyK',
  trade: 'KeyT', map: 'KeyM', journal: 'KeyJ', guide: 'KeyU', mute: 'KeyN', pause: 'KeyP', help: 'Slash', quicksave: 'F5', quickload: 'F9', debug: 'F2',
  rotateLeft: 'KeyQ', rotateRight: 'KeyE',
  vehicle: 'KeyZ',
  siren: 'KeyX',
  whistle: 'KeyX',
  context: 'Tab',
  minimap: 'KeyO',
  photo: 'F8',
};

export interface Prefs {
  master: number;      // 0..1
  music: number;       // 0..1
  sfx: number;
  ambience: number;
  muted: boolean;
  hints: boolean;
  bindings: Record<ActionId, string>;
  seenHints: string[];
  spatialOrientation?: 'screen' | 'character';
  /** Inventory / container list order ('none' = as picked up). */
  invSort?: InvSortKey;
  /** Accessibility (optional: older stored prefs lack them; applied by view/a11y). */
  soundCues?: boolean; captions?: boolean; uiScale?: number; largeText?: boolean;
  reduceShake?: boolean; reduceFlashes?: boolean; colorBlind?: ColorBlindMode; minimap?: boolean;
  /** UI language ('en', 'fi'); absent = follow the browser language (view/i18n). */
  language?: string;
}

export type InvSortKey = 'none' | 'name' | 'category' | 'weight' | 'value' | 'freshness';
export const INV_SORT_KEYS: readonly InvSortKey[] = ['none', 'name', 'category', 'weight', 'value', 'freshness'];

export type ColorBlindMode = 'none' | 'deuteranopia' | 'protanopia' | 'tritanopia';

const KEY = 'zombiecity.prefs.v4';
const KEY_V3 = 'zombiecity.prefs.v3';
const KEY_V2 = 'zombiecity.prefs.v2';
const KEY_V1 = 'zombiecity.prefs.v1';
const LEGACY_MUTE = 'zombiecity.muted';

export function defaultPrefs(): Prefs {
  return { master: 0.7, music: 0.15, sfx: 1, ambience: 1, muted: false, hints: true, bindings: { ...DEFAULT_BINDINGS }, seenHints: [], spatialOrientation: 'screen',
    soundCues: false, captions: false, uiScale: 1, largeText: false, reduceShake: false, reduceFlashes: false, colorBlind: 'none', minimap: true };
}

export function loadPrefs(): Prefs {
  const p = defaultPrefs();
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(KEY_V3) ?? localStorage.getItem(KEY_V2) ?? localStorage.getItem(KEY_V1);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Prefs>;
      Object.assign(p, saved, { bindings: { ...DEFAULT_BINDINGS, ...(saved.bindings ?? {}) } });
      if (p.invSort !== undefined && !INV_SORT_KEYS.includes(p.invSort)) delete p.invSort;
      if (p.language !== undefined && !(typeof p.language === 'string' && /^[a-z]{2}$/.test(p.language))) delete p.language;
      // Migrate legacy bindings: Q and E are strictly reserved for rotation
      if (p.bindings.sprint === 'KeyQ' || p.bindings.sprint === 'KeyE') p.bindings.sprint = 'ShiftLeft';
      if (p.bindings.interact === 'KeyE') p.bindings.interact = 'KeyF';
      if (p.bindings.flashlight === 'KeyF') p.bindings.flashlight = 'KeyV';
      // Sneak is KeyC; ensure it never inherits Shift (sprint) or legacy Q
      if (p.bindings.sneak === 'KeyQ' || p.bindings.sneak === 'ShiftLeft' || p.bindings.sneak === 'ShiftRight' || p.bindings.sneak === p.bindings.sprint) {
        p.bindings.sneak = 'KeyC';
      }
      if (p.bindings.character === 'KeyC') p.bindings.character = 'KeyK';
      for (const [action, key] of Object.entries(p.bindings) as [ActionId, string][]) {
        if (action !== 'rotateLeft' && key === 'KeyQ') {
          p.bindings[action] = action === 'sprint' ? 'ShiftLeft' : DEFAULT_BINDINGS[action];
        }
        if (action !== 'rotateRight' && key === 'KeyE') {
          p.bindings[action] = action === 'interact' ? 'KeyF' : DEFAULT_BINDINGS[action];
        }
      }
      p.bindings.rotateLeft = DEFAULT_BINDINGS.rotateLeft;
      p.bindings.rotateRight = DEFAULT_BINDINGS.rotateRight;
      // Guard against duplicate / colliding sprint & sneak bindings
      if (p.bindings.sneak === 'ShiftLeft' || p.bindings.sneak === 'ShiftRight' || p.bindings.sneak === p.bindings.sprint) {
        p.bindings.sneak = 'KeyC';
      }
      if (p.bindings.character === p.bindings.sneak) {
        p.bindings.character = 'KeyK';
      }
      // A newly added action must not steal a key the player already bound elsewhere.
      if (!saved.bindings?.minimap && Object.entries(p.bindings).some(([a, k]) => a !== 'minimap' && k === p.bindings.minimap)) p.bindings.minimap = '';
      savePrefs(p);
    } else if (localStorage.getItem(LEGACY_MUTE) === '1') {
      p.muted = true;
    }
  } catch { /* storage blocked or corrupt: defaults */ }
  return p;
}

export function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
    localStorage.removeItem(KEY_V3);
    localStorage.removeItem(KEY_V2);
    localStorage.removeItem(KEY_V1);
  } catch { /* storage blocked */ }
}

/** "KeyW" -> "W", "ShiftLeft" -> "Shift", "Slash" -> "/". */
export function keyName(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const names: Record<string, string> = { ShiftLeft: 'Shift', ShiftRight: 'R-Shift', Space: 'Space', Slash: '/', Escape: 'Esc', Tab: 'Tab',
    ControlLeft: 'Ctrl', AltLeft: 'Alt', Backquote: '`', Comma: ',', Period: '.', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']' };
  return names[code] ?? code.replace('Arrow', '↑ ').replace('Numpad', 'Num ');
}

/** Action bound to a key code, if any. Rotate keys strictly take priority. */
export function actionFor(p: Prefs, code: string): ActionId | null {
  if (p.bindings.rotateLeft === code) return 'rotateLeft';
  if (p.bindings.rotateRight === code) return 'rotateRight';
  for (const [a, c] of Object.entries(p.bindings) as [ActionId, string][]) if (c === code) return a;
  return null;
}
