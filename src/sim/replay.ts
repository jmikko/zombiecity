import type { NewGameOptions } from './spawn';
import { createGameState } from './spawn';
import { Simulation } from './sim_loop';
import { deserializeGameState, hashState } from './save_load';
import { emptyIntent, type PlayerIntent } from './intent';

/**
 * Input replays: the sim is deterministic, so a starting point plus every tick's PlayerIntent
 * reproduces a run exactly. Frames store only the fields that changed since the previous tick,
 * run-length encoded, which keeps an hour of play in a few MB.
 */
export type ReplayBase = { kind: 'new'; options: NewGameOptions } | { kind: 'save'; json: string };

export interface Replay {
  format: 1;
  base: ReplayBase;
  /** [repeat count, changed intent fields]; `{}` repeats the previous intent. */
  frames: [number, Partial<PlayerIntent>][];
  /** hashState after the last frame, when known: playback checks it. */
  endHash?: string;
}

/** Stop recording after this many ticks (≈ 3 real hours) so memory stays bounded. */
export const REPLAY_MAX_TICKS = 60 * 60 * 60 * 3;

export class ReplayRecorder {
  private replay: Replay;
  private prevText: Record<string, string> = textOf(emptyIntent());
  ticks = 0;

  constructor(base: ReplayBase) {
    this.replay = { format: 1, base, frames: [] };
  }

  get full(): boolean { return this.ticks >= REPLAY_MAX_TICKS; }

  /** Call with the intent BEFORE sim.step consumes it. */
  record(intent: PlayerIntent): void {
    if (this.full) return;
    this.ticks++;
    const text = textOf(intent);
    const delta: Partial<PlayerIntent> = {};
    let changed = false;
    for (const k of Object.keys(text) as (keyof PlayerIntent)[]) {
      if (text[k] !== this.prevText[k]) { (delta as Record<string, unknown>)[k] = JSON.parse(text[k]!); changed = true; }
    }
    // Commands apply once: a repeated non-empty command list is a new frame, never a repeat.
    if (intent.commands.length > 0 && !('commands' in delta)) { delta.commands = JSON.parse(text.commands!); changed = true; }
    this.prevText = text;
    const last = this.replay.frames[this.replay.frames.length - 1];
    if (!changed && last && Object.keys(last[1]).length === 0) last[0]++;
    else if (!changed) this.replay.frames.push([1, {}]);
    else this.replay.frames.push([1, delta]);
  }

  finish(endHash?: string): Replay {
    return { ...this.replay, frames: this.replay.frames.map(([n, d]) => [n, d]), endHash };
  }
}

function textOf(intent: PlayerIntent): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(intent)) out[k] = JSON.stringify(v ?? null);
  return out;
}

export function replayStart(base: ReplayBase): Simulation {
  return new Simulation(base.kind === 'new' ? createGameState(base.options) : deserializeGameState(base.json));
}

/** Re-runs a replay headlessly. `onTick` may stop playback early by returning false. */
export function playReplay(replay: Replay, onTick?: (sim: Simulation, tick: number) => boolean | void): { sim: Simulation; ticks: number; hashOk: boolean | null } {
  const sim = replayStart(replay.base);
  let cur = emptyIntent();
  let tick = 0;
  for (const [count, delta] of replay.frames) {
    cur = { ...cur, ...(delta as PlayerIntent), commands: delta.commands ?? [] };
    for (let i = 0; i < count; i++) {
      // Commands ride on the first tick of a frame only.
      sim.step(i === 0 ? cloneIntent(cur) : { ...cloneIntent(cur), commands: [] });
      tick++;
      if (onTick?.(sim, tick) === false) return { sim, ticks: tick, hashOk: null };
    }
  }
  return { sim, ticks: tick, hashOk: replay.endHash ? hashState(sim.state) === replay.endHash : null };
}

function cloneIntent(i: PlayerIntent): PlayerIntent {
  return JSON.parse(JSON.stringify(i)) as PlayerIntent;
}
