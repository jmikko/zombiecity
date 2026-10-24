import type { Vec3 } from '../../core/types';
import type { VehicleState } from '../../sim/entities/vehicle';
import type { VehicleType } from '../../data/vehicles_registry';
import { spatialize } from './spatial';
import type { AudioEngine } from './audio_engine';
import type { ViewAngle } from '../view_rotation';

/**
 * Procedural Web Audio Engine Synthesizer in 3D:
 * - Multi-harmonic cylinder firing strokes scaling with RPM and gear
 * - Distinct profiles for Sedan, Police Cruiser, Pickup, Van, Army Truck
 * - Throttle intake roar vs coasting overrun
 * - Starter motor ignition crank sequence and shutoff spin-down
 * - Full 3D HRTF headphone spatialization whether driving or standing nearby
 */

export interface VehicleAudioProfile {
  idleHz: number; maxHz: number; bassLevel: number; harmLevel: number;
  filterIdle: number; filterMax: number; roarLevel: number;
}

export const VEHICLE_AUDIO_PROFILES: Record<VehicleType, VehicleAudioProfile> = {
  SEDAN: { idleHz: 28, maxHz: 135, bassLevel: 0.28, harmLevel: 0.14, filterIdle: 280, filterMax: 2000, roarLevel: 0.12 },
  POLICE_CRUISER: { idleHz: 34, maxHz: 165, bassLevel: 0.35, harmLevel: 0.20, filterIdle: 350, filterMax: 2600, roarLevel: 0.22 },
  PICKUP: { idleHz: 26, maxHz: 125, bassLevel: 0.40, harmLevel: 0.12, filterIdle: 240, filterMax: 1800, roarLevel: 0.16 },
  VAN: { idleHz: 25, maxHz: 115, bassLevel: 0.32, harmLevel: 0.10, filterIdle: 220, filterMax: 1600, roarLevel: 0.10 },
  ARMY_TRUCK: { idleHz: 20, maxHz: 98, bassLevel: 0.48, harmLevel: 0.18, filterIdle: 190, filterMax: 1400, roarLevel: 0.25 },
};

export class VehicleEngineVoice {
  private active = true;
  private rpm = 800; // Simulated RPM (800..6000)
  private oscMain: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscHarm: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private panner: PannerNode | StereoPannerNode | null = null;
  private tireSquealGain: GainNode | null = null;

  constructor(private readonly e: AudioEngine, readonly vehicleId: number, private readonly type: VehicleType) {
    this.initGraph();
  }

  private initGraph(): void {
    const ctx = this.e.ctx;
    const master = this.e.masterInput();
    if (!ctx || !master) return;
    const prof = VEHICLE_AUDIO_PROFILES[this.type] ?? VEHICLE_AUDIO_PROFILES.SEDAN;
    const now = ctx.currentTime;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    this.masterGain = g;

    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(prof.filterIdle, now);
    f.Q.setValueAtTime(1.2, now);
    this.filter = f;

    try {
      const p3d = ctx.createPanner();
      p3d.panningModel = 'HRTF';
      p3d.distanceModel = 'inverse';
      p3d.rolloffFactor = 0;
      this.panner = p3d;
    } catch {
      this.panner = ctx.createStereoPanner();
    }
    f.connect(g).connect(this.panner).connect(master);

    const makeOsc = (type: OscillatorType, hz: number, gain: number): OscillatorNode => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(hz, now);
      const og = ctx.createGain();
      og.gain.value = gain;
      o.connect(og).connect(f);
      o.start(now);
      return o;
    };
    this.oscMain = makeOsc('sawtooth', prof.idleHz, 0.35);
    this.oscSub = makeOsc('triangle', prof.idleHz * 0.5, prof.bassLevel);
    this.oscHarm = makeOsc('square', prof.idleHz * 2.0, prof.harmLevel);

