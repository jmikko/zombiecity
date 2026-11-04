import { mixColor } from './looks';
import { BANDAGE } from './injury';
import type { BodyOffset, PoseId } from './pose';

/**
 * PURE: how infection and illness show on a living human (no Pixi, never writes
 * sim state). Zombie infection drains colour from the skin (pale -> ashen -> a
 * green-grey cast), rings the eyes, spreads dark veins from the infectious wound
 * and ends in bloodshot eyes and a twitchy stagger. Food sickness turns the skin
 * greenish (with an occasional retch), septic wounds flush the cheeks and sweat,
 * cold tints lips and skin blue, exhaustion slumps the body. Skin colour is
 * blended from the person's own tone so every skin tone stays itself.
 */

export interface IllWound { causesZombieInfection: boolean; infected?: boolean; }
export interface IllRegion { id: string; wounds: readonly IllWound[]; }
export interface IllBody { zombieInfected: boolean; regions: readonly IllRegion[]; }
export interface IllVitals { zombieInfection: number; sickness: number; cold: number; fatigue: number; }

export interface IllnessLook {
  /** Zombie infection stage: 0 none, 1 incubating, 2 pale, 3 ashen fever, 4 turning. */
  stage: number;
  /** 0..1 how far the skin is drained toward an ashen grey of its own brightness. */
  pallor: number;
  /** Sickly cast colour (weighted mix of green-grey / bile green / cold blue). */
  cast: number;
  /** 0..MAX_CAST how strongly the cast colours the skin. */
  castAmount: number;
  /** Dark rings under the eyes 0..2. */
  rings: number;
  bloodshot: boolean;
  /** Sweat sheen 0..2. */
  sweat: number;
  /** Fever-flushed cheeks 0..2. */
  flush: number;
  blueLips: boolean;
  /** BANDAGE-group bitmask of regions where infected veins show. */
  veins: number;
  /** 0..3 how far the veins have spread. */
  veinLevel: number;
  /** 0..1 last-stage twitch / stagger. */
  twitch: number;
  /** 0..1 occasional retching from food sickness. */
  retch: number;
  /** 0..1 exhausted droop. */
  slump: number;
}

/** Infection thresholds (vitals.zombieInfection) for stages 2, 3 and 4 (stage 4 is strictly above). */
export const STAGE_PALE = 25;
export const STAGE_FEVER = 50;
export const STAGE_TURNING = 75;
/** Veins show from this infection on. */
export const VEIN_FROM = 15;
export const MAX_CAST = 0.42;

export const TURNING_CAST = 0x8a9a7e;
export const BILE_CAST = 0x9cb062;
export const COLD_CAST = 0x8496c8;

export const NO_ILLNESS: Readonly<IllnessLook> = Object.freeze(blankIllness());

