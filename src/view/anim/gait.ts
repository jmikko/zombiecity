import type { AnimalType } from '../../data/animals_registry';

/**
 * PURE: animal gaits. Deer and dogs trot (diagonal leg pairs swing together), rabbits and crows
 * hop. The cycle advances with the distance actually moved, so feet never slide over the ground,
 * and the swing fades in and out as the animal starts and stops.
 */

export type GaitKind = 'TROT' | 'HOP';
export interface GaitDef { kind: GaitKind; /** tiles covered by one full cycle */ stride: number; }

export const GAITS: Record<AnimalType, GaitDef> = {
  DEER: { kind: 'TROT', stride: 1.5 },
  RABBIT: { kind: 'HOP', stride: 0.9 },
  FERAL_DOG: { kind: 'TROT', stride: 0.85 },
  CROW: { kind: 'HOP', stride: 0.35 },
};

/** Per-animal view state. */
export interface GaitTrack {
  x: number;
  y: number;
  /** 0..1 position in the cycle. */
  phase: number;
  /** 0 = standing, 1 = full stride. */
  amp: number;
  /** Smoothed ground speed (tiles / s). */
  speed: number;
}

export function newGaitTrack(x: number, y: number): GaitTrack {
  return { x, y, phase: 0, amp: 0, speed: 0 };
}

const TELEPORT = 2;          // tiles in one frame: a jump (spawn, save load), not a step
const FULL_STRIDE_SPEED = 0.6;

/** Advances the cycle by the distance moved since the last frame (`dt` real seconds). */
export function stepGait(t: GaitTrack, x: number, y: number, dt: number, def: GaitDef): void {
  const moved = Math.hypot(x - t.x, y - t.y);
  t.x = x;
  t.y = y;
  if (moved > TELEPORT) { t.amp = 0; t.speed = 0; return; }
  t.phase = (t.phase + moved / def.stride) % 1;
  if (dt <= 0) return;
  t.speed += (moved / dt - t.speed) * Math.min(1, dt * 10);
  const target = Math.min(1, t.speed / FULL_STRIDE_SPEED);
  t.amp += (target - t.amp) * Math.min(1, dt * 12);
  if (t.amp < 0.01) t.amp = 0;
}

/** One leg: `swing` −1..1 (back..forward, times the reach), `lift` 0..1 (foot off the ground). */
export interface LegPose { swing: number; lift: number; }

export interface GaitPose {
  legs: LegPose[];
  /** Body lift in units of leg length. */
  bob: number;
  /** Tail sway −1..1. */
  tail: number;
}

const TAU = Math.PI * 2;
/** Leg order: hind far, hind near, front near, front far — diagonals share a phase. */
const TROT_OFFSET = [0, 0.5, 0, 0.5];

export function gaitPose(def: GaitDef, t: GaitTrack): GaitPose {
  const a = t.amp;
  const p = t.phase;
  if (def.kind === 'HOP') {
    const air = Math.max(0, Math.sin(TAU * p));
    const reach = Math.cos(TAU * p) * a;
    return {
      legs: [0, 1, 2, 3].map((i) => ({ swing: i < 2 ? -reach : reach, lift: air * a * 0.6 })),
      bob: air * a,
      tail: 0,
    };
  }
  return {
    legs: TROT_OFFSET.map((o) => {
      const q = TAU * (p + o);
      return { swing: Math.sin(q) * a, lift: Math.max(0, Math.cos(q)) * a };
    }),
    bob: (0.5 - 0.5 * Math.cos(2 * TAU * p)) * a * 0.12,
    tail: Math.sin(TAU * p) * a,
  };
}
