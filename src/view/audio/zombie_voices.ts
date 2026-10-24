import type { AudioEngine } from './audio_engine';
import type { ZombieType } from '../../data/zombies_registry';

/**
 * Procedural voice synthesizer for each distinct zombie archetype:
 * - SHAMBLER: Slow, hollow, dragging guttural moan
 * - SPRINTER: Frenetic, hyperventilating rabid snarl / panting
 * - BRUTE: Subterranean, cavernous sub-bass roar and chest growl
 * - SCREAMER: Shrill, erratic weeping banshee flutter
 * - CRAWLER: Low raspy floor scrape and choking wheeze
 * - RIOT: Muffled, resonant groan trapped inside a polycarbonate visor
 * - BLOATER: Sickening wet bubbling gurgles and bile sloshes
 * - STALKER: Sinister chittering throat clicks and icy shadow hiss
 * - SOLDIER: Harsh, choked military combat bark
 */

export const ZOMBIE_VOICE_DURATIONS: Record<ZombieType, number> = {
  SHAMBLER: 1.4,
  SPRINTER: 0.75,
  BRUTE: 1.8,
  SCREAMER: 1.2,
  CRAWLER: 0.95,
  RIOT: 1.3,
  BLOATER: 1.3,
  STALKER: 1.05,
  SOLDIER: 0.75,
};

function tone(
  e: AudioEngine, out: AudioNode, t0: number, type: OscillatorType,
  f0: number, f1: number, dur: number, peak: number, attack = 0.005,
): void {
  const ctx = e.ctx as AudioContext;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t0 + dur);
  const g = ctx.createGain();
  e.envelope(g.gain, t0, attack, peak, dur - attack);
  o.connect(g).connect(out);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noiseBurst(
  e: AudioEngine, out: AudioNode, t0: number, dur: number,
  type: BiquadFilterType, freq: number, q: number, peak: number, attack = 0.005,
): void {
  const ctx = e.ctx as AudioContext;
  const src = e.noiseSource();
  if (!src) return;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t0);
  f.Q.setValueAtTime(q, t0);
  const g = ctx.createGain();
  e.envelope(g.gain, t0, attack, peak, dur - attack);
  src.connect(f).connect(g).connect(out);
  src.start(t0);
  src.stop(t0 + dur + 0.05);
}

function vocal(
  e: AudioEngine, out: AudioNode, t0: number, f0: number, f1: number,
  dur: number, peak: number, filterFreq: number, vibRate: number, vibDepth: number,
): void {
  const ctx = e.ctx as AudioContext;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t0 + dur);

  if (vibRate > 0) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = vibRate;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = vibDepth;
    lfo.connect(lfoGain).connect(o.frequency);
    lfo.start(t0);
    lfo.stop(t0 + dur + 0.05);
  }

  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(filterFreq, t0);
  f.Q.setValueAtTime(2.0, t0);

  const g = ctx.createGain();
  e.envelope(g.gain, t0, 0.08, peak, dur - 0.08);
  o.connect(f).connect(g).connect(out);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

export function playZombieVoice(e: AudioEngine, type: ZombieType, out: AudioNode, agitated: boolean): void {
  const ctx = e.ctx as AudioContext;
  if (!ctx) return;
  const t = ctx.currentTime;
  const mult = agitated ? 1.25 : 1.0;

  switch (type) {
    case 'SHAMBLER':
      vocal(e, out, t, 105 + Math.random() * 20, 68, 1.3, 0.38 * mult, 1100, 2.8, 6);
      noiseBurst(e, out, t, 1.2, 'bandpass', 1700, 1.2, 0.18 * mult, 0.08);
      return;

    case 'SPRINTER':
      // Rapid, agitated dual-burst rabid snarl
      vocal(e, out, t, 240, 320, 0.24, 0.45 * mult, 1600, 9.5, 14);
      noiseBurst(e, out, t, 0.26, 'bandpass', 2000, 1.8, 0.32 * mult, 0.01);
      vocal(e, out, t + 0.28, 290, 180, 0.38, 0.42 * mult, 1300, 8.5, 12);
      noiseBurst(e, out, t + 0.28, 0.38, 'bandpass', 1700, 1.5, 0.28 * mult, 0.02);
      return;

    case 'BRUTE':
      // Subterranean sub-bass roar and chest growl
      vocal(e, out, t, 52, 38, 1.7, 0.55 * mult, 480, 1.8, 4);
      tone(e, out, t, 'sine', 26, 20, 1.6, 0.48 * mult, 0.08);
      noiseBurst(e, out, t, 1.5, 'lowpass', 320, 1.4, 0.3 * mult, 0.08);
      return;

    case 'SCREAMER':
      // High-pitched erratic weeping banshee flutter
      vocal(e, out, t, 520, 820, 1.1, 0.48 * mult, 2400, 7.5, 25);
      tone(e, out, t + 0.1, 'triangle', 720, 960, 0.4, 0.28 * mult, 0.05);
      return;

    case 'CRAWLER':
      // Low raspy floor scrape and choking wheeze
      noiseBurst(e, out, t, 0.85, 'bandpass', 1200, 1.8, 0.38 * mult, 0.03);
      vocal(e, out, t, 58, 46, 0.85, 0.32 * mult, 450, 4.0, 5);
      return;

    case 'RIOT': {
      // Hollow, muffled groan echoing inside a helmet/visor
      const rf = ctx.createBiquadFilter();
      rf.type = 'bandpass';
      rf.frequency.value = 520;
      rf.Q.value = 3.8;
      rf.connect(out);
      vocal(e, rf, t, 105, 80, 1.2, 0.5 * mult, 750, 3.2, 6);
      tone(e, out, t + 0.02, 'sine', 1450, 1200, 0.08, 0.15, 0.005);
      return;
    }

    case 'BLOATER': {
      // Wet bubbling gurgles and bile sloshes
      vocal(e, out, t, 78, 58, 1.2, 0.38 * mult, 580, 12.0, 12);
      for (let i = 0; i < 4; i++) {
        noiseBurst(e, out, t + i * 0.12, 0.06, 'bandpass', 850 + i * 100, 2.5, 0.28 * mult, 0.005);
      }
      return;
    }

    case 'STALKER':
      // Sinister chittering throat clicks and icy shadow hiss
      for (let i = 0; i < 4; i++) {
        noiseBurst(e, out, t + i * 0.07, 0.035, 'bandpass', 2200 + i * 150, 3.0, 0.38 * mult, 0.002);
      }
      noiseBurst(e, out, t + 0.32, 0.65, 'highpass', 3200, 1.0, 0.35 * mult, 0.04);
      return;

    case 'SOLDIER':
      // Harsh, choked military combat bark
      vocal(e, out, t, 130, 95, 0.65, 0.5 * mult, 1100, 4.5, 8);
      tone(e, out, t, 'sawtooth', 195, 140, 0.65, 0.28 * mult, 0.02);
      noiseBurst(e, out, t, 0.5, 'bandpass', 1400, 1.5, 0.26 * mult, 0.01);
      return;
  }
}
