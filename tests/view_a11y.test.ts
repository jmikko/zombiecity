import { describe, it, expect, beforeEach } from 'vitest';
import {
  CUE_CATEGORY, SOUND_CAPTION, CUE_ICON, compassName, relativeTo, screenBearing, cueFor, captionText, shouldCaption,
  CueTracker, CaptionLog, cueAlpha, CUE_LIFETIME, CAPTION_LIFETIME, CAPTION_MIN_GAP, MAX_CAPTIONS, groanChance, angleGap,
} from '../src/view/a11y/sound_cues';
import {
  minimapTileColor, minimapPixels, toMinimap, clampToEdge, pingStyle, MINIMAP_SIZE, PING_LIFETIME_TICKS,
} from '../src/view/a11y/minimap_math';
import { resolveA11y, a11yKey, a11ySettingsHtml } from '../src/view/a11y/a11y_prefs';
import { SOUND_RADII, type SoundType } from '../src/sim/events';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { TileFlags } from '../src/core/types';
import { FLOOR_STYLES, FloorMat } from '../src/data/materials';
import { DEFAULT_BINDINGS, defaultPrefs, loadPrefs } from '../src/view/prefs';

const here = { x: 50, y: 50, z: 0 };
const north = { x: 0, y: -1 };

describe('sound cue logic', () => {
  it('maps every sound type to a category (or none) and a caption', () => {
    for (const t of Object.keys(SOUND_RADII) as SoundType[]) {
      expect(t in CUE_CATEGORY).toBe(true);
      expect(SOUND_CAPTION[t].length).toBeGreaterThan(0);
      const c = CUE_CATEGORY[t];
      if (c) expect(CUE_ICON[c].length).toBeGreaterThan(0);
    }
    expect(CUE_CATEGORY.WINDOW_SMASH).toBe('glass');
    expect(CUE_CATEGORY.GUNSHOT_9MM).toBe('gunshot');
    expect(CUE_CATEGORY.META_EVENT).toBeNull();
  });

  it('names compass directions with y = south', () => {
    expect(compassName(0, -5)).toBe('north');
    expect(compassName(5, -5)).toBe('north-east');
    expect(compassName(-3, 0)).toBe('west');
    expect(compassName(2, 2)).toBe('south-east');
  });

  it('places sounds relative to the facing', () => {
    expect(relativeTo(north, 0, -4)).toBe('ahead');
    expect(relativeTo(north, 0, 4)).toBe('behind');
    expect(relativeTo(north, 4, 0)).toBe('right');
    expect(relativeTo(north, -4, 0)).toBe('left');
  });

  it('screen bearing follows the view rotation', () => {
    // World north (−y) is up-right on screen at the default angle.
    const a0 = screenBearing(0, -1, 0);
    expect(Math.cos(a0)).toBeGreaterThan(0);
    expect(Math.sin(a0)).toBeLessThan(0);
    // Rotating the view 180° flips the bearing.
    expect(angleGap(screenBearing(0, -1, 2), a0)).toBeCloseTo(Math.PI, 5);
    // W key direction (−1, −1) is straight up.
    expect(screenBearing(-1, -1, 0)).toBeCloseTo(-Math.PI / 2, 5);
  });

  it('only cues sounds the audio router would play, with louder = stronger', () => {
    const spec = (dx: number, dy: number, r = 25) => ({ category: 'glass' as const, label: 'Glass shatters', origin: { x: here.x + dx, y: here.y + dy, z: 0 }, radius: r });
    const near = cueFor(here, north, spec(3, -3), { viewAngle: 0 });
    const far = cueFor(here, north, spec(20, -20), { viewAngle: 0 });
    expect(near).not.toBeNull();
    expect(far).not.toBeNull();
    expect(near!.strength).toBeGreaterThan(far!.strength);
    expect(cueFor(here, north, spec(80, 0), { viewAngle: 0 })).toBeNull();
    expect(far!.compass).toBe('north-east');
    expect(captionText(far!)).toBe('[Glass shatters — north-east]');
  });

  it('close sounds caption with the relative side, other floors are named', () => {
    const c = cueFor(here, north, { category: 'zombie', label: 'Zombie groan', origin: { x: 50, y: 53, z: 0 }, radius: 18 }, { viewAngle: 0 })!;
    expect(captionText(c)).toBe('[Zombie groan — close, behind]');
    const up = cueFor(here, north, { category: 'impact', label: 'Banging', origin: { x: 58, y: 50, z: 1 }, radius: 18 }, { viewAngle: 0 })!;
    expect(captionText(up)).toBe('[Banging — near, east, above]');
  });

  it('quiet categories caption only when close or loud', () => {
    const steps = cueFor(here, north, { category: 'footsteps', label: 'Footsteps', origin: { x: 61, y: 50, z: 0 }, radius: 12 }, { viewAngle: 0 })!;
    expect(steps).not.toBeNull();
    expect(shouldCaption(steps)).toBe(false);
    expect(shouldCaption({ ...steps, closeness: 'close' })).toBe(true);
    expect(shouldCaption({ ...steps, category: 'gunshot' })).toBe(true);
  });
});