export function blankIllness(): IllnessLook {
  return {
    stage: 0, pallor: 0, cast: 0, castAmount: 0, rings: 0, bloodshot: false, sweat: 0, flush: 0,
    blueLips: false, veins: 0, veinLevel: 0, twitch: 0, retch: 0, slump: 0,
  };
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

const GROUP: Readonly<Record<string, number>> = {
  HEAD: BANDAGE.HEAD, NECK: BANDAGE.NECK, TORSO_UPPER: BANDAGE.TORSO, TORSO_LOWER: BANDAGE.TORSO,
  ARM_L: BANDAGE.ARM_L, HAND_L: BANDAGE.ARM_L, ARM_R: BANDAGE.ARM_R, HAND_R: BANDAGE.ARM_R,
  LEG_L: BANDAGE.LEG_L, FOOT_L: BANDAGE.LEG_L, LEG_R: BANDAGE.LEG_R, FOOT_R: BANDAGE.LEG_R,
};

export function infectionStage(infection: number): number {
  if (infection <= 0) return 0;
  if (infection > STAGE_TURNING) return 4;
  if (infection >= STAGE_FEVER) return 3;
  if (infection >= STAGE_PALE) return 2;
  return 1;
}

/**
 * Body + vitals -> look. Writes into `out` (reused per actor, so no per-frame
 * allocation) and returns it; only reads its inputs.
 */
export function illnessLook(body: IllBody, v: IllVitals, out: IllnessLook = blankIllness()): IllnessLook {
  const inf = body.zombieInfected ? Math.max(0, Math.min(100, v.zombieInfection)) : 0;
  let veins = 0;
  let septic = 0;
  for (const r of body.regions) {
    for (const w of r.wounds) {
      if (w.causesZombieInfection) veins |= GROUP[r.id] ?? 0;
      if (w.infected) septic++;
    }
  }
  const stage = infectionStage(inf);
  out.stage = stage;
  // Pallor: infection dominates; sickness and cold drain a little colour too.
  out.pallor = Math.max(clamp01(inf / 85) * 0.8, clamp01((v.sickness - 25) / 60) * 0.35, clamp01((v.cold - 40) / 50) * 0.3);
  const wTurn = clamp01((inf - STAGE_FEVER) / (100 - STAGE_FEVER)) * MAX_CAST;
  const wBile = clamp01((v.sickness - 30) / 50) * 0.3;
  const wCold = clamp01((v.cold - 45) / 45) * 0.3;
  const total = wTurn + wBile + wCold;
  if (total > 0) {
    // Weighted colour average of the active casts.
    let col = mixColor(TURNING_CAST, BILE_CAST, wBile / Math.max(1e-6, wTurn + wBile));
    col = mixColor(col, COLD_CAST, wCold / total);
    out.cast = col;
    out.castAmount = Math.min(MAX_CAST, total);
  } else {
    out.cast = 0;
    out.castAmount = 0;
  }
  out.rings = Math.max(inf >= STAGE_FEVER ? 2 : inf >= 10 ? 1 : 0, v.fatigue > 80 ? 1 : 0);
  out.bloodshot = inf > STAGE_TURNING;
  out.sweat = Math.max(inf >= 65 ? 2 : inf >= 40 ? 1 : 0, Math.min(2, septic));
  out.flush = Math.min(2, septic);
  out.blueLips = v.cold >= 45;
  out.veinLevel = inf > STAGE_TURNING ? 3 : inf >= 45 ? 2 : inf >= VEIN_FROM ? 1 : 0;
  // Healed bite (or the last stage): the veins creep up the neck instead.
  if (out.veinLevel > 0 && (veins === 0 || stage === 4)) veins |= BANDAGE.NECK;
  out.veins = out.veinLevel > 0 ? veins : 0;
  out.twitch = inf > STAGE_TURNING ? 0.4 + 0.6 * clamp01((inf - STAGE_TURNING) / (100 - STAGE_TURNING)) : 0;
  out.retch = v.sickness > 50 ? 0.4 + 0.6 * clamp01((v.sickness - 50) / 40) : 0;
  out.slump = v.fatigue > 80 ? 0.3 + 0.7 * clamp01((v.fatigue - 80) / 20) : 0;
  return out;
}

export function isHealthyLook(il: IllnessLook): boolean {
  return il.pallor === 0 && il.castAmount === 0 && faceCode(il) === 0 && veinCode(il) === 0 && il.twitch === 0 && il.retch === 0 && il.slump === 0;
}

/** The HUD portrait's caption (`face.<id>`): the most telling sign wins. */
export type FaceLabel = 'healthy' | 'unwell' | 'pale' | 'ashen' | 'turning' | 'feverish' | 'nauseous' | 'cold' | 'tired';

export function faceLabel(il: IllnessLook): FaceLabel {
  if (il.stage >= 4) return 'turning';
  if (il.stage === 3) return 'ashen';
  if (il.flush > 0) return 'feverish';
  if (il.stage === 2) return 'pale';
  if (il.retch > 0) return 'nauseous';
  if (il.blueLips) return 'cold';
  if (il.slump > 0) return 'tired';
  return isHealthyLook(il) ? 'healthy' : 'unwell';
}

/** Quantised look (+ base skin) for the HUD portrait: redraw only when this changes. */
export function portraitKey(il: IllnessLook, skin: number): string {
  const cast = Math.round(il.castAmount * 24);
  return `${skin}|${Math.round(il.pallor * 24)}|${cast > 0 ? il.cast : 0}|${cast}|${faceCode(il)}|${veinCode(il)}|${Math.round(il.slump * 4)}|${il.retch > 0 ? 1 : 0}|${il.stage}`;
}

/** Luminance (0..255) of a 0xRRGGBB colour. */
export function luminance(c: number): number {
  return 0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255);
}

