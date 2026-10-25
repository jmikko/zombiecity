import type { Spatial } from './spatial';

/**
 * Thin Web Audio wrapper: lazy context creation on the first user gesture
 * (browser autoplay rules), master gain + compressor, a shared white-noise
 * buffer, and short-lived voice chains with HRTF binaural 3D spatialization.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private voices = 0;
  muted = false;
  volume = 0.7;
  static readonly MAX_VOICES = 32;

  /** Call from a user gesture (keydown / click). Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -6;
      comp.ratio.value = 4;
      comp.knee.value = 8;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.setupListener();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private setupListener(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const l = ctx.listener;
    // Standard audio coordinate frame: listener at origin looking forward (-Z) with +Y up
    if ('positionX' in l) {
      l.positionX.value = 0;
      l.positionY.value = 0;
      l.positionZ.value = 0;
      l.forwardX.value = 0;
      l.forwardY.value = 0;
      l.forwardZ.value = -1;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else if (typeof (l as any).setOrientation === 'function') {
      (l as any).setPosition?.(0, 0, 0);
      (l as any).setOrientation(0, 0, -1, 0, 1, 0);
    }
  }

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running' && !this.muted;
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && this.ctx && !this.muted) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.05);
  }

  /** Simple 2D stereo voice output node for UI, flat cues, or fallback. */
  voice(gain: number, pan: number, duration: number): GainNode | null {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.voices >= AudioEngine.MAX_VOICES) return null;
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p).connect(this.master);
    this.voices++;
    setTimeout(() => { g.disconnect(); p.disconnect(); this.voices--; }, (duration + 0.2) * 1000);
    return g;
  }

  /** 3D spatialized voice with HRTF binaural headphone positioning and occlusion filtering. */
  voice3D(sp: Spatial, duration: number): GainNode | null {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.voices >= AudioEngine.MAX_VOICES) return null;

    const g = ctx.createGain();
    g.gain.value = sp.gain;

    let filter: BiquadFilterNode | null = null;
    if (sp.cutoff < 18000) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = Math.max(200, sp.cutoff);
      filter.Q.value = 0.7;
    }

    let panner: PannerNode | StereoPannerNode;
    try {
      const p3d = ctx.createPanner();
      p3d.panningModel = 'HRTF';
      p3d.distanceModel = 'inverse';
      p3d.rolloffFactor = 0; // gain handles distance falloff explicitly
      if ('positionX' in p3d) {
        p3d.positionX.value = sp.x;
        p3d.positionY.value = sp.y;
        p3d.positionZ.value = sp.z;
      } else if (typeof (p3d as any).setPosition === 'function') {
        (p3d as any).setPosition(sp.x, sp.y, sp.z);
      }
      panner = p3d;
    } catch {
      const pStereo = ctx.createStereoPanner();
      pStereo.pan.value = sp.pan;
      panner = pStereo;
    }

    if (filter) {
      g.connect(filter).connect(panner).connect(this.master);
    } else {
      g.connect(panner).connect(this.master);
    }

    this.voices++;
    setTimeout(() => {
      g.disconnect();
      filter?.disconnect();
      panner.disconnect();
      this.voices--;
    }, (duration + 0.2) * 1000);

    return g;
  }

  /** Long-lived input on the master bus (ambient beds); bypasses the voice budget. */
  masterInput(): AudioNode | null {
    return this.master;
  }

  noiseSource(): AudioBufferSourceNode | null {
    if (!this.ctx || !this.noise) return null;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    return s;
  }

  /** Attack/decay envelope on a gain param. */
  envelope(param: AudioParam, t0: number, attack: number, peak: number, decay: number): void {
    param.setValueAtTime(0.0001, t0);
    param.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    param.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  }
}
