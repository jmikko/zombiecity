import type { AudioEngine } from './audio_engine';
import type { Simulation } from '../../sim/sim_loop';
import { getTimeOfDay } from '../../core/clock';
import { totalBleed } from '../../sim/entities/body_health';

export type MusicTrackId = 'explore' | 'suspense' | 'combat';

const TRACKS: readonly MusicTrackId[] = ['explore', 'suspense', 'combat'] as const;
const EXTENSIONS = ['mp3', 'webm', 'wav'] as const;
const MAX_VARIATIONS = 8;

// Gain ceilings so music never drowns out footsteps, window rattles, or zombie groans
const PEAK_GAINS: Record<MusicTrackId, number> = {
  explore: 0.12,
  suspense: 0.15,
  combat: 0.22,
};

// Breathing room: silence duration between tracks during calm exploration
const PAUSE_MIN_SEC = 18;
const PAUSE_MAX_SEC = 35;

interface ActiveTrack {
  source: AudioBufferSourceNode;
  poolIndex: number;
}

/**
 * Manages adaptive background music loops (e.g. Google MusicFX / DeepMind Lyria).
 * Prioritizes survival situational awareness:
 * - Dynamic ducking when zombies are nearby (< 12 tiles).
 * - Focused listening filter when aiming or sneaking.
 * - Breathing pauses between songs so the player can listen to the environment.
 * - Low-pass acoustic carving so footsteps/groans (400-3500 Hz) cut through clearly.
 */
export class MusicDirector {
  private readonly pools = new Map<MusicTrackId, AudioBuffer[]>();
  private readonly gains = new Map<MusicTrackId, GainNode>();
  private readonly active = new Map<MusicTrackId, ActiveTrack>();
  private bus: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private synthGain: GainNode | null = null;
  private synthOscs: OscillatorNode[] = [];
  private started = false;
  private attemptDone = false;
  private pauseRemaining = 0;
  private duckMultiplier = 1.0;
  private duckRecoverTimer = 0;

  constructor(private readonly engine: AudioEngine) {}

  unlock(): void {
    if (this.started || !this.engine.ctx) return;
    this.started = true;
    this.setupBus();
    if (!this.attemptDone) {
      this.attemptDone = true;
      void this.loadTracks();
    }
  }

