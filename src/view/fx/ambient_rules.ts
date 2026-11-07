/**
 * Pure rules for ambient atmosphere (no Pixi): flies over rotting corpses,
 * dust motes drifting in sunbeams, dawn mist over water and how strongly a
 * window's sunbeam shows. Everything is a function of time and a seed, so the
 * view needs no per-particle state.
 */
export type CorpseStageName = 'FRESH' | 'BLOATED' | 'ROTTING' | 'SKELETON';

/** Flies buzzing over a corpse: none while fresh or bare bones, a cloud once it bloats and rots. */
export function fliesFor(stage: CorpseStageName): number {
  return stage === 'BLOATED' ? 3 : stage === 'ROTTING' ? 5 : 0;
}

/** Offset of fly `i` around its corpse at time t: tiles (dx, dy) and height px. Fast, jittery loops. */
export function flyOffset(t: number, seed: number, i: number): { dx: number; dy: number; h: number } {
  const s = seed * 0.37 + i * 2.39;
  const a = 3.1 + (i % 3) * 0.9, b = 4.3 + (i % 2) * 1.3;
  return {
    dx: 0.32 * Math.sin(t * a + s) + 0.06 * Math.sin(t * 17 + s * 3),
    dy: 0.22 * Math.cos(t * b + s * 1.7) + 0.05 * Math.cos(t * 19 + s),
    h: 9 + 6 * Math.sin(t * 2.3 + s * 0.5) + 2 * Math.sin(t * 23 + s),
  };
}

/** A dust mote's slow drift inside a sunbeam: tile offsets in 0..1 and height px; alpha twinkles 0..1. */
export function moteOffset(t: number, seed: number, i: number): { u: number; v: number; h: number; a: number } {
  const s = seed * 0.71 + i * 1.93;
  const rise = ((t * 0.035 + s * 0.13) % 1 + 1) % 1;
  return {
    u: 0.5 + 0.34 * Math.sin(t * 0.21 + s),
    v: 0.5 + 0.34 * Math.cos(t * 0.17 + s * 1.3),
    h: 6 + rise * 46,
    a: Math.max(0, Math.sin(t * 0.9 + s * 2.1)) * Math.sin(rise * Math.PI),
  };
}

/** Low mist over open water around dawn (strongest ~06:00, gone by 09:30), thicker in the cold. */
export function mistAlpha(hour: number, tempC: number): number {
  const d = Math.abs(hour - 6);
  const dawn = d > 3.5 ? 0 : 0.5 + 0.5 * Math.cos((d / 3.5) * Math.PI);
  const cold = tempC < 4 ? 1.2 : tempC > 18 ? 0.5 : 1;
  return Math.min(0.6, 0.42 * dawn * cold);
}

/** Visible strength of a window's sunbeam from the floor's pool strength and the sun's shadow alpha. */
export function shaftAlpha(pool: number, sunAlpha: number): number {
  return Math.min(0.32, pool * (sunAlpha / 0.32) * 0.26);
}

/** Water ripple shimmer 0..1 for a tile: a slow swell with a little chop. */
export function shimmer(t: number, seed: number): number {
  return 0.5 + 0.35 * Math.sin(t * 0.8 + seed * 1.37) + 0.15 * Math.sin(t * 2.3 + seed * 0.61);
}

/** Sun / moon glint on water: mostly 0 with brief sharp sparkles. */
export function glintAlpha(t: number, seed: number): number {
  return Math.max(0, Math.sin(t * 1.7 + seed * 2.11)) ** 8;
}

/** Shore foam lapping: 0.35..1 pulse travelling along the shore. */
export function foamPulse(t: number, x: number, y: number): number {
  return 0.675 + 0.325 * Math.sin(t * 1.2 - (x + y) * 0.45);
}
