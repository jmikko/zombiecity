import type { AudioEngine } from './audio_engine';
import type { SfxName } from './spatial';

/** Procedural sound recipes: filtered noise bursts and swept oscillators. */

function noiseBurst(
  e: AudioEngine, out: AudioNode, t0: number, dur: number, type: BiquadFilterType, freq: number, q: number, peak: number, attack = 0.004,
): void {
  const ctx = e.ctx as AudioContext;
  const src = e.noiseSource();
  if (!src) return;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  e.envelope(g.gain, t0, attack, peak, dur);
  src.connect(f).connect(g).connect(out);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + attack + dur + 0.05);
}

function tone(
  e: AudioEngine, out: AudioNode, t0: number, type: OscillatorType, f0: number, f1: number, dur: number, peak: number, attack = 0.005,
): OscillatorNode {
  const ctx = e.ctx as AudioContext;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + attack + dur);
  const g = ctx.createGain();
  e.envelope(g.gain, t0, attack, peak, dur);
  o.connect(g).connect(out);
  o.start(t0);
  o.stop(t0 + attack + dur + 0.05);
  return o;
}

/** Low-passed sawtooth voice with vibrato: groans, shrieks, grunts. */
function voiceTone(e: AudioEngine, out: AudioNode, t0: number, f0: number, f1: number, dur: number, peak: number, cutoff: number, vib: number): void {
  const ctx = e.ctx as AudioContext;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  f.connect(out);
  const o = tone(e, f, t0, 'sawtooth', f0, f1, dur, peak, 0.08);
  const lfo = ctx.createOscillator();
  lfo.frequency.value = vib;
  const depth = ctx.createGain();
  depth.gain.value = f0 * 0.04;
  lfo.connect(depth).connect(o.frequency);
  lfo.start(t0);
  lfo.stop(t0 + dur + 0.2);
}

/** Total length (s) of each recipe, for voice lifetime. */
export const SFX_DURATION: Record<SfxName, number> = {
  step: 0.12, stepHeavy: 0.15, stepSoft: 0.1, gunshot: 0.7, shotgun: 1.0, hit: 0.25, glass: 0.9, door: 0.4,
  rummage: 0.6, hammer: 0.5, bash: 0.4, shriek: 1.4, scrape: 0.6, groan: 1.4, hurt: 0.35, siren: 4.2,
  helicopter: 4.2, horde: 2.6, click: 0.08, whoosh: 0.25, chime: 0.6, alarm: 0.9, crack: 0.15, fire: 1.2,
  bell: 4.5, pry: 0.7, splat: 0.6, hum: 1.6, rain: 2.2, whistle: 0.25, whisper: 0.2,
  burglarAlarm: 2.3, carAlarm: 1.4, bark: 0.45, heartbeat: 0.45,
};

