import { BodyRegionId, type Wound } from '../../core/types';
import type { BodyHealth } from './body_health';

/** Functional penalties derived from anatomical damage (pure functions). */

const LEFT_ARM = [BodyRegionId.ArmLeft, BodyRegionId.HandLeft];
const RIGHT_ARM = [BodyRegionId.ArmRight, BodyRegionId.HandRight];
const LEFT_LEG = [BodyRegionId.LegLeft, BodyRegionId.FootLeft];
const RIGHT_LEG = [BodyRegionId.LegRight, BodyRegionId.FootRight];

function woundsOf(body: BodyHealth, ids: readonly BodyRegionId[]): Wound[] {
  const out: Wound[] = [];
  for (const r of body.regions) if (ids.includes(r.id)) out.push(...r.wounds);
  return out;
}

/** A limb counts as injured if it carries any wound except a bandaged scratch. */
function limbInjured(body: BodyHealth, ids: readonly BodyRegionId[]): boolean {
  return woundsOf(body, ids).some((w) => !(w.type === 'SCRATCH' && w.isBandaged));
}

export function injuredArms(body: BodyHealth): number {
  return (limbInjured(body, LEFT_ARM) ? 1 : 0) + (limbInjured(body, RIGHT_ARM) ? 1 : 0);
}

/** 0.65x melee swing speed per injured arm. */
export function meleeSpeedMult(body: BodyHealth): number {
  return Math.pow(0.65, injuredArms(body));
}

/** +25% firearm scatter per injured arm. */
export function aimScatterMult(body: BodyHealth): number {
  return 1 + 0.25 * injuredArms(body);
}

function legFactor(w: Wound): number {
  switch (w.type) {
    case 'FRACTURE': return w.isSplinted ? 0.75 : 0.4;
    case 'DEEP_WOUND': return w.isStitched ? 0.9 : 0.8;
    case 'BITE':
    case 'LACERATION': return 0.9;
    case 'SCRATCH': return 0.97;
  }
}

function sideFactor(body: BodyHealth, ids: readonly BodyRegionId[]): number {
  let f = 1;
  for (const w of woundsOf(body, ids)) f = Math.min(f, legFactor(w));
  return f;
}

/** Leg/foot damage slows movement; an unsplinted fracture caps it at 0.4x. */
export function moveSpeedMult(body: BodyHealth): number {
  return Math.max(0.25, sideFactor(body, LEFT_LEG) * sideFactor(body, RIGHT_LEG));
}

/** Sprinting is impossible with an unsplinted leg/foot fracture. */
export function canSprint(body: BodyHealth): boolean {
  return !woundsOf(body, [...LEFT_LEG, ...RIGHT_LEG]).some((w) => w.type === 'FRACTURE' && !w.isSplinted);
}