describe('cue tracker and captions', () => {
  const base = cueFor(here, north, { category: 'gunshot', label: 'Gunshot', origin: { x: 60, y: 40, z: 0 }, radius: 80 }, { viewAngle: 0 })!;

  it('merges repeats from the same direction and fades over ~1.5 s', () => {
    const t = new CueTracker();
    t.push(base, 0);
    t.push({ ...base, angle: base.angle + 0.1 }, 0.2);
    expect(t.active(0.2)).toHaveLength(1);
    t.push({ ...base, angle: base.angle + Math.PI }, 0.3);
    expect(t.active(0.3)).toHaveLength(2);
    expect(cueAlpha({ born: 0 }, 0.1)).toBe(1);
    expect(cueAlpha({ born: 0 }, 1.0)).toBeGreaterThan(0);
    expect(t.active(0.3 + CUE_LIFETIME + 0.01)).toHaveLength(0);
  });

  it('caps the live cue count', () => {
    const t = new CueTracker();
    for (let i = 0; i < 40; i++) t.push({ ...base, category: i % 2 ? 'glass' : 'alarm', angle: i * 0.5 }, 0);
    expect(t.active(0).length).toBeLessThanOrEqual(16);
  });

  it('de-duplicates and rate-limits captions', () => {
    const log = new CaptionLog();
    expect(log.offer('[Gunshot — north]', 'gunshot', 0)).toBe(true);
    expect(log.offer('[Gunshot — north]', 'gunshot', 0.1)).toBe(true);
    expect(log.visible(0.1)).toHaveLength(1);
    expect(log.visible(0.1)[0]!.count).toBe(2);
    // Too soon: queued, shown once the gap has passed.
    expect(log.offer('[Glass shatters — east]', 'glass', 0.1)).toBe(true);
    expect(log.visible(0.1).map((l) => l.text)).toEqual(['[Gunshot — north]']);
    expect(log.visible(CAPTION_MIN_GAP + 0.01).map((l) => l.text)).toContain('[Glass shatters — east]');
    // A burst beyond the short queue is dropped.
    const burst = [0, 1, 2, 3, 4, 5].map((i) => log.offer(`[Burst ${i}]`, 'alarm', 0.5));
    expect(burst.filter((ok) => !ok).length).toBeGreaterThan(0);
    for (let i = 0; i < 6; i++) { log.offer(`[Line ${i}]`, 'alarm', 1 + i); log.visible(1 + i); }
    expect(log.visible(6).length).toBeLessThanOrEqual(MAX_CAPTIONS);
    for (let t = 7; t < 12; t++) log.visible(t); // drain the queue
    expect(log.visible(12 + CAPTION_LIFETIME)).toHaveLength(0);
  });

  it('groan chance mirrors the audio rate', () => {
    expect(groanChance(true, 1)).toBeCloseTo(0.36);
    expect(groanChance(false, 0.5)).toBeCloseTo(0.072);
  });
});

