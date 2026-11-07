/**
 * PURE hit reactions for the view (no Pixi): when an actor is struck it is
 * knocked a few pixels away from the blow and flashes briefly, easing back
 * over a quarter second. Driven by MELEE_HIT / SHOT_HIT / STOMP events.
 */
export const HIT_DURATION = 0.28;
const FLASH_DURATION = 0.12;
const MAX_PUSH_PX = 9;

interface Hit { dx: number; dy: number; strength: number; age: number; }

export interface HitPose { x: number; y: number; flash: number; }

/** Knock-back distance 0..1 over the reaction: snaps out fast, eases back. */
export function knockCurve(age: number): number {
  if (age <= 0 || age >= HIT_DURATION) return 0;
  const peak = 0.05;
  if (age < peak) return age / peak;
  const k = (age - peak) / (HIT_DURATION - peak);
  return (1 - k) * (1 - k);
}

export class HitReactions {
  private hits = new Map<number, Hit>();
  private readonly none: HitPose = { x: 0, y: 0, flash: 0 };
  private readonly out: HitPose = { x: 0, y: 0, flash: 0 };

  /** Actor `id` was hit from screen direction (dx, dy) (any length) with strength 0..1. */
  hit(id: number, dx: number, dy: number, strength: number): void {
    const d = Math.hypot(dx, dy) || 1;
    this.hits.set(id, { dx: dx / d, dy: dy / d, strength: Math.max(0.2, Math.min(1, strength)), age: 0 });
  }

  step(dt: number): void {
    for (const [id, h] of this.hits) {
      h.age += dt;
      if (h.age >= HIT_DURATION) this.hits.delete(id);
    }
  }

  /** Current screen offset (px) and flash 0..1 for an actor; a shared object, read it before the next call. */
  pose(id: number): HitPose {
    const h = this.hits.get(id);
    if (!h) return this.none;
    const k = knockCurve(h.age) * MAX_PUSH_PX * h.strength;
    this.out.x = h.dx * k;
    this.out.y = h.dy * k;
    this.out.flash = h.age < FLASH_DURATION ? (1 - h.age / FLASH_DURATION) * h.strength : 0;
    return this.out;
  }

  get size(): number {
    return this.hits.size;
  }
}
