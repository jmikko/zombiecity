import './a11y.css';
import type { Simulation } from '../../sim/sim_loop';
import type { IsoRenderer } from '../iso_renderer';
import { actionFor, savePrefs, type Prefs } from '../prefs';
import { SoundCueLayer } from './sound_cue_layer';
import { MinimapUi } from './minimap_ui';
import { resolveA11y, a11yKey } from './a11y_prefs';

/**
 * Accessibility front: visual sound cues, captions, minimap, UI scale, larger
 * text, colour-blind palettes and reduced shake / flashes. View-only; runs on
 * its own ticker callback and picks up the current sim and prefs lazily.
 */
export class A11yLayer {
  private readonly cues: SoundCueLayer;
  private readonly minimap: MinimapUi;
  private applied = '';

  constructor(private ui: HTMLElement, private renderer: IsoRenderer, private sim: () => Simulation | null, private prefs: () => Prefs) {
    this.cues = new SoundCueLayer(ui);
    this.cues.viewAngle = () => renderer.viewAngle;
    this.minimap = new MinimapUi(ui);
    renderer.app.ticker.add((t) => this.update(Math.min(0.25, t.deltaMS / 1000)));
  }

  /** Hotkeys this layer owns (currently only the minimap toggle). */
  hotkey(code: string): boolean {
    const p = this.prefs();
    if (actionFor(p, code) !== 'minimap') return false;
    p.minimap = !resolveA11y(p).minimap;
    savePrefs(p);
    return true;
  }

  private update(dt: number): void {
    this.apply();
    const sim = this.sim();
    this.cues.update(sim, dt);
    this.minimap.update(sim, dt);
  }

  private apply(): void {
    const s = resolveA11y(this.prefs());
    const key = a11yKey(s);
    if (key === this.applied) return;
    this.applied = key;
    this.cues.cuesOn = s.soundCues;
    this.cues.captionsOn = s.captions;
    this.minimap.enabled = s.minimap;
    this.ui.style.setProperty('--ui-scale', String(s.uiScale));
    this.ui.classList.toggle('a11y-large-text', s.largeText);
    const root = document.documentElement;
    if (s.palette === 'none') delete root.dataset.cb;
    else root.dataset.cb = s.palette;
    this.renderer.fx.shake.scale = s.shakeScale;
    this.renderer.fx.flashScale = s.flashScale;
    this.renderer.weather.flashScale = s.flashScale;
  }
}
