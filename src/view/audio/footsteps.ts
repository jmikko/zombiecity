import { FloorMat } from '../../data/materials';

/**
 * Pure footstep rules (no Web Audio): floor material -> surface, surface + gait ->
 * a synth recipe as plain data (filtered noise bursts and an optional thump).
 * Synthesised by audio/footstep_sfx.ts.
 */
export type Surface = 'wood' | 'tile' | 'carpet' | 'grass' | 'dirt' | 'gravel' | 'snow' | 'water' | 'metal';
export type Gait = 'soft' | 'walk' | 'heavy';

export const SURFACES: readonly Surface[] = ['wood', 'tile', 'carpet', 'grass', 'dirt', 'gravel', 'snow', 'water', 'metal'];

/** Surface of a floor material (snow cover and puddles override it, see `surfaceFor`). */
export function floorSurface(floorId: number): Surface {
  switch (floorId) {
    case FloorMat.WOOD: case FloorMat.STAIRS: return 'wood';
    case FloorMat.TILE: case FloorMat.LINOLEUM: return 'tile';
    case FloorMat.CARPET: return 'carpet';
    case FloorMat.GRASS: case FloorMat.FIELD: return 'grass';
    case FloorMat.DIRT: case FloorMat.FOREST: case FloorMat.PLOWED: case FloorMat.SAND: case FloorMat.ASH: case FloorMat.SCORCHED: return 'dirt';
    case FloorMat.WATER: return 'water';
    case FloorMat.BRIDGE: case FloorMat.HELIPAD: return 'metal';
    default: return 'gravel'; // asphalt, road lines, sidewalk, concrete, gravel, roofs
  }
}

/** Snow underfoot beats the floor; a puddle beats both (it lies on top). */
export function surfaceFor(floorId: number, ctx: { snow: boolean; puddle: boolean }): Surface {
  if (ctx.puddle) return 'water';
  if (ctx.snow && floorId !== FloorMat.WATER) return 'snow';
  return floorSurface(floorId);
}

export function gaitOf(name: string): Gait {
  return name === 'stepSoft' ? 'soft' : name === 'stepHeavy' ? 'heavy' : 'walk';
}

export interface NoiseLayer { delay: number; dur: number; filter: 'lowpass' | 'bandpass' | 'highpass'; freq: number; q: number; peak: number; attack: number; }
export interface Thump { delay: number; dur: number; f0: number; f1: number; peak: number; }
export interface StepRecipe { noise: NoiseLayer[]; thump: Thump | null; }

const n = (delay: number, dur: number, filter: NoiseLayer['filter'], freq: number, q: number, peak: number, attack = 0.004): NoiseLayer => ({ delay, dur, filter, freq, q, peak, attack });

const BASE: Record<Surface, StepRecipe> = {
  // Hollow knock of boards plus a little creak.
  wood: { noise: [n(0, 0.05, 'bandpass', 900, 1.4, 0.45)], thump: { delay: 0, dur: 0.07, f0: 150, f1: 90, peak: 0.45 } },
  // Hard heel click.
  tile: { noise: [n(0, 0.035, 'highpass', 2600, 0.9, 0.5, 0.001), n(0.01, 0.05, 'bandpass', 1300, 1.2, 0.25)], thump: { delay: 0, dur: 0.04, f0: 220, f1: 140, peak: 0.2 } },
  // Muffled, soft.
  carpet: { noise: [n(0, 0.07, 'lowpass', 380, 0.7, 0.28, 0.008)], thump: { delay: 0, dur: 0.05, f0: 90, f1: 60, peak: 0.15 } },
  // Brushing swish.
  grass: { noise: [n(0, 0.09, 'bandpass', 2200, 0.8, 0.22, 0.012), n(0, 0.05, 'lowpass', 500, 0.7, 0.2)], thump: null },
  // Dull scuff.
  dirt: { noise: [n(0, 0.08, 'lowpass', 650, 0.8, 0.42, 0.006)], thump: { delay: 0, dur: 0.05, f0: 100, f1: 60, peak: 0.12 } },
  // Gritty crunch on hard ground (asphalt, concrete, gravel).
  gravel: { noise: [n(0, 0.07, 'bandpass', 1700, 0.9, 0.38, 0.002), n(0.02, 0.06, 'highpass', 3200, 0.7, 0.16)], thump: null },
  // Compressing crunch, slower attack, longer.
  snow: { noise: [n(0, 0.14, 'bandpass', 1100, 1.6, 0.36, 0.03), n(0.03, 0.1, 'highpass', 2800, 0.8, 0.12, 0.02)], thump: null },
  // Splash: wide noise burst with a low plop.
  water: { noise: [n(0, 0.18, 'bandpass', 1400, 0.5, 0.42, 0.006), n(0.05, 0.16, 'highpass', 3600, 0.6, 0.16, 0.01)], thump: { delay: 0, dur: 0.08, f0: 260, f1: 110, peak: 0.18 } },
  // Ringing clang of plate / deck.
  metal: { noise: [n(0, 0.03, 'highpass', 2400, 1, 0.3, 0.001)], thump: { delay: 0, dur: 0.16, f0: 420, f1: 360, peak: 0.28 } },
};

const GAIT_GAIN: Record<Gait, number> = { soft: 0.5, walk: 1, heavy: 1.5 };

/** Recipe for a step: the surface base scaled by gait (sprinting is louder and slightly longer). */
export function stepRecipe(surface: Surface, gait: Gait): StepRecipe {
  const b = BASE[surface];
  const k = GAIT_GAIN[gait];
  const len = gait === 'heavy' ? 1.15 : gait === 'soft' ? 0.85 : 1;
  return {
    noise: b.noise.map((l) => ({ ...l, dur: l.dur * len, peak: l.peak * k })),
    thump: b.thump ? { ...b.thump, dur: b.thump.dur * len, peak: b.thump.peak * k } : null,
  };
}

/** Seconds until the recipe's last layer ends. */
export function recipeDuration(r: StepRecipe): number {
  let d = 0;
  for (const l of r.noise) d = Math.max(d, l.delay + l.attack + l.dur);
  if (r.thump) d = Math.max(d, r.thump.delay + r.thump.dur);
  return d + 0.05;
}

/** Zombie footfalls the view makes up (the sim emits none): stride in tiles and loudness by type. */
export function zombieStepStride(type: string): number {
  return type === 'CRAWLER' ? 0.7 : type === 'BRUTE' ? 1.1 : 0.9;
}

export function zombieGait(type: string, speed: number): Gait {
  if (type === 'CRAWLER') return 'soft';
  return type === 'BRUTE' || speed > 2.4 ? 'heavy' : 'walk';
}