export function playRecipe(e: AudioEngine, name: SfxName, out: AudioNode): void {
  const t = (e.ctx as AudioContext).currentTime + 0.005;
  switch (name) {
    case 'stepSoft': noiseBurst(e, out, t, 0.07, 'lowpass', 500, 0.7, 0.25); return;
    case 'step': noiseBurst(e, out, t, 0.09, 'lowpass', 700, 0.8, 0.45); return;
    case 'stepHeavy': noiseBurst(e, out, t, 0.12, 'lowpass', 900, 0.8, 0.7); return;
    case 'gunshot':
      noiseBurst(e, out, t, 0.35, 'highpass', 900, 0.5, 1.8, 0.001);
      tone(e, out, t, 'sine', 140, 40, 0.3, 1.6, 0.001);
      noiseBurst(e, out, t + 0.05, 0.6, 'lowpass', 600, 0.4, 0.5, 0.002);
      return;
    case 'shotgun':
      noiseBurst(e, out, t, 0.5, 'lowpass', 2500, 0.4, 2.2, 0.001);
      tone(e, out, t, 'sine', 110, 30, 0.45, 2.0, 0.001);
      noiseBurst(e, out, t + 0.08, 0.9, 'lowpass', 500, 0.3, 0.7, 0.002);
      return;
    case 'hit':
      tone(e, out, t, 'sine', 160, 55, 0.18, 0.9, 0.002);
      noiseBurst(e, out, t, 0.06, 'bandpass', 1800, 1.2, 0.4, 0.001);
      return;
    case 'glass':
      noiseBurst(e, out, t, 0.5, 'highpass', 3500, 0.7, 0.8, 0.001);
      for (let i = 0; i < 7; i++) tone(e, out, t + 0.04 + Math.random() * 0.5, 'sine', 2500 + Math.random() * 3500, 2000, 0.12, 0.15, 0.001);
      return;
    case 'door': {
      // Crisp mechanical latch click
      noiseBurst(e, out, t, 0.015, 'bandpass', 2400, 2.0, 0.25, 0.002);
      // Soft wooden frame friction / creak
      noiseBurst(e, out, t + 0.02, 0.22, 'bandpass', 480, 1.8, 0.12, 0.03);
      // Subtle hollow wood body resonance
      tone(e, out, t + 0.02, 'sine', 115, 85, 0.14, 0.15, 0.01);
      // Soft latch release settle
      noiseBurst(e, out, t + 0.2, 0.025, 'lowpass', 700, 0.8, 0.18, 0.002);
      return;
    }
    case 'rummage':
      for (let i = 0; i < 4; i++) noiseBurst(e, out, t + i * 0.13, 0.08, 'bandpass', 2200 + i * 300, 1.5, 0.25);
      return;
    case 'hammer':
      for (let i = 0; i < 2; i++) {
        tone(e, out, t + i * 0.22, 'triangle', 420, 260, 0.1, 0.6, 0.001);
        noiseBurst(e, out, t + i * 0.22, 0.04, 'highpass', 2000, 0.7, 0.4, 0.001);
      }
      return;
    case 'bash':
      noiseBurst(e, out, t, 0.25, 'lowpass', 350, 0.6, 1.0, 0.002);
      tone(e, out, t, 'sine', 90, 45, 0.25, 0.8, 0.002);
      return;
    case 'shriek': voiceTone(e, out, t, 900, 1500, 1.25, 0.9, 3200, 9); return;
    case 'groan': voiceTone(e, out, t, 85 + Math.random() * 40, 70, 1.1 + Math.random() * 0.3, 0.75, 650, 3); return;
    case 'hurt': voiceTone(e, out, t, 200, 120, 0.25, 0.5, 1400, 6); return;
    case 'scrape': noiseBurst(e, out, t, 0.5, 'bandpass', 600, 2.5, 0.4, 0.05); return;
    case 'siren': {
      const ctx = e.ctx as AudioContext;
      const o = ctx.createOscillator();
      o.type = 'sine';
      const g = ctx.createGain();
      e.envelope(g.gain, t, 0.6, 0.4, 3.5);
      for (let i = 0; i < 4; i++) {
        o.frequency.setValueAtTime(620, t + i);
        o.frequency.linearRampToValueAtTime(920, t + i + 0.5);
        o.frequency.linearRampToValueAtTime(620, t + i + 1);
      }
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 4.2);
      return;
    }
    case 'helicopter':
      for (let i = 0; i < 48; i++) noiseBurst(e, out, t + i * 0.085, 0.06, 'lowpass', 300, 0.6, 0.6 * Math.sin((i / 48) * Math.PI) + 0.05);
      return;
    case 'horde':
      for (let i = 0; i < 6; i++) voiceTone(e, out, t + i * 0.25, 70 + i * 9, 60, 1.6, 0.18, 500, 2 + i * 0.5);
      return;
    case 'click': tone(e, out, t, 'square', 1800, 1200, 0.03, 0.15, 0.001); return;
    case 'whoosh': noiseBurst(e, out, t, 0.18, 'bandpass', 1200, 0.9, 0.25, 0.04); return;
    case 'alarm':
      for (let i = 0; i < 4; i++) tone(e, out, t + i * 0.2, 'square', 2100, 2100, 0.08, 0.2, 0.002);
      return;
    case 'crack':
      noiseBurst(e, out, t, 0.06, 'highpass', 1500, 0.6, 1.0, 0.001);
      tone(e, out, t, 'sine', 300, 80, 0.06, 0.6, 0.001);
      return;
    case 'fire':
      noiseBurst(e, out, t, 1.0, 'bandpass', 900, 0.6, 0.35, 0.15);
      for (let i = 0; i < 5; i++) noiseBurst(e, out, t + Math.random() * 0.9, 0.03, 'highpass', 3000, 0.8, 0.3, 0.001);
      return;
    case 'bell':
      for (const [f, g] of [[220, 0.6], [440, 0.3], [660, 0.18], [1100, 0.1]] as const) tone(e, out, t, 'sine', f, f * 0.995, 4.2, g, 0.003);
      return;
    case 'pry':
      tone(e, out, t, 'sawtooth', 160, 90, 0.45, 0.25, 0.05);
      noiseBurst(e, out, t + 0.45, 0.15, 'lowpass', 1200, 0.7, 0.8, 0.002);
      return;
    case 'splat':
      noiseBurst(e, out, t, 0.4, 'lowpass', 500, 1.2, 0.9, 0.002);
      tone(e, out, t, 'sine', 120, 40, 0.3, 0.6, 0.002);
      return;
    case 'hum':
      tone(e, out, t, 'sawtooth', 58, 60, 1.4, 0.18, 0.15);
      tone(e, out, t, 'square', 117, 118, 1.4, 0.06, 0.15);
      noiseBurst(e, out, t, 1.4, 'lowpass', 300, 0.7, 0.15, 0.15);
      return;
    case 'rain':
      noiseBurst(e, out, t, 2.0, 'highpass', 2500, 0.5, 0.35, 0.4);
      noiseBurst(e, out, t, 2.0, 'bandpass', 900, 0.4, 0.2, 0.4);
      return;
    case 'chime':
      tone(e, out, t, 'sine', 880, 880, 0.4, 0.25);
      tone(e, out, t + 0.12, 'sine', 1320, 1320, 0.4, 0.2);
      return;
    case 'whistle':
      tone(e, out, t, 'sine', 1600, 2200, 0.22, 0.25, 0.02);
      return;
    case 'whisper':
      noiseBurst(e, out, t, 0.18, 'bandpass', 2400, 3, 0.15, 0.02);
      return;
    case 'heartbeat': // lub-dub: two low, soft thumps
      tone(e, out, t, 'sine', 62, 38, 0.12, 0.9, 0.004);
      tone(e, out, t + 0.17, 'sine', 54, 34, 0.14, 0.65, 0.004);
      return;
    case 'bark': // two short gruff yaps
      voiceTone(e, out, t, 420, 260, 0.12, 0.6, 1800, 4);
      voiceTone(e, out, t + 0.2, 450, 280, 0.12, 0.55, 1800, 4);
      return;
    case 'burglarAlarm': // two-tone electronic siren
      for (let i = 0; i < 4; i++) tone(e, out, t + i * 0.55, 'square', i % 2 ? 760 : 1000, i % 2 ? 760 : 1000, 0.5, 0.22, 0.01);
      return;
    case 'carAlarm': // rising whoops
      for (let i = 0; i < 3; i++) tone(e, out, t + i * 0.45, 'sawtooth', 500, 1300, 0.4, 0.18, 0.01);
      return;
  }
}
