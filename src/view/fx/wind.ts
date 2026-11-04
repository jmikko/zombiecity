import { mix32, tileHash } from '../art/variants';

/**
 * Pure wind rules (no Pixi): gust strength from the weather, per-plant sway
 * (a shear angle with its phase from the tile hash) and autumn leaves blown
 * off broadleaf crowns.
 */

/** 0..1 wind: a light breeze always, stronger in rain, strongest in a storm. */
export function windStrength(rain: number, storm: boolean): number {
  return Math.min(1, 0.18 + 0.5 * Math.max(0, rain) + (storm ? 0.35 : 0));
}

/** Slow gusting multiplier 0.6..1.25 over real seconds. */
export function gust(t: number): number {
  return 0.925 + 0.22 * Math.sin(t * 0.37) + 0.105 * Math.sin(t * 0.91 + 1.7);
}

/** Stable per-plant phase from its screen position (unique per tile). */
export function swayHash(sx: number, sy: number): number {
  return mix32(tileHash(Math.round(sx), Math.round(sy)) + 0x51a7);
}

/**
 * Shear angle (radians) for a tree (kind 0) or bush (kind 1): trees sway slowly and
 * further, bushes flutter. Max ~0.06 rad for a tree in a storm.
 */
export function swayAngle(hash: number, t: number, wind: number, kind: number): number {
  const ph = ((hash % 1024) / 1024) * Math.PI * 2;
  const speed = (kind === 0 ? 1.1 : 2.3) * (0.85 + ((hash >>> 10) % 32) / 100);
  const amp = (kind === 0 ? 0.045 : 0.03) * wind * gust(t + ph);
  // Leaning downwind (screen left, like the rain) plus a to-and-fro around it.
  return amp * (0.55 * Math.sin(t * speed + ph) + 0.25 * Math.sin(t * speed * 2.7 + ph * 1.9) - 0.3);
}

/** Half-season phases with falling leaves (art/flora: 0 early autumn, 1 autumn, 2 late autumn). */
export function leafRate(phase: number, wind: number): number {
  const base = phase === 1 ? 1 : phase === 0 ? 0.3 : phase === 2 ? 0.25 : 0;
  return base * (0.4 + wind * 1.6);
}

export const LEAF_COLORS: readonly number[] = [0xc8642a, 0xd88e2e, 0xa8432a, 0xe0b040, 0x9a5a2a, 0xb83a22];
export const MAX_LEAVES = 90;

export interface Leaf {
  x: number; y: number; z: number;
  vx: number; vy: number;
  /** Screen y where it lands. */
  ground: number;
  rot: number; spin: number;
  age: number; life: number;
  color: number;
  landed: boolean;
}

/** Leaves flutter down with a downwind drift, land, then fade. Screen px / s. */
export function stepLeaves(leaves: Leaf[], dt: number, wind: number, t: number): void {
  for (let i = leaves.length - 1; i >= 0; i--) {
    const l = leaves[i]!;
    l.age += dt;
    if (!l.landed) {
      const flutter = Math.sin(t * 5 + l.spin * 3);
      l.x += (l.vx - wind * 26 + flutter * 9) * dt;
      l.y += (l.vy + Math.abs(flutter) * 6) * dt;
      l.rot += l.spin * dt * (1 + wind);
      if (l.y >= l.ground) { l.y = l.ground; l.landed = true; l.age = Math.max(l.age, l.life - 1.6); }
    }
    if (l.age >= l.life) leaves.splice(i, 1);
  }
}

/** Leaf alpha: full while falling, fading out over its last 1.6 s. */
export function leafAlpha(l: Leaf): number {
  return Math.max(0, Math.min(1, (l.life - l.age) / 1.6));
}