  private setupBus(): void {
    const ctx = this.engine.ctx;
    const master = this.engine.masterInput();
    if (!ctx || !master || this.bus) return;

    this.bus = ctx.createGain();
    this.bus.gain.value = 0.15;

    // Acoustic EQ: roll off high frequencies above 3500 Hz so footstep transients stand out
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 3500;
    this.filter.Q.value = 0.5;

    this.bus.connect(this.filter).connect(master);

    for (const t of TRACKS) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.bus);
      this.gains.set(t, g);
    }

    this.setupSynthFallback(ctx);
  }

  private setupSynthFallback(ctx: AudioContext): void {
    if (!this.bus) return;
    const sg = ctx.createGain();
    sg.gain.value = 0.025;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 180;

    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = 55;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = 82.4;

    o1.connect(f);
    o2.connect(f);
    f.connect(sg).connect(this.bus);

    o1.start();
    o2.start();
    this.synthOscs = [o1, o2];
    this.synthGain = sg;
  }

  private async loadTracks(): Promise<void> {
    const ctx = this.engine.ctx;
    if (!ctx) return;

    for (const id of TRACKS) {
      const list: AudioBuffer[] = [];
      for (let i = 1; i <= MAX_VARIATIONS; i++) {
        for (const ext of EXTENSIONS) {
          try {
            const res = await fetch(`/audio/music/${id}_${i}.${ext}`);
            if (!res.ok) continue;
            const ab = await res.arrayBuffer();
            list.push(await ctx.decodeAudioData(ab));
            break;
          } catch { /* skip */ }
        }
      }
      for (const ext of EXTENSIONS) {
        try {
          const res = await fetch(`/audio/music/${id}.${ext}`);
          if (!res.ok) continue;
          const ab = await res.arrayBuffer();
          list.push(await ctx.decodeAudioData(ab));
          break;
        } catch { /* skip */ }
      }

      if (list.length > 0) {
        this.pools.set(id, list);
        this.startNextTrack(id);
      }
    }
  }

  private startNextTrack(id: MusicTrackId): void {
    const ctx = this.engine.ctx;
    const g = this.gains.get(id);
    const pool = this.pools.get(id);
    if (!ctx || !g || !pool || pool.length === 0) return;

    const cur = this.active.get(id);
    if (cur) {
      try {
        cur.source.onended = null;
        cur.source.stop();
        cur.source.disconnect();
      } catch { /* ignore */ }
    }

    const nextIdx = cur ? (cur.poolIndex + 1) % pool.length : 0;
    const src = ctx.createBufferSource();
    src.buffer = pool[nextIdx];
    src.onended = () => {
      if (!this.started) return;
      // Allow natural breathing room between tracks during calm exploration
      if (id === 'explore') {
        this.pauseRemaining = PAUSE_MIN_SEC + Math.random() * (PAUSE_MAX_SEC - PAUSE_MIN_SEC);
      } else {
        this.startNextTrack(id);
      }
    };
    src.connect(g);
    src.start();
    this.active.set(id, { source: src, poolIndex: nextIdx });

    if (this.synthGain) this.synthGain.gain.setTargetAtTime(0, ctx.currentTime, 2.0);
  }

  /** Temporarily dip music when a vital sound (groan, break, hit) plays. */
  duck(factor = 0.45, durationSec = 1.8): void {
    this.duckMultiplier = Math.min(this.duckMultiplier, factor);
    this.duckRecoverTimer = Math.max(this.duckRecoverTimer, durationSec);
  }

  update(sim: Simulation | null, dt: number, level: number): void {
    const ctx = this.engine.ctx;
    if (!ctx || !this.bus) return;

    if (this.duckRecoverTimer > 0) {
      this.duckRecoverTimer -= dt;
      if (this.duckRecoverTimer <= 0) this.duckMultiplier = 1.0;
    }

    if (!sim || sim.state.player.sleeping || sim.state.gameOver) {
      for (const g of this.gains.values()) g.gain.setTargetAtTime(0, ctx.currentTime, 1.0);
      return;
    }

    const threat = this.computeThreat(sim);
    const p = sim.state.player;
    const now = ctx.currentTime;

    // Inter-track silence countdown (combat cancels silence immediately)
    if (threat.combat) {
      this.pauseRemaining = 0;
      if (!this.active.has('combat')) this.startNextTrack('combat');
    } else if (this.pauseRemaining > 0) {
      this.pauseRemaining -= dt;
      if (this.pauseRemaining <= 0) this.startNextTrack('explore');
    }

    // 1. Proximity ducking: closer zombies = quieter music so player can hear directions
    const proxDuck = threat.nearestDist < 12 ? Math.max(0.25, threat.nearestDist / 12) : 1.0;

    // 2. Focused listening ducking: aiming or sneaking muffles music and drops EQ
    const isListening = (p.combat.aimTime > 0) || (p.actor.stance === 'SNEAK');
    const stanceDuck = isListening ? 0.45 : 1.0;

    // Apply combined ducking to master music bus
    const targetBusVol = Math.max(0, Math.min(1, level)) * proxDuck * stanceDuck * this.duckMultiplier;
    this.bus.gain.setTargetAtTime(targetBusVol, now, 0.25);

    // Muffle music EQ during focused listening so sound cues cut through like glass
    if (this.filter) {
      const targetCutoff = isListening ? 1400 : (threat.combat ? 4500 : 3200);
      this.filter.frequency.setTargetAtTime(targetCutoff, now, 0.3);
    }

    // Compute category targets with non-invasive ceilings
    const inPause = this.pauseRemaining > 0 && !threat.combat;
    const combatGain = threat.combat ? PEAK_GAINS.combat : 0.0;
    const suspenseGain = threat.combat ? PEAK_GAINS.suspense * 0.3 : Math.min(PEAK_GAINS.suspense, threat.threat * PEAK_GAINS.suspense);
    const exploreGain = threat.combat || inPause ? 0.0 : Math.max(0.04, (1.0 - threat.threat * 1.4) * PEAK_GAINS.explore);

    const gCombat = this.gains.get('combat');
    const gSuspense = this.gains.get('suspense');
    const gExplore = this.gains.get('explore');

    if (gCombat) gCombat.gain.setTargetAtTime(combatGain, now, threat.combat ? 0.8 : 2.5);
    if (gSuspense) gSuspense.gain.setTargetAtTime(suspenseGain, now, 1.5);
    if (gExplore) gExplore.gain.setTargetAtTime(exploreGain, now, 2.0);

    if (this.synthGain && this.pools.size === 0) {
      const targetGain = 0.02 + threat.threat * 0.02;
      this.synthGain.gain.setTargetAtTime(targetGain, now, 1.0);
    }
  }

  private computeThreat(sim: Simulation): { threat: number; combat: boolean; nearestDist: number } {
    const p = sim.state.player.actor;
    let threat = 0;
    let combat = false;
    let nearestDist = 999;

    for (const z of sim.state.zombies) {
      if (z.actor.dead || z.ai.mode === 'DORMANT') continue;
      const d = Math.hypot(z.actor.pos.x - p.pos.x, z.actor.pos.y - p.pos.y);
      if (d < nearestDist) nearestDist = d;
      if (d > 16) continue;

      if (z.ai.mode === 'ATTACK' || z.ai.mode === 'PURSUE') {
        combat = true;
        threat += Math.max(0.4, (1 - d / 16) * 0.8);
      } else if (z.ai.mode === 'INVESTIGATE_SOUND' || z.ai.mode === 'BASH') {
        threat += (1 - d / 16) * 0.4;
      } else {
        threat += (1 - d / 16) * 0.15;
      }
    }

    if (totalBleed(sim.state.player.body) > 0) threat += 0.35;
    if (sim.state.player.vitals.panic > 30) threat += 0.25;
    if (sim.state.player.vitals.pain > 40) threat += 0.15;

    const t = getTimeOfDay(sim.state.clock);
    if (t.hour < 5 || t.hour >= 21) threat += 0.2;

    return { threat: Math.min(1.0, threat), combat, nearestDist };
  }

  destroy(): void {
    this.started = false;
    for (const o of this.synthOscs) {
      try { o.stop(); o.disconnect(); } catch { /* ignore */ }
    }
    this.synthOscs = [];
    for (const a of this.active.values()) {
      try { a.source.onended = null; a.source.stop(); a.source.disconnect(); } catch { /* ignore */ }
    }
    this.active.clear();
  }
}
