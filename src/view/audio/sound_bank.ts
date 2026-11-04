import type { AudioEngine } from './audio_engine';
import type { ZombieType } from '../../data/zombies_registry';
import type { SfxName } from './spatial';

const ZOMBIE_TYPES: readonly ZombieType[] = [
  'SHAMBLER', 'SPRINTER', 'BRUTE', 'SCREAMER', 'CRAWLER',
  'RIOT', 'BLOATER', 'STALKER', 'SOLDIER',
] as const;

const SFX_NAMES: readonly SfxName[] = [
  'gunshot', 'shotgun', 'hit', 'glass', 'bash', 'door', 'siren', 'whoosh', 'hurt', 'click', 'fire', 'bark',
] as const;

const VEHICLE_SOUNDS = [
  'car_door', 'car_horn', 'car_siren', 'engine_idle', 'engine_acceleration',
] as const;

export type VehicleSoundName = typeof VEHICLE_SOUNDS[number];

/**
 * Asynchronous sample library for AI-generated sound effects, creature voices & vehicles.
 * Loads all .mp3 files in parallel using Promise.all for instant availability.
 * Applies natural pitch jitter (+-6%) so zombie hordes and gunfire never sound robotic.
 * Returns boolean on playback so callers can fall back to procedural recipes when samples are missing.
 */
export class SoundBank {
  private readonly zombiePools = new Map<ZombieType, AudioBuffer[]>();
  private readonly sfxPools = new Map<SfxName, AudioBuffer[]>();
  private readonly vehiclePools = new Map<VehicleSoundName, AudioBuffer[]>();
  private attemptDone = false;

  constructor(private readonly engine: AudioEngine) {}

  unlock(): void {
    if (this.attemptDone || !this.engine.ctx) return;
    this.attemptDone = true;
    void this.preload();
  }

  private async preload(): Promise<void> {
    const ctx = this.engine.ctx;
    if (!ctx) return;

    // Load weapons / SFX first and in parallel for instant readiness
    const sfxTasks = SFX_NAMES.map(async (name) => {
      const urls = [
        `/audio/sfx/${name}_1.mp3`, `/audio/sfx/${name}_2.mp3`,
        `/audio/sfx/${name}_3.mp3`, `/audio/sfx/${name}_4.mp3`,
        `/audio/sfx/${name}.mp3`,
      ];
      const buffers = (await Promise.all(urls.map((u) => this.fetchBuffer(u, ctx))))
        .filter((b): b is AudioBuffer => b !== null);
      if (buffers.length > 0) this.sfxPools.set(name, buffers);
    });

    const zombieTasks = ZOMBIE_TYPES.map(async (type) => {
      const name = type.toLowerCase();
      const urls = [
        `/audio/zombies/${name}_1.mp3`, `/audio/zombies/${name}_2.mp3`,
        `/audio/zombies/${name}_3.mp3`, `/audio/zombies/${name}_4.mp3`,
        `/audio/zombies/${name}.mp3`,
      ];
      const buffers = (await Promise.all(urls.map((u) => this.fetchBuffer(u, ctx))))
        .filter((b): b is AudioBuffer => b !== null);
      if (buffers.length > 0) this.zombiePools.set(type, buffers);
    });

    const vehicleTasks = VEHICLE_SOUNDS.map(async (vname) => {
      const urls = [
        `/audio/vehicles/${vname}_1.mp3`, `/audio/vehicles/${vname}_2.mp3`,
        `/audio/vehicles/${vname}_3.mp3`, `/audio/vehicles/${vname}_4.mp3`,
        `/audio/vehicles/${vname}.mp3`,
      ];
      const buffers = (await Promise.all(urls.map((u) => this.fetchBuffer(u, ctx))))
        .filter((b): b is AudioBuffer => b !== null);
      if (buffers.length > 0) this.vehiclePools.set(vname, buffers);
    });

    await Promise.all([...sfxTasks, ...zombieTasks, ...vehicleTasks]);
  }

  private async fetchBuffer(url: string, ctx: AudioContext): Promise<AudioBuffer | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      return await ctx.decodeAudioData(ab);
    } catch {
      return null;
    }
  }

  /** Plays an AI zombie voice if loaded, with realistic pitch jitter (+-6%). Returns true if played. */
  playZombieVoice(type: ZombieType, out: AudioNode, agitated: boolean): boolean {
    const ctx = this.engine.ctx;
    const pool = this.zombiePools.get(type);
    if (!ctx || !pool || pool.length === 0) return false;

    const buf = pool[Math.floor(Math.random() * pool.length)];
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const basePitch = agitated ? 1.08 : 0.98;
    src.playbackRate.value = basePitch + (Math.random() * 0.12 - 0.06);

    const zg = ctx.createGain();
    zg.gain.value = 1.25;
    src.connect(zg).connect(out);
    src.start();
    return true;
  }

  /** Plays an AI Foley / weapon sample if loaded with punch. Returns true if played. */
  playSfx(name: SfxName, out: AudioNode): boolean {
    const ctx = this.engine.ctx;
    const pool = this.sfxPools.get(name);
    if (!ctx || !pool || pool.length === 0) return false;

    const buf = pool[Math.floor(Math.random() * pool.length)];
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.97 + Math.random() * 0.06;

    // Ensure gunshots and combat impacts have full, satisfying punch
    if (name === 'gunshot' || name === 'shotgun') {
      const g = ctx.createGain();
      g.gain.value = name === 'shotgun' ? 3.8 : 3.2;
      src.connect(g).connect(out);
    } else if (name === 'hit') {
      const g = ctx.createGain();
      g.gain.value = 1.6;
      src.connect(g).connect(out);
    } else if (name === 'glass') {
      const g = ctx.createGain();
      g.gain.value = 1.4;
      src.connect(g).connect(out);
    } else {
      src.connect(out);
    }

    src.start();
    return true;
  }

  /** Plays an AI vehicle effect (horn, door slam, siren). Returns true if played. */
  playVehicleSound(name: VehicleSoundName, out: AudioNode): boolean {
    const ctx = this.engine.ctx;
    const pool = this.vehiclePools.get(name);
    if (!ctx || !pool || pool.length === 0) return false;

    const buf = pool[Math.floor(Math.random() * pool.length)];
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.98 + (Math.random() * 0.06 - 0.03);
    src.connect(out);
    src.start();
    return true;
  }

  getVehicleBuffer(name: VehicleSoundName): AudioBuffer | null {
    const pool = this.vehiclePools.get(name);
    if (!pool || pool.length === 0) return null;
    return pool[0];
  }

  getZombieVoiceDuration(type: ZombieType): number | null {
    const pool = this.zombiePools.get(type);
    if (!pool || pool.length === 0) return null;
    return Math.max(...pool.map((b) => b.duration));
  }

  getSfxDuration(name: SfxName): number | null {
    const pool = this.sfxPools.get(name);
    if (!pool || pool.length === 0) return null;
    return Math.max(...pool.map((b) => b.duration));
  }

  getVehicleSoundDuration(name: VehicleSoundName): number | null {
    const pool = this.vehiclePools.get(name);
    if (!pool || pool.length === 0) return null;
    return Math.max(...pool.map((b) => b.duration));
  }
}