    const noise = this.e.noiseSource();
    if (noise) {
      const tf = ctx.createBiquadFilter();
      tf.type = 'bandpass';
      tf.frequency.setValueAtTime(3200, now);
      tf.Q.setValueAtTime(3.5, now);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0, now);
      noise.connect(tf).connect(tg).connect(this.panner);
      noise.start(now);
      this.tireSquealGain = tg;
    }

    // Starter ignition sequence: crank then roar into idle
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.4, now + 0.12);
    g.gain.setValueAtTime(0.18, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.55, now + 0.45);
  }

  update(
    v: VehicleState, isDriver: boolean, listenerPos: Vec3, listenerFacing: { x: number; y: number },
    viewAngle: ViewAngle, orientation: 'screen' | 'character', sfxLevel: number, dt: number,
  ): void {
    const ctx = this.e.ctx;
    if (!this.active || !ctx || !this.masterGain || !this.filter || !this.oscMain || !this.oscSub || !this.oscHarm) return;

    const prof = VEHICLE_AUDIO_PROFILES[this.type] ?? VEHICLE_AUDIO_PROFILES.SEDAN;
    const now = ctx.currentTime;
    const speed = Math.abs(v.speed);
    const throttle = Math.max(0, Math.min(1, Math.abs(v.speed > 0.05 ? speed / 12 : 0) + (speed > 0.2 ? 0.3 : 0)));

    let targetRpm = 800;
    if (speed > 0.1) {
      const gear = speed < 3.2 ? 1 : speed < 6.8 ? 2 : speed < 10.2 ? 3 : 4;
      const [baseS, topS] = gear === 1 ? [0, 3.2] : gear === 2 ? [3.2, 6.8] : gear === 3 ? [6.8, 10.2] : [10.2, 16.0];
      const frac = Math.min(1, (speed - baseS) / (topS - baseS));
      const minRpm = gear === 1 ? 950 : 2200;
      targetRpm = minRpm + frac * (5200 - minRpm);
    }
    targetRpm += throttle * 600;
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 7.0);

    const norm = Math.max(0, Math.min(1, (this.rpm - 800) / 4800));
    const fundamental = prof.idleHz + norm * (prof.maxHz - prof.idleHz);
    const filterCutoff = prof.filterIdle + norm * (prof.filterMax - prof.filterIdle) + throttle * prof.roarLevel * 800;

    this.oscMain.frequency.setTargetAtTime(fundamental, now, 0.05);
    this.oscSub.frequency.setTargetAtTime(fundamental * 0.5, now, 0.05);
    this.oscHarm.frequency.setTargetAtTime(fundamental * 2.0, now, 0.05);
    this.filter.frequency.setTargetAtTime(Math.min(12000, filterCutoff), now, 0.06);

    if (this.tireSquealGain) {
      const turn = Math.abs(v.steering);
      const squeal = speed > 3.5 && turn > 0.35 ? Math.min(0.25, (speed / 12) * (turn / 1.5) * 0.25) : 0;
      this.tireSquealGain.gain.setTargetAtTime(squeal * sfxLevel, now, 0.04);
    }

    if (isDriver) {
      this.masterGain.gain.setTargetAtTime(0.55 * sfxLevel, now, 0.05);
      this.setPannerPos(0, 0, -0.4);
    } else {
      const sp = spatialize(listenerPos, { x: v.x, y: v.y, z: v.z }, 45, { viewAngle, facing: listenerFacing, orientation });
      if (!sp) {
        this.masterGain.gain.setTargetAtTime(0.0001, now, 0.1);
        return;
      }
      this.masterGain.gain.setTargetAtTime(sp.gain * 0.65 * sfxLevel, now, 0.05);
      this.setPannerPos(sp.x, sp.y, sp.z);
      if (sp.cutoff < 18000) this.filter.frequency.setTargetAtTime(Math.min(sp.cutoff, filterCutoff), now, 0.08);
    }
  }

  private setPannerPos(x: number, y: number, z: number): void {
    if (!this.panner) return;
    if ('positionX' in this.panner) {
      this.panner.positionX.value = x;
      this.panner.positionY.value = y;
      this.panner.positionZ.value = z;
    } else if (typeof (this.panner as any).setPosition === 'function') {
      (this.panner as any).setPosition(x, y, z);
    }
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    const ctx = this.e.ctx;
    if (ctx && this.masterGain && this.oscMain) {
      const now = ctx.currentTime;
      this.oscMain.frequency.setTargetAtTime(10, now, 0.2);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
      setTimeout(() => this.destroy(), 400);
    } else {
      this.destroy();
    }
  }

  destroy(): void {
    this.active = false;
    try {
      this.oscMain?.stop(); this.oscSub?.stop(); this.oscHarm?.stop();
      this.oscMain?.disconnect(); this.oscSub?.disconnect(); this.oscHarm?.disconnect();
      this.filter?.disconnect(); this.masterGain?.disconnect(); this.panner?.disconnect();
      this.tireSquealGain?.disconnect();
    } catch { /* ignored */ }
  }
}
