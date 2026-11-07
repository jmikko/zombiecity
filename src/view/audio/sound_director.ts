import type { Vec3 } from '../../core/types';
import type { Simulation } from '../../sim/sim_loop';
import { viewLevel } from '../../sim/entities/actor';
import { AudioEngine } from './audio_engine';
import { playRecipe, SFX_DURATION } from './sfx';
import { SFX_FOR, spatialize, type SfxName } from './spatial';
import type { ViewAngle } from '../view_rotation';
import { VehicleEngineVoice } from './vehicle_audio';
import type { ZombieType } from '../../data/zombies_registry';
import { playZombieVoice, ZOMBIE_VOICE_DURATIONS } from './zombie_voices';
import { MusicDirector } from './music_director';
import { SoundBank } from './sound_bank';
import { Footsteps, playStep } from './footstep_sfx';
import { easeTension, heartbeatInterval, unseenThreat } from '../game_feel';

/**
 * Maps simulation events to 3D positioned sounds relative to the player, adds
 * zombie groans, vehicle engines, and a quiet wind bed. View-only: never feeds back into the sim.
 */
const GROAN_CHANCE_PER_SEC = 0.12;

export class SoundDirector {
  readonly engine = new AudioEngine();
  private sim: Simulation | null = null;
  private wind: GainNode | null = null;
  private rain: GainNode | null = null;
  private readonly vehicleVoices = new Map<number, VehicleEngineVoice>();
  readonly music = new MusicDirector(this.engine);
  readonly bank = new SoundBank(this.engine);
  private readonly steps = new Footsteps();
  private lastInVehicleId: number | null = null;
  private tension = 0;
  private beatIn = 0;
  /** Mixer levels from the settings (0..1). */
  sfxLevel = 1;
  ambienceLevel = 1;
  musicLevel = 0.15;
  viewAngle: ViewAngle = 0;
  spatialOrientation: 'screen' | 'character' = 'screen';

  bind(sim: Simulation): void {
    this.sim = sim;
    const pid = (): number => sim.state.player.actor.id;
    sim.bus.on('SOUND_EMITTED', (s) => {
      const name = SFX_FOR[s.sourceType];
      if (!name) return;
      const own = s.sourceId === pid();
      if (name === 'gunshot' || name === 'shotgun') {
        this.music.duck(0.15, 2.4);
        if (own) {
          this.flat(name, name === 'shotgun' ? 3.6 : 3.0);
          return;
        }
      } else if (!own && (name === 'bash' || name === 'glass' || name === 'shriek')) {
        this.music.duck(0.45, 1.8);
      }
      // Cruiser siren handled continuously by VehicleEngineVoice; avoid duplicate oneshots
      if (name === 'siren' && s.sourceType === 'SIREN') return;
      this.at(name, s.origin, s.radius, own && name.startsWith('step') ? 0.35 : (name === 'gunshot' || name === 'shotgun' ? 3.0 : 1));
    });
    sim.bus.on('CONTAINER_SEARCHED', (e) => {
      const v = sim.state.vehicles?.find((veh) => veh.trunkContainerId === e.containerId);
      if (v) this.playCarDoor(v.id);
    });
    sim.bus.on('META_EVENT', (e) => this.flat(e.kind === 'SIREN' ? 'siren' : 'helicopter', 0.5));
    sim.bus.on('HORDE_MATERIALIZED', (e) => this.at('horde', e.at, 120, 1));
    sim.bus.on('HORDE_OMEN', (e) => { if (e.stage >= 2) this.flat('horde', 0.25 * e.stage); });
    sim.bus.on('HORDE_NIGHT', (e) => { this.flat(e.phase === 'START' ? 'horde' : 'chime', e.phase === 'START' ? 1 : 0.7); });
    sim.bus.on('WOUND_INFLICTED', (e) => { if (e.victimId === pid()) this.flat('hurt', 0.8); });
    sim.bus.on('MELEE_SWING', (e) => { if (e.attackerId === pid()) this.flat('whoosh', 0.6); });
    sim.bus.on('FLASHLIGHT', () => this.flat('click', 0.7));
    sim.bus.on('LEVEL_UP', () => this.flat('chime', 0.6));
  }

  /** Must be called from a user gesture before anything is audible. */
  unlock(): void {
    this.engine.unlock();
    this.startWind();
    this.music.unlock();
    this.bank.unlock();
  }

