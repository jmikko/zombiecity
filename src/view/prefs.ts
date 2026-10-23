/**
 * Player preferences kept in localStorage (view only): audio levels, hints and
 * key bindings. Every access is guarded — storage may be unavailable.
 */

export type ActionId =
  | 'up' | 'down' | 'left' | 'right' | 'sprint' | 'sneak' | 'interact' | 'barricade' | 'reload' | 'flashlight'
  | 'grab' | 'lock' | 'shove' | 'health' | 'inventory' | 'character' | 'trade' | 'map' | 'journal'
  | 'mute' | 'pause' | 'help' | 'quicksave' | 'quickload' | 'debug';

export const ACTION_LABELS: Record<ActionId, string> = {
  up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', sprint: 'Sprint (hold)', sneak: 'Sneak (toggle)',
  interact: 'Interact / search / sleep', barricade: 'Barricade', reload: 'Reload', flashlight: 'Flashlight', grab: 'Lift / place furniture',
  lock: 'Lock / unlock door', shove: 'Shove / stomp', health: 'Health', inventory: 'Inventory', character: 'Skills', trade: 'Talk / trade',
  map: 'Map', journal: 'Journal', mute: 'Mute', pause: 'Pause menu', help: 'Toggle help', quicksave: 'Quick save', quickload: 'Quick load', debug: 'Debug overlay',
};

export const DEFAULT_BINDINGS: Record<ActionId, string> = {
  up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', sneak: 'KeyQ', interact: 'KeyE', barricade: 'KeyB',
  reload: 'KeyR', flashlight: 'KeyF', grab: 'KeyG', lock: 'KeyL', shove: 'Space', health: 'KeyH', inventory: 'KeyI', character: 'KeyC',
  trade: 'KeyT', map: 'KeyM', journal: 'KeyJ', mute: 'KeyN', pause: 'KeyP', help: 'Slash', quicksave: 'F5', quickload: 'F9', debug: 'F2',
};

export interface Prefs {
  master: number;      // 0..1
  sfx: number;
  ambience: number;
  muted: boolean;
  hints: boolean;
  bindings: Record<ActionId, string>;
  seenHints: string[];
}

const KEY = 'zombiecity.prefs.v1';
const LEGACY_MUTE = 'zombiecity.muted';

export function defaultPrefs(): Prefs {
  return { master: 0.7, sfx: 1, ambience: 1, muted: false, hints: true, bindings: { ...DEFAULT_BINDINGS }, seenHints: [] };
}

export function loadPrefs(): Prefs {
  const p = defaultPrefs();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Prefs>;
      Object.assign(p, saved, { bindings: { ...DEFAULT_BINDINGS, ...(saved.bindings ?? {}) } });
    } else if (localStorage.getItem(LEGACY_MUTE) === '1') {
      p.muted = true;
    }
  } catch { /* storage blocked or corrupt: defaults */ }
  return p;
}

export function savePrefs(p: Prefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage blocked */ }
}

/** "KeyW" -> "W", "ShiftLeft" -> "Shift", "Slash" -> "/". */
export function keyName(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const names: Record<string, string> = { ShiftLeft: 'Shift', ShiftRight: 'R-Shift', Space: 'Space', Slash: '/', Escape: 'Esc', Tab: 'Tab',
    ControlLeft: 'Ctrl', AltLeft: 'Alt', Backquote: '`', Comma: ',', Period: '.', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']' };
  return names[code] ?? code.replace('Arrow', '↑ ').replace('Numpad', 'Num ');
}

/** Action bound to a key code, if any. */
export function actionFor(p: Prefs, code: string): ActionId | null {
  for (const [a, c] of Object.entries(p.bindings) as [ActionId, string][]) if (c === code) return a;
  return null;
}
