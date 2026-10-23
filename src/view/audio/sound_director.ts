import type { Vec3 } from '../../core/types';
import type { Simulation } from '../../sim/sim_loop';
import { viewLevel } from '../../sim/entities/actor';
import { AudioEngine } from './audio_engine';
import { playRecipe, SFX_DURATION } from './sfx';
import { SFX_FOR, spatialize, type SfxName } from './spatial';

/**
 * Maps simulation events to positioned sounds relative to the player, adds
 * zombie groans and a quiet wind bed. View-only: never feeds back into the sim.
 */
const GROAN_CHANCE_PER_SEC = 0.12;

export class SoundDirector {
  readonly engine = new AudioEngine();
  private sim: Simulation | null = null;
  private wind: GainNode | null = null;
  private rain: GainNode | null = null;
  /** Mixer levels from the settings (0..1). */
  sfxLevel = 1;
  ambienceLevel = 1;

  bind(sim: Simulation): void {
    this.sim = sim;
    const pid = (): number => sim.state.player.actor.id;
    sim.bus.on('SOUND_EMITTED', (s) => {
      const name = SFX_FOR[s.sourceType];
      if (!name) return;
      // The player's own footsteps are subtle.
      const own = s.sourceId === pid();
      this.at(name, s.origin, s.radius, own && name.startsWith('step') ? 0.35 : 1);
    });
    sim.bus.on('META_EVENT', (e) => this.flat(e.kind === 'SIREN' ? 'siren' : 'helicopter', 0.5));
    sim.bus.on('HORDE_MATERIALIZED', (e) => this.at('horde', e.at, 120, 1));
    sim.bus.on('WOUND_INFLICTED', (e) => { if (e.victimId === pid()) this.flat('hurt', 0.8); });
    sim.bus.on('MELEE_SWING', (e) => { if (e.attackerId === pid()) this.flat('whoosh', 0.6); });
    sim.bus.on('FLASHLIGHT', () => this.flat('click', 0.7));
    sim.bus.on('LEVEL_UP', () => this.flat('chime', 0.6));
  }

  /** Must be called from a user gesture before anything is audible. */
  unlock(): void {
    this.engine.unlock();
    this.startWind();
  }

  toggleMute(): boolean {
    this.engine.setMuted(!this.engine.muted);
    return this.engine.muted;
  }

  private at(name: SfxName, src: Vec3, radius: number, scale: number): void {
    const sim = this.sim;
    // Asleep, the world is fast-forwarded: only what wakes you is heard (via flat cues).
    if (!sim || !this.engine.ready) return;
    const ctx = this.engine.ctx;
    if (this.rain && ctx) this.rain.gain.setTargetAtTime(sim.state.env.living ? 0.09 * sim.state.env.weather.rain * this.ambienceLevel : 0, ctx.currentTime, 0.5);
    if (this.wind && ctx) this.wind.gain.setTargetAtTime(0.035 * this.ambienceLevel, ctx.currentTime, 0.5);
    if (sim.state.player.sleeping) return;
    const a = sim.state.player.actor;
    const sp = spatialize({ x: a.pos.x, y: a.pos.y, z: viewLevel(a) }, src, radius);
    if (!sp) return;
    this.play(name, sp.gain * scale, sp.pan);
  }

  private flat(name: SfxName, gain: number): void {
    if (this.engine.ready) this.play(name, gain, 0);
  }

  private play(name: SfxName, gain: number, pan: number): void {
    const out = this.engine.voice(gain * this.sfxLevel, pan, SFX_DURATION[name]);
    if (out) playRecipe(this.engine, name, out);
  }

  private startWind(): void {
    const ctx = this.engine.ctx;
    if (!ctx || this.wind) return;
    const src = this.engine.noiseSource();
    const out = this.engine.masterInput();
    if (!src || !out) return;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 380;
    this.wind = ctx.createGain();
    this.wind.gain.value = 0.035;
    src.connect(f).connect(this.wind).connect(out);
    src.start();
    // Rain bed: bright filtered noise whose level follows the simulated rain.
    const rsrc = this.engine.noiseSource();
    if (!rsrc) return;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    this.rain = ctx.createGain();
    this.rain.gain.value = 0;
    rsrc.connect(hp).connect(this.rain).connect(out);
    rsrc.start();
  }

  /** Per-frame: random groans from nearby zombies the player can see or hear. */
  update(dt: number): void {
    const sim = this.sim;
    if (!sim || !this.engine.ready || sim.state.player.sleeping) return;
    const p = sim.state.player.actor;
    for (const z of sim.state.zombies) {
      if (z.actor.dead || z.ai.mode === 'DORMANT') continue;
      const d = Math.hypot(z.actor.pos.x - p.pos.x, z.actor.pos.y - p.pos.y);
      if (d > 14) continue;
      const agitated = z.ai.mode === 'PURSUE' || z.ai.mode === 'ATTACK' || z.ai.mode === 'BASH';
      if (Math.random() < GROAN_CHANCE_PER_SEC * (agitated ? 2.5 : 1) * dt) this.at('groan', z.actor.pos, 14, 0.8);
    }
  }
}