  toggleMute(): boolean {
    this.engine.setMuted(!this.engine.muted);
    return this.engine.muted;
  }

  private at(name: SfxName, src: Vec3, radius: number, scale: number): void {
    const sim = this.sim;
    if (!sim || !this.engine.ready) return;
    const ctx = this.engine.ctx;
    if (this.rain && ctx) this.rain.gain.setTargetAtTime(sim.state.env.living ? 0.09 * sim.state.env.weather.rain * this.ambienceLevel : 0, ctx.currentTime, 0.5);
    if (this.wind && ctx) this.wind.gain.setTargetAtTime(0.035 * this.ambienceLevel, ctx.currentTime, 0.5);
    if (sim.state.player.sleeping) return;
    const a = sim.state.player.actor;
    const sp = spatialize(
      { x: a.pos.x, y: a.pos.y, z: viewLevel(a) },
      src,
      radius,
      {
        viewAngle: this.viewAngle,
        facing: a.facing,
        orientation: this.spatialOrientation,
        world: sim.state.world,
      },
    );
    if (!sp) return;
    const isGun = name === 'gunshot' || name === 'shotgun';
    sp.gain *= scale * (isGun ? 2.5 : 1.0) * this.sfxLevel;
    // Footsteps pick their recipe from the surface underfoot (wood, tile, snow, puddles, ...).
    const step = name.startsWith('step') ? this.steps.recipe(sim, name, src) : null;
    const out = this.engine.voice3D(sp, step?.duration ?? this.getSoundDuration(name));
    if (out && step) playStep(this.engine, out, step.recipe);
    else if (out) this.playAny(name, out);
  }

  /** Unseen zombie hunting you close by: a heartbeat that quickens as it nears. */
  private heartbeat(sim: Simulation, dt: number): void {
    this.tension = easeTension(this.tension, unseenThreat(sim.state, (x, y, z) => sim.isVisible(x, y, z)), dt);
    if (this.tension < 0.05) { this.beatIn = 0; return; }
    this.beatIn -= dt;
    if (this.beatIn > 0) return;
    this.beatIn = heartbeatInterval(this.tension);
    this.flat('heartbeat', 0.35 + 0.65 * this.tension);
  }

  private flat(name: SfxName, gain: number): void {
    if (!this.engine.ready) return;
    const duration = this.getSoundDuration(name);
    const out = this.engine.voice(gain * this.sfxLevel, 0, duration);
    if (out) this.playAny(name, out);
  }

  private getSoundDuration(name: SfxName): number {
    if (name === 'siren') return this.bank.getVehicleSoundDuration('car_siren') ?? SFX_DURATION.siren;
    if (name === 'alarm' && this.sim?.state.player.inVehicleId !== null) {
      return this.bank.getVehicleSoundDuration('car_horn') ?? SFX_DURATION.alarm;
    }
    return this.bank.getSfxDuration(name) ?? SFX_DURATION[name];
  }

  private playAny(name: SfxName, out: AudioNode): void {
    if (name === 'siren' && this.bank.playVehicleSound('car_siren', out)) return;
    if (name === 'alarm' && this.sim?.state.player.inVehicleId !== null && this.bank.playVehicleSound('car_horn', out)) return;
    if (this.bank.playSfx(name, out)) return;
    playRecipe(this.engine, name, out);
  }

