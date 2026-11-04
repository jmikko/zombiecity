/**
 * Pure: what a body's state looks like (no Pixi). Leg wounds -> limp, pain or
 * sickness -> hunch, cold -> shiver, bandaged regions -> a bitmask of visible
 * bandages; zombie hp -> a progressive damage level for blood overlays.
 */

export interface WoundLike { type: string; isBandaged: boolean; isSplinted: boolean; }
export interface RegionLike { id: string; wounds: readonly WoundLike[]; }
export interface VitalsLike { pain: number; sickness: number; cold: number; }

/** Bandage overlay groups (one bit each). */
export const BANDAGE = { HEAD: 1, NECK: 2, TORSO: 4, ARM_L: 8, ARM_R: 16, LEG_L: 32, LEG_R: 64 } as const;

const GROUP: Readonly<Record<string, number>> = {
  HEAD: BANDAGE.HEAD, NECK: BANDAGE.NECK, TORSO_UPPER: BANDAGE.TORSO, TORSO_LOWER: BANDAGE.TORSO,
  ARM_L: BANDAGE.ARM_L, HAND_L: BANDAGE.ARM_L, ARM_R: BANDAGE.ARM_R, HAND_R: BANDAGE.ARM_R,
  LEG_L: BANDAGE.LEG_L, FOOT_L: BANDAGE.LEG_L, LEG_R: BANDAGE.LEG_R, FOOT_R: BANDAGE.LEG_R,
};

export interface InjuryLook {
  /** 0..1 how badly the worse leg is hurt. */
  limp: number;
  /** -1 = left leg, 1 = right leg, 0 = no limp. */
  limpSide: number;
  /** 0..1 stooped posture from pain or sickness. */
  hunch: number;
  /** 0..1 shivering from cold. */
  shiver: number;
  bandages: number;
}

export const NO_INJURY: InjuryLook = { limp: 0, limpSide: 0, hunch: 0, shiver: 0, bandages: 0 };

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** How much one wound hampers walking (an unsplinted fracture is the worst). */
export function woundLimp(w: WoundLike): number {
  switch (w.type) {
    case 'FRACTURE': return w.isSplinted ? 0.55 : 1;
    case 'DEEP_WOUND': return w.isBandaged ? 0.4 : 0.6;
    case 'BITE': return w.isBandaged ? 0.35 : 0.5;
    case 'LACERATION': return w.isBandaged ? 0.25 : 0.4;
    case 'SCRATCH': return 0.12;
    default: return 0;
  }
}

export function injuryLook(regions: readonly RegionLike[], v: VitalsLike): InjuryLook {
  let left = 0;
  let right = 0;
  let bandages = 0;
  for (const r of regions) {
    const g = GROUP[r.id] ?? 0;
    for (const w of r.wounds) {
      if (w.isBandaged || w.isSplinted) bandages |= g;
      if (g === BANDAGE.LEG_L) left += woundLimp(w);
      else if (g === BANDAGE.LEG_R) right += woundLimp(w);
    }
  }
  const worst = clamp01(Math.max(left, right));
  const limping = worst >= 0.1;
  return {
    limp: limping ? worst : 0,
    limpSide: limping ? (left >= right ? -1 : 1) : 0,
    hunch: clamp01(Math.max((v.pain - 45) / 45, (v.sickness - 50) / 40)),
    shiver: clamp01((v.cold - 55) / 35),
    bandages,
  };
}

/** 0 = fresh, 3 = shot to pieces (and every corpse). */
export function zombieDamageLevel(hp: number, maxHp: number): number {
  if (maxHp <= 0 || hp <= 0) return 3;
  const f = hp / maxHp;
  return f > 0.8 ? 0 : f > 0.55 ? 1 : f > 0.3 ? 2 : 3;
}
