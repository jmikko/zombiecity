import { BodyRegionId, type Wound, type WoundType } from '../../core/types';
import type { Rng } from '../../core/rng';

/** 12 anatomical regions, wounds, bleeding, treatments and functional penalties. */
export const REGION_ORDER: readonly BodyRegionId[] = [
  BodyRegionId.Head, BodyRegionId.Neck, BodyRegionId.TorsoUpper, BodyRegionId.TorsoLower,
  BodyRegionId.ArmLeft, BodyRegionId.HandLeft, BodyRegionId.ArmRight, BodyRegionId.HandRight,
  BodyRegionId.LegLeft, BodyRegionId.FootLeft, BodyRegionId.LegRight, BodyRegionId.FootRight,
];

export const REGION_NAMES: Record<BodyRegionId, string> = {
  HEAD: 'Head', NECK: 'Neck', TORSO_UPPER: 'Upper Torso', TORSO_LOWER: 'Lower Torso',
  ARM_L: 'Left Arm', HAND_L: 'Left Hand', ARM_R: 'Right Arm', HAND_R: 'Right Hand',
  LEG_L: 'Left Leg', FOOT_L: 'Left Foot', LEG_R: 'Right Leg', FOOT_R: 'Right Foot',
};

export interface RegionState { id: BodyRegionId; hp: number; wounds: Wound[]; }

export interface BodyHealth {
  health: number;             // 0..100 overall blood/health
  regions: RegionState[];     // REGION_ORDER
  zombieInfected: boolean;    // latched once an infectious wound is received
  painkillerTimer: number;    // game seconds of painkiller effect left
}

/** Per-type tuning. Bleed is health per SIM second; heal time in GAME seconds. */
export const WOUND_TABLE: Record<WoundType, { bleed: number; pain: number; heal: number; damage: number; infection: number }> = {
  SCRATCH:    { bleed: 0.04, pain: 10, heal: 4 * 3600,  damage: 3,  infection: 0.15 },
  LACERATION: { bleed: 0.18, pain: 20, heal: 10 * 3600, damage: 7,  infection: 0.25 },
  DEEP_WOUND: { bleed: 0.45, pain: 35, heal: 24 * 3600, damage: 12, infection: 0 },
  BITE:       { bleed: 0.3,  pain: 30, heal: 30 * 3600, damage: 12, infection: 0.95 },
  FRACTURE:   { bleed: 0,    pain: 50, heal: 72 * 3600, damage: 10, infection: 0 },
};

/** Neck lacerations bleed out a healthy survivor in under 60 seconds. */
export const NECK_LACERATION_BLEED = 1.75;
const SCRATCH_SELF_CLOT = 30 * 60;             // game seconds (30 real seconds)
const BANDAGE_DIRTY_AFTER = 2 * 3600;          // game seconds
/** An infected (septic, non-zombie) wound heals at 30 % speed and hurts more. */
export const INFECTED_HEAL_MULT = 0.3;
export const INFECTED_PAIN = 15;

export function createBody(): BodyHealth {
  return {
    health: 100,
    regions: REGION_ORDER.map((id) => ({ id, hp: 100, wounds: [] })),
    zombieInfected: false,
    painkillerTimer: 0,
  };
}

export function region(body: BodyHealth, id: BodyRegionId): RegionState {
  const r = body.regions.find((it) => it.id === id);
  if (!r) throw new Error(`Missing region ${id}`);
  return r;
}

export interface InflictOptions { infectious?: boolean; }

/** Create a wound, apply its immediate damage, and roll zombie infection. */
export function inflictWound(body: BodyHealth, id: BodyRegionId, type: WoundType, rng: Rng, opts: InflictOptions = {}): Wound {
  const t = WOUND_TABLE[type];
  const neckCut = id === BodyRegionId.Neck && (type === 'LACERATION' || type === 'DEEP_WOUND');
  const regionMult = id === BodyRegionId.Neck ? 3 : id === BodyRegionId.Head ? 1.5 : 1;
  const infects = opts.infectious === true && rng.chance(t.infection);
  const w: Wound = {
    type,
    bleedRate: neckCut ? NECK_LACERATION_BLEED : t.bleed * regionMult,
    pain: t.pain,
    isBandaged: false,
    bandageDirty: false,
    isDisinfected: false,
    isStitched: false,
    isSplinted: false,
    causesZombieInfection: infects,
    age: 0,
    bandageAge: 0,
    healRemaining: t.heal,
  };
  const r = region(body, id);
  r.wounds.push(w);
  r.hp = Math.max(0, r.hp - t.damage * 3);
  body.health = Math.max(0, body.health - t.damage);
  if (infects) body.zombieInfected = true;
  return w;
}

/** Current bleed of a wound after treatment. */
export function effectiveBleed(w: Wound): number {
  if (w.type === 'SCRATCH' && w.age > SCRATCH_SELF_CLOT) return 0;
  if (w.isStitched) return 0;
  if (!w.isBandaged) return w.bleedRate;
  const dirty = w.bandageDirty ? 2 : 1;
  switch (w.type) {
    case 'SCRATCH': return 0;
    case 'LACERATION': return w.bleedRate * 0.04 * dirty;
    case 'BITE': return w.bleedRate * 0.08 * dirty;
    case 'DEEP_WOUND': return w.bleedRate * 0.3 * dirty;
    case 'FRACTURE': return 0;
  }
}

