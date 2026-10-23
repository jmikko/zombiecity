/**
 * View frame timing for the F2 readout: CPU time from the start of the view
 * update to the end of Pixi's render submission, and the tile rebuild cost
 * (exponential moving averages plus a decaying peak).
 */
export class FrameStats {
  private t0 = 0;
  private r0 = 0;
  private open = false;
  viewMs = 0;
  viewPeak = 0;
  rebuildMs = 0;
  rebuildPeak = 0;
  rebuilds = 0;

  beginFrame(): void {
    this.t0 = performance.now();
    this.open = true;
  }

  endFrame(): void {
    if (!this.open) return;
    this.open = false;
    const ms = performance.now() - this.t0;
    this.viewMs = this.viewMs * 0.92 + ms * 0.08;
    this.viewPeak = Math.max(ms, this.viewPeak * 0.995);
  }

  beginRebuild(): void {
    this.r0 = performance.now();
  }

  endRebuild(): void {
    const ms = performance.now() - this.r0;
    this.rebuilds++;
    this.rebuildMs = this.rebuildMs * 0.9 + ms * 0.1;
    this.rebuildPeak = Math.max(ms, this.rebuildPeak * 0.99);
  }

  line(): string {
    return `view ${this.viewMs.toFixed(2)} ms (peak ${this.viewPeak.toFixed(1)}) · rebuild ${this.rebuildMs.toFixed(2)} ms (peak ${this.rebuildPeak.toFixed(1)})`;
  }
}
