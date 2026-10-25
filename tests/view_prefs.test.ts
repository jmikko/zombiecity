import { describe, it, expect, beforeEach } from 'vitest';
import { DEFAULT_BINDINGS, loadPrefs, savePrefs, keyName, defaultPrefs } from '../src/view/prefs';

describe('Player Preferences & Keybindings', () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    // Provide an in-memory localStorage shim for the test
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => store.clear(),
      get length() { return store.size; },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
    };
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      writable: true,
      configurable: true,
    });
  });

  it('defaults to ShiftLeft for sprint and KeyC for sneak', () => {
    expect(DEFAULT_BINDINGS.sprint).toBe('ShiftLeft');
    expect(DEFAULT_BINDINGS.sneak).toBe('KeyC');
    expect(DEFAULT_BINDINGS.character).toBe('KeyK');
    expect(keyName(DEFAULT_BINDINGS.sprint)).toBe('Shift');
    expect(keyName(DEFAULT_BINDINGS.sneak)).toBe('C');
  });

  it('migrates legacy stored bindings where sneak was Shift or Q', () => {
    store.set('zombiecity.prefs.v1', JSON.stringify({
      bindings: {
        sneak: 'ShiftLeft',
        sprint: 'ShiftLeft',
        character: 'KeyC',
      },
    }));

    const prefs = loadPrefs();
    expect(prefs.bindings.sneak).toBe('KeyC');
    expect(prefs.bindings.sprint).toBe('ShiftLeft');
    expect(prefs.bindings.character).toBe('KeyK');
  });

  it('migrates legacy stored bindings where sneak was KeyQ and interact was KeyE', () => {
    store.set('zombiecity.prefs.v2', JSON.stringify({
      bindings: {
        sneak: 'KeyQ',
        interact: 'KeyE',
        flashlight: 'KeyF',
      },
    }));

    const prefs = loadPrefs();
    expect(prefs.bindings.sneak).toBe('KeyC');
    expect(prefs.bindings.interact).toBe('KeyF');
    expect(prefs.bindings.flashlight).toBe('KeyV');
    expect(prefs.bindings.rotateLeft).toBe('KeyQ');
    expect(prefs.bindings.rotateRight).toBe('KeyE');
  });

  it('prevents sneak and sprint from colliding on Shift', () => {
    store.set('zombiecity.prefs.v3', JSON.stringify({
      bindings: {
        sprint: 'ShiftLeft',
        sneak: 'ShiftRight',
      },
    }));

    const prefs = loadPrefs();
    expect(prefs.bindings.sneak).toBe('KeyC');
    expect(prefs.bindings.sprint).toBe('ShiftLeft');
  });

  it('saves to v4 and cleans up legacy storage keys', () => {
    store.set('zombiecity.prefs.v1', '{"muted":true}');
    store.set('zombiecity.prefs.v2', '{"muted":true}');
    store.set('zombiecity.prefs.v3', '{"muted":true}');

    const p = defaultPrefs();
    p.bindings.sneak = 'KeyC';
    savePrefs(p);

    expect(store.has('zombiecity.prefs.v4')).toBe(true);
    expect(store.has('zombiecity.prefs.v3')).toBe(false);
    expect(store.has('zombiecity.prefs.v2')).toBe(false);
    expect(store.has('zombiecity.prefs.v1')).toBe(false);
  });

  it('loads and saves audio levels including music', () => {
    const prefs = defaultPrefs();
    expect(prefs.music).toBe(0.15);
    prefs.music = 0.85;
    savePrefs(prefs);
    const loaded = loadPrefs();
    expect(loaded.music).toBe(0.85);
  });

  it('InputController toggles sneak with KeyC and cancels sneak toggle when sprinting', async () => {
    const listeners = new Map<string, (e: any) => void>();
    Object.defineProperty(globalThis, 'window', {
      value: {
        addEventListener: (event: string, handler: (e: any) => void) => {
          listeners.set(event, handler);
        },
      },
      writable: true,
      configurable: true,
    });

    const mockCanvas = {
      addEventListener: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
    } as unknown as HTMLCanvasElement;

    const { InputController } = await import('../src/view/input');
    const input = new InputController(mockCanvas);

    // Initial state: not sneaking, not sprinting
    let it = input.buildIntent(null);
    expect(it.sneak).toBe(false);
    expect(it.sprint).toBe(false);

    // Press KeyC to toggle sneak ON
    listeners.get('keydown')?.({ code: 'KeyC', repeat: false, preventDefault: () => {} });
    it = input.buildIntent(null);
    expect(it.sneak).toBe(true);

    // Hold ShiftLeft to sprint: cancels sneak toggle and activates sprint
    listeners.get('keydown')?.({ code: 'ShiftLeft', repeat: false, preventDefault: () => {} });
    it = input.buildIntent(null);
    expect(it.sprint).toBe(true);
    expect(it.sneak).toBe(false);

    // Release ShiftLeft: sneak toggle was canceled, so player walks normally (not stuck in sneak)
    listeners.get('keyup')?.({ code: 'ShiftLeft' });
    it = input.buildIntent(null);
    expect(it.sprint).toBe(false);
    expect(it.sneak).toBe(false);

    // Press KeyC again: re-enters sneak
    listeners.get('keydown')?.({ code: 'KeyC', repeat: false, preventDefault: () => {} });
    it = input.buildIntent(null);
    expect(it.sneak).toBe(true);

    // Press KeyC once more: exits sneak
    listeners.get('keydown')?.({ code: 'KeyC', repeat: false, preventDefault: () => {} });
    it = input.buildIntent(null);
    expect(it.sneak).toBe(false);
  });
});