/**
 * The person's own skin with the illness applied: drained toward a cool grey of
 * the same brightness (so dark skin turns ashen, light skin waxy), then the cast.
 * Both steps are linear in the base colour, so skin tones keep their order.
 */
export function illSkin(base: number, il: IllnessLook): number {
  if (il.pallor <= 0 && il.castAmount <= 0) return base;
  let c = base;
  if (il.pallor > 0) {
    const l = luminance(base);
    const ash = Math.min(255, l * 1.08 + 14);
    const grey = (Math.round(ash * 0.97) << 16) | (Math.round(ash) << 8) | Math.round(Math.min(255, ash * 1.03));
    c = mixColor(base, grey, il.pallor * 0.85);
  }
  return il.castAmount > 0 ? mixColor(c, il.cast, il.castAmount) : c;
}

/** Face overlay variant (0 = nothing): rings | bloodshot | sweat | flush | blue lips. */
export function faceCode(il: IllnessLook): number {
  return il.rings | (il.bloodshot ? 4 : 0) | (il.sweat << 3) | (il.flush << 5) | (il.blueLips ? 128 : 0);
}

export function decodeFace(code: number): { rings: number; bloodshot: boolean; sweat: number; flush: number; blueLips: boolean } {
  return { rings: code & 3, bloodshot: (code & 4) !== 0, sweat: (code >> 3) & 3, flush: (code >> 5) & 3, blueLips: (code & 128) !== 0 };
}

/** Vein overlay variant (0 = nothing): region mask (7 bits) + spread level * 128. */
export function veinCode(il: IllnessLook): number {
  return il.veinLevel > 0 && il.veins !== 0 ? (il.veins & 127) | (il.veinLevel << 7) : 0;
}

const FLAT: ReadonlySet<PoseId> = new Set<PoseId>(['lie', 'dead', 'crawl']);
const GAIT: ReadonlySet<PoseId> = new Set<PoseId>(['walk', 'run', 'sneak', 'carry']);
const RETCH_POSES: ReadonlySet<PoseId> = new Set<PoseId>(['idle', 'walk', 'sneak']);

/** 0..1 inside a short window that recurs every `period` s (per-actor `seed` offsets it). */
export function episode(t: number, period: number, length: number, seed: number): number {
  const p = t / period + seed;
  const f = p - Math.floor(p);
  const w = length / period;
  return f < w ? Math.sin((Math.PI * f) / w) : 0;
}

/** Per-actor phase offset 0..1 from its id. */
export const illSeed = (id: number): number => {
  const v = id * 0.6180339887;
  return v - Math.floor(v);
};

/**
 * Adds the illness posture to an injury offset (mutates `o`): exhausted slump,
 * an occasional retch, and in the last infection stage a slow stagger while
 * walking plus a brief twitch every few seconds. `t` = real seconds.
 */
export function addIllnessOffset(o: BodyOffset, il: IllnessLook, pose: PoseId, t: number, seed: number): BodyOffset {
  if (FLAT.has(pose)) return o;
  if (il.slump > 0) {
    o.lean = Math.max(o.lean, 0.13 * il.slump);
    o.squash = Math.min(o.squash, 1 - 0.07 * il.slump);
    o.dy += 1.3 * il.slump;
  }
  if (il.retch > 0 && RETCH_POSES.has(pose)) {
    const k = episode(t, 7.5, 0.9, seed) * il.retch;
    o.lean += 0.24 * k;
    o.squash -= 0.06 * k;
    o.dy += 1.6 * k;
  }
  if (il.twitch > 0) {
    if (GAIT.has(pose)) {
      o.tilt += Math.sin(t * 2.1 + seed * 6.28) * 0.04 * il.twitch;
      o.dx += Math.sin(t * 1.3 + seed * 6.28) * 0.7 * il.twitch;
    }
    const k = episode(t, 3.1 + seed, 0.16, seed);
    const side = seed < 0.5 ? -1 : 1;
    o.dx += side * 0.9 * k * il.twitch;
    o.tilt += side * 0.035 * k * il.twitch;
  }
  return o;
}