  private playCarDoor(vehId?: number): void {
    if (!this.engine.ready || !this.sim) return;
    const sim = this.sim;
    const p = sim.state.player.actor;
    const veh = vehId !== undefined ? sim.state.vehicles?.find((v) => v.id === vehId) : null;
    const pos: Vec3 = veh ? { x: veh.x, y: veh.y, z: veh.z } : { x: p.pos.x, y: p.pos.y, z: viewLevel(p) };
    const dur = this.bank.getVehicleSoundDuration('car_door') ?? 1.2;
    const sp = spatialize({ x: p.pos.x, y: p.pos.y, z: viewLevel(p) }, pos, 14, {
      viewAngle: this.viewAngle,
      facing: p.facing,
      orientation: this.spatialOrientation,
      world: sim.state.world,
    });
    if (sp) {
      sp.gain *= 1.35 * this.sfxLevel;
      const out = this.engine.voice3D(sp, dur);
      if (out) this.bank.playVehicleSound('car_door', out);
    } else {
      const out = this.engine.voice(1.2 * this.sfxLevel, 0, dur);
      if (out) this.bank.playVehicleSound('car_door', out);
    }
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

  /** Per-frame: random groans from nearby zombies and running vehicle engines. */
  update(dt: number): void {
    const sim = this.sim;
    this.music.update(sim, dt, this.musicLevel * (this.engine.muted ? 0 : 1));
    if (!sim || !this.engine.ready || sim.state.player.sleeping) return;
    const p = sim.state.player.actor;
    this.steps.trackZombies(sim, dt, (n, at, r, k) => this.at(n, at, r, k));
    this.heartbeat(sim, dt);

    const curInVeh = sim.state.player.inVehicleId;
    if (this.lastInVehicleId === null && curInVeh !== null) {
      this.playCarDoor(curInVeh);
    } else if (this.lastInVehicleId !== null && curInVeh === null) {
      this.playCarDoor(this.lastInVehicleId);
    }
    this.lastInVehicleId = curInVeh;

    if (sim.state.vehicles) {
      const seen = new Set<number>();
      const listenerPos = { x: p.pos.x, y: p.pos.y, z: viewLevel(p) };
      for (const v of sim.state.vehicles) {
        if (!v.engineOn && !v.sirenOn) continue;
        seen.add(v.id);
        let voice = this.vehicleVoices.get(v.id);
        if (!voice) {
          voice = new VehicleEngineVoice(this.engine, v.id, v.type, this.bank);
          this.vehicleVoices.set(v.id, voice);
        }
        voice.update(
          v,
          sim.state.player.inVehicleId === v.id,
          listenerPos,
          p.facing,
          this.viewAngle,
          this.spatialOrientation,
          this.sfxLevel,
          dt,
        );
      }
      for (const [id, voice] of this.vehicleVoices) {
        if (!seen.has(id)) {
          voice.stop();
          this.vehicleVoices.delete(id);
        }
      }
    }

    for (const z of sim.state.zombies) {
      if (z.actor.dead || z.ai.mode === 'DORMANT') continue;
      const d = Math.hypot(z.actor.pos.x - p.pos.x, z.actor.pos.y - p.pos.y);
      if (d > 18) continue;
      const agitated = z.ai.mode === 'PURSUE' || z.ai.mode === 'ATTACK' || z.ai.mode === 'BASH';
      if (Math.random() < GROAN_CHANCE_PER_SEC * (agitated ? 3.0 : 1.2) * dt) this.atZombieVoice(z.type, z.actor.pos, agitated);
    }

    const fire = sim.state.fires.find((f) => f.remaining > 0 && Math.hypot(f.x - p.pos.x, f.y - p.pos.y) <= 10)
      ?? sim.state.env.campfires.find((c) => c.remaining > 0 && Math.hypot(c.x - p.pos.x, c.y - p.pos.y) <= 10);
    if (fire && Math.random() < 0.75 * dt) {
      this.at('fire', { x: fire.x, y: fire.y, z: fire.z }, 10, 0.75);
    }
  }

  private atZombieVoice(type: ZombieType, src: Vec3, agitated: boolean): void {
    const sim = this.sim;
    if (!sim || !this.engine.ready || sim.state.player.sleeping) return;
    this.music.duck(0.55, 1.4);
    const a = sim.state.player.actor;
    const radius = type === 'BRUTE' ? 22 : type === 'SCREAMER' ? 26 : 18;
    const sp = spatialize(
      { x: a.pos.x, y: a.pos.y, z: viewLevel(a) },
      src,
      radius,
      {
        viewAngle: this.viewAngle,
        facing: a.facing,
        orientation: this.spatialOrientation,
        world: sim.state.world,
      },
    );
    if (!sp) return;
    const dist = Math.hypot(src.x - a.pos.x, src.y - a.pos.y);
    const distGain = dist <= 2.5
      ? 1.6 - dist * 0.12
      : Math.max(0.35, Math.pow(1 - Math.min(1, dist / 20), 1.2) * 1.35);
    sp.gain *= distGain * (agitated ? 1.4 : 1.1) * this.sfxLevel;
    const duration = this.bank.getZombieVoiceDuration(type) ?? ZOMBIE_VOICE_DURATIONS[type];
    const out = this.engine.voice3D(sp, duration);
    if (out) {
      if (!this.bank.playZombieVoice(type, out, agitated)) playZombieVoice(this.engine, type, out, agitated);
    }
  }

  playDirectVoice(type: ZombieType, src: Vec3, agitated = false): void {
    this.atZombieVoice(type, src, agitated);
  }
}
