/**
 * Thin Web Audio wrapper: lazy context creation on the first user gesture
 * (browser autoplay rules), master gain + compressor, a shared white-noise
 * buffer, and short-lived voice chains (gain -> stereo panner -> master).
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
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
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

  /** A voice output node that auto-releases after `duration` seconds, or null if over budget. */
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
