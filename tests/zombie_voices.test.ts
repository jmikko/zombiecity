import { describe, it, expect } from 'vitest';
import { ZOMBIE_TYPES } from '../src/data/zombies_registry';
import { ZOMBIE_VOICE_DURATIONS, playZombieVoice } from '../src/view/audio/zombie_voices';
import { AudioEngine } from '../src/view/audio/audio_engine';

describe('zombie voice synthesis', () => {
  it('defines a dedicated duration for every zombie archetype', () => {
    for (const type of ZOMBIE_TYPES) {
      expect(type in ZOMBIE_VOICE_DURATIONS).toBe(true);
      const dur = ZOMBIE_VOICE_DURATIONS[type];
      expect(dur).toBeGreaterThan(0.4);
      expect(dur).toBeLessThan(3.0);
    }
  });

  it('safely handles voice playback without error even when headless', () => {
    const engine = new AudioEngine();
    for (const type of ZOMBIE_TYPES) {
      // In headless environment without Web Audio context, it should gracefully no-op
      expect(() => playZombieVoice(engine, type, {} as AudioNode, false)).not.toThrow();
      expect(() => playZombieVoice(engine, type, {} as AudioNode, true)).not.toThrow();
    }
  });
});