export function totalBleed(body: BodyHealth): number {
  let b = 0;
  for (const r of body.regions) for (const w of r.wounds) b += effectiveBleed(w);
  return b;
}

/**
 * A wound that still needs treatment is bleeding: not bandaged, or a deep wound not yet stitched.
 * A properly bandaged laceration or bite still oozes a little (totalBleed drains it), but it no
 * longer blocks sleep, natural healing or the bleeding warnings — the player has done all they can.
 */
export function isBleeding(body: BodyHealth): boolean {
  for (const r of body.regions) {
    for (const w of r.wounds) if (effectiveBleed(w) > 0 && (!w.isBandaged || w.type === 'DEEP_WOUND')) return true;
  }
  return false;
}

function healRate(w: Wound): number {
  let rate = 1;
  if (w.isBandaged) rate *= w.bandageDirty ? 0.6 : 1.5;
  if (w.isDisinfected) rate *= 1.25;
  if (w.type === 'DEEP_WOUND' && !w.isStitched) rate *= 0.25;
  if (w.type === 'FRACTURE' && !w.isSplinted) rate *= 0.3;
  if (w.infected) rate *= INFECTED_HEAL_MULT;
  return rate;
}

export function woundPain(w: Wound): number {
  const t = WOUND_TABLE[w.type];
  const progress = w.healRemaining / t.heal;
  const treated = w.isBandaged || w.isSplinted || w.isStitched ? 0.6 : 1;
  return w.pain * treated * (0.4 + 0.6 * progress) + (w.infected ? INFECTED_PAIN : 0);
}

export function totalPain(body: BodyHealth): number {
  let p = 0;
  for (const r of body.regions) for (const w of r.wounds) p += woundPain(w);
  if (body.painkillerTimer > 0) p *= 0.4;
  return Math.min(100, p);
}

/** Advance bleeding (sim seconds) and healing (game seconds); `healMult` scales wound healing (nutrition). */
export function updateBody(body: BodyHealth, dtSim: number, dtGame: number, healMult = 1): void {
  body.health = Math.max(0, body.health - totalBleed(body) * dtSim);
  if (body.painkillerTimer > 0) body.painkillerTimer = Math.max(0, body.painkillerTimer - dtGame);
  for (const r of body.regions) {
    for (let i = r.wounds.length - 1; i >= 0; i--) {
      const w = r.wounds[i] as Wound;
      w.age += dtGame;
      if (w.isBandaged) {
        w.bandageAge += dtGame;
        if (w.bandageAge > BANDAGE_DIRTY_AFTER) w.bandageDirty = true;
      }
      w.healRemaining -= dtGame * healRate(w) * healMult;
      if (w.healRemaining <= 0) r.wounds.splice(i, 1);
    }
    if (r.wounds.length === 0 && r.hp < 100) r.hp = Math.min(100, r.hp + dtGame * 0.01);
  }
}

/** Heal overall health slowly when not bleeding and fed (sim seconds). */
export function regenerateHealth(body: BodyHealth, dtSim: number, wellFed: boolean): void {
  if (!wellFed || isBleeding(body)) return;
  body.health = Math.min(100, body.health + 0.02 * dtSim);
}

export type MedicalAction = 'BANDAGE' | 'DIRTY_BANDAGE' | 'DISINFECT' | 'STITCH' | 'SPLINT' | 'REMOVE_BANDAGE';

/** Bandage every wound in a region. Returns false when there is nothing to bandage. */
export function applyBandage(body: BodyHealth, id: BodyRegionId, dirty = false): boolean {
  const r = region(body, id);
  const targets = r.wounds.filter((w) => w.type !== 'FRACTURE');
  if (targets.length === 0) return false;
  for (const w of targets) {
    w.isBandaged = true;
    w.bandageDirty = dirty;
    w.bandageAge = 0;
  }
  return true;
}

export function removeBandage(body: BodyHealth, id: BodyRegionId): boolean {
  const r = region(body, id);
  let any = false;
  for (const w of r.wounds) if (w.isBandaged) { w.isBandaged = false; w.bandageDirty = false; any = true; }
  return any;
}

export function disinfect(body: BodyHealth, id: BodyRegionId): boolean {
  const r = region(body, id);
  const targets = r.wounds.filter((w) => w.type !== 'FRACTURE' && !w.isDisinfected);
  for (const w of targets) w.isDisinfected = true;
  return targets.length > 0;
}

export function stitch(body: BodyHealth, id: BodyRegionId): boolean {
  const r = region(body, id);
  const w = r.wounds.find((it) => (it.type === 'DEEP_WOUND' || it.type === 'LACERATION') && !it.isStitched);
  if (!w) return false;
  w.isStitched = true;
  w.pain += 5;
  return true;
}

export function applySplint(body: BodyHealth, id: BodyRegionId): boolean {
  const r = region(body, id);
  const w = r.wounds.find((it) => it.type === 'FRACTURE' && !it.isSplinted);
  if (!w) return false;
  w.isSplinted = true;
  return true;
}

export { injuredArms, meleeSpeedMult, aimScatterMult, moveSpeedMult, canSprint } from './body_penalties';
