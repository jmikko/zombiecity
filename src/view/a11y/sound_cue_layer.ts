import type { Simulation } from '../../sim/sim_loop';
import type { ViewAngle } from '../view_rotation';
import { viewLevel } from '../../sim/entities/actor';
import { SeenState } from '../../core/types';
import { el, esc } from '../ui/dom';
import { t, tOr } from '../../i18n';
import {
  CUE_CATEGORY, CUE_ICON, SOUND_CAPTION, CueTracker, CaptionLog, cueFor, cueAlpha, captionText, shouldCaption,
  closenessOf, groanChance, groanRadius, type CueSpec,
} from './sound_cues';

/**
 * DOM layer for visual sound cues (chevrons around the player pointing at heard
 * sounds) and the caption strip. Listens to the sim bus only — never writes to it.
 */
export class SoundCueLayer {
  private readonly ring: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly pool: HTMLElement[] = [];
  private readonly tracker = new CueTracker();
  private readonly captions = new CaptionLog();
  private sim: Simulation | null = null;
  private captionHtml = '';
  cuesOn = false;
  captionsOn = false;
  viewAngle: () => ViewAngle = () => 0;

  constructor(ui: HTMLElement, private now: () => number = () => performance.now() / 1000) {
    // The ring lives outside #ui so the UI-scale zoom never shifts it off the player.
    this.ring = el('div', 'a11y-cues', document.body);
    this.strip = el('div', 'a11y-captions', ui);
    this.strip.setAttribute('aria-live', 'polite');
  }

  bind(sim: Simulation): void {
    this.sim = sim;
    this.tracker.clear();
    this.captions.clear();
    sim.bus.on('SOUND_EMITTED', (s) => {
      const cat = CUE_CATEGORY[s.sourceType];
      if (!cat || s.sourceId === sim.state.player.actor.id) return;
      this.offer(sim, { category: cat, label: tOr(`cue.sound.${s.sourceType}`, SOUND_CAPTION[s.sourceType]), origin: s.origin, radius: s.radius });
    });
    sim.bus.on('META_EVENT', (e) => this.offer(sim, {
      category: 'siren', label: e.kind === 'SIREN' ? t('cue.siren') : t('cue.helicopter'), origin: e.origin, radius: 160,
    }, true));
    sim.bus.on('HORDE_MATERIALIZED', (e) => this.offer(sim, { category: 'horde', label: t('cue.horde'), origin: e.at, radius: 120 }));
  }

  private offer(sim: Simulation, spec: CueSpec, everywhere = false, quietCaption = false): void {
    if (this.sim !== sim || (!this.cuesOn && !this.captionsOn) || sim.state.player.sleeping) return;
    const a = sim.state.player.actor;
    const listener = { x: a.pos.x, y: a.pos.y, z: viewLevel(a) };
    // Meta-events are heard county-wide: pull the origin in (same bearing) so it always registers.
    const d = Math.hypot(spec.origin.x - a.pos.x, spec.origin.y - a.pos.y);
    const k = everywhere && d > 30 ? 30 / d : 1;
    const origin = { x: a.pos.x + (spec.origin.x - a.pos.x) * k, y: a.pos.y + (spec.origin.y - a.pos.y) * k, z: spec.origin.z };
    const cue = cueFor(listener, a.facing, { ...spec, origin }, { viewAngle: this.viewAngle(), world: everywhere ? undefined : sim.state.world });
    if (!cue) return;
    if (everywhere) { cue.distance = d; cue.closeness = closenessOf(d); }
    const t = this.now();
    if (this.cuesOn) this.tracker.push(cue, t);
    if (this.captionsOn && !quietCaption && shouldCaption(cue)) this.captions.offer(captionText(cue), cue.category, t);
  }

  /** Per frame: zombie groans (as the audio does) and the DOM refresh. */
  update(sim: Simulation | null, dt: number): void {
    if (sim && sim !== this.sim) this.bind(sim);
    const live = sim !== null && (this.cuesOn || this.captionsOn);
    if (live && sim && !sim.state.player.sleeping) this.groans(sim, dt);
    this.drawCues(live);
    this.drawCaptions(live);
  }

  private groans(sim: Simulation, dt: number): void {
    const p = sim.state.player.actor.pos;
    const w = sim.state.world;
    for (const z of sim.state.zombies) {
      if (z.actor.dead || z.ai.mode === 'DORMANT') continue;
      if (Math.hypot(z.actor.pos.x - p.x, z.actor.pos.y - p.y) > 18) continue;
      const agitated = z.ai.mode === 'PURSUE' || z.ai.mode === 'ATTACK' || z.ai.mode === 'BASH';
      if (Math.random() >= groanChance(agitated, dt)) continue;
      const zp = z.actor.pos;
      const seen = w.seen(Math.floor(zp.x), Math.floor(zp.y), z.actor.level) === SeenState.VISIBLE;
      this.offer(sim, { category: 'zombie', label: agitated ? t('cue.snarl') : t('cue.groan'), origin: zp, radius: groanRadius(z.type) }, false, seen);
    }
  }

  private drawCues(live: boolean): void {
    const t = this.now();
    const cues = live && this.cuesOn ? this.tracker.active(t) : [];
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = w / 2;
    const cy = h / 2;
    const outX = Math.max(80, w / 2 - 44);
    const outY = Math.max(80, h / 2 - 44);
    while (this.pool.length < cues.length) {
      const d = el('div', 'a11y-cue', this.ring);
      d.innerHTML = '<span class="a11y-chev"></span><span class="a11y-icon"></span>';
      this.pool.push(d);
    }
    this.pool.forEach((d, i) => {
      const c = cues[i];
      if (!c) { d.style.display = 'none'; return; }
      // Near sounds hug the player; far ones slide out to the screen edge.
      const f = Math.min(1, c.distance / 30);
      const rx = 96 + (outX - 96) * f;
      const ry = 72 + (outY - 72) * f;
      const x = cx + Math.cos(c.angle) * rx;
      const y = cy + Math.sin(c.angle) * ry;
      const scale = 0.7 + c.strength * 0.9;
      d.style.display = '';
      d.className = `a11y-cue cue-${c.category}`;
      d.style.opacity = cueAlpha(c, t).toFixed(2);
      d.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale.toFixed(2)})`;
      (d.firstChild as HTMLElement).style.transform = `rotate(${c.angle.toFixed(3)}rad)`;
      const icon = d.lastChild as HTMLElement;
      if (icon.textContent !== CUE_ICON[c.category]) icon.textContent = CUE_ICON[c.category];
      d.title = c.label;
    });
  }

  private drawCaptions(live: boolean): void {
    const lines = live && this.captionsOn ? this.captions.visible(this.now()) : [];
    const html = lines.map((l) => `<div class="a11y-caption cue-${l.category}">${esc(l.text)}${l.count > 1 ? ` <span class="dim">×${l.count}</span>` : ''}</div>`).join('');
    if (html === this.captionHtml) return;
    this.captionHtml = html;
    this.strip.innerHTML = html;
  }
}