describe('minimap maths', () => {
  it('colours tiles like the world map, darkening walls', () => {
    const grass = FLOOR_STYLES[FloorMat.GRASS]!.color;
    expect(minimapTileColor(FloorMat.GRASS, 0, 0)).toBe(grass);
    expect(minimapTileColor(FloorMat.GRASS, TileFlags.INTERIOR_TILE, 0)).toBe(0x8a7a66);
    expect(minimapTileColor(FloorMat.GRASS, TileFlags.WALL_NORTH, 0)).toBeLessThan(grass);
    expect(minimapTileColor(FloorMat.GRASS, TileFlags.WALL_NORTH | TileFlags.DOOR_NORTH, 0)).toBe(grass);
  });

  it('shows only explored tiles when required', () => {
    const w = new WorldGrid(1, 1);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) w.set('floorId', x, y, 0, FloorMat.GRASS);
    w.set('seen', 10, 10, 0, 1);
    const r = 2;
    const out = new Uint8ClampedArray((r * 2 + 1) ** 2 * 4);
    minimapPixels(w, 10.5, 10.5, r, true, out);
    const centre = ((r * (r * 2 + 1)) + r) * 4;
    const grass = FLOOR_STYLES[FloorMat.GRASS]!.color;
    expect(out[centre]).toBe((grass >> 16) & 255);
    expect(out[0]).toBe(0x10); // unexplored corner stays dark
    minimapPixels(w, 10.5, 10.5, r, false, out);
    expect(out[0]).toBe((grass >> 16) & 255);
    minimapPixels(w, 0, 0, r, false, out); // out of bounds reads stay dark
    expect(out[0]).toBe(0x10);
  });

  it('projects north-up around the player and pins off-map markers to the edge', () => {
    const c = toMinimap(100, 100, 100, 100);
    expect(c.x).toBeCloseTo(MINIMAP_SIZE / 2);
    const n = toMinimap(100, 90, 100, 100);
    expect(n.y).toBeLessThan(c.y);
    const far = toMinimap(1000, 100, 100, 100);
    expect(far.inside).toBe(false);
    const pinned = clampToEdge(far);
    expect(pinned.x).toBeCloseTo(MINIMAP_SIZE - 8);
    expect(pinned.y).toBeCloseTo(MINIMAP_SIZE / 2);
  });

  it('noise pings fade out', () => {
    expect(pingStyle(0)!.alpha).toBe(1);
    expect(pingStyle(PING_LIFETIME_TICKS / 2)!.alpha).toBeCloseTo(0.5);
    expect(pingStyle(PING_LIFETIME_TICKS)).toBeNull();
  });
});

describe('accessibility prefs', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } },
      writable: true, configurable: true,
    });
  });

  it('resolves missing (older) prefs to safe defaults and clamps the UI scale', () => {
    const s = resolveA11y({});
    expect(s).toMatchObject({ soundCues: false, captions: false, uiScale: 1, palette: 'none', shakeScale: 1, flashScale: 1, minimap: true });
    expect(resolveA11y({ uiScale: 3 }).uiScale).toBe(1.5);
    expect(resolveA11y({ uiScale: 0.2 }).uiScale).toBe(0.8);
    expect(resolveA11y({ colorBlind: 'bogus' as never }).palette).toBe('none');
    expect(resolveA11y({ reduceShake: true, reduceFlashes: true }).shakeScale).toBeLessThan(1);
    expect(a11yKey(resolveA11y({}))).not.toBe(a11yKey(resolveA11y({ captions: true })));
  });

  it('renders settings rows wired to pref keys', () => {
    const html = a11ySettingsHtml(defaultPrefs());
    for (const k of ['soundCues', 'captions', 'minimap', 'uiScale', 'largeText', 'reduceShake', 'reduceFlashes', 'colorBlind']) {
      expect(html).toContain(`data-pref="${k}"`);
    }
  });

  it('old stored prefs gain the minimap binding unless its key is already taken', () => {
    store.set('zombiecity.prefs.v4', JSON.stringify({ bindings: { up: 'KeyW' } }));
    expect(loadPrefs().bindings.minimap).toBe(DEFAULT_BINDINGS.minimap);
    store.set('zombiecity.prefs.v4', JSON.stringify({ bindings: { journal: 'KeyO' } }));
    const p = loadPrefs();
    expect(p.bindings.journal).toBe('KeyO');
    expect(p.bindings.minimap).toBe('');
    expect(p.soundCues).toBe(false);
  });
});
