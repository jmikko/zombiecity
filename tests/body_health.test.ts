import { describe, it, expect } from 'vitest';
import { BodyRegionId } from '../src/core/types';
import { Rng } from '../src/core/rng';
import {
  createBody, inflictWound, updateBody, applyBandage, stitch, applySplint, disinfect, totalBleed, region,
  REGION_ORDER, NECK_LACERATION_BLEED,
} from '../src/sim/entities/body_health';
import { meleeSpeedMult, aimScatterMult, moveSpeedMult, canSprint, injuredArms } from '../src/sim/entities/body_penalties';
import { createVitals, updateVitals, maxEndurance, consumeFood, INFECTION_PER_GAME_SEC } from '../src/sim/entities/survival_vitals';

const rng = (): Rng => new Rng(99);
const idle = { moving: false, sprinting: false, aiming: false };

/** Advance a body n sim seconds at 60 Hz (1 game second per tick). */
function tick(body: ReturnType<typeof createBody>, seconds: number): void {
  for (let i = 0; i < seconds * 60; i++) updateBody(body, 1 / 60, 1);
}

describe('anatomical health', () => {
  it('tracks 12 regions', () => {
    expect(REGION_ORDER.length).toBe(12);
    expect(createBody().regions.map((r) => r.id)).toEqual(REGION_ORDER);
  });

  it('an untreated neck laceration bleeds out in under 60 seconds', () => {
    const b = createBody();
    inflictWound(b, BodyRegionId.Neck, 'LACERATION', rng());
    expect(totalBleed(b)).toBe(NECK_LACERATION_BLEED);
    tick(b, 60);
    expect(b.health).toBe(0);
  });

  it('bandaging the neck within the window saves the survivor', () => {
    const b = createBody();
    inflictWound(b, BodyRegionId.Neck, 'LACERATION', rng());
    tick(b, 30);
    expect(applyBandage(b, BodyRegionId.Neck)).toBe(true);
    tick(b, 60);
    expect(b.health).toBeGreaterThan(30);
  });

  it('a laceration on ARM_L bleeds until bandaged', () => {
    const b = createBody();
    inflictWound(b, BodyRegionId.ArmLeft, 'LACERATION', rng());
    const before = b.health;
    tick(b, 10);
    expect(b.health).toBeLessThan(before - 1.5);
    applyBandage(b, BodyRegionId.ArmLeft);
    expect(totalBleed(b)).toBeLessThan(0.01);
  });

  it('deep wounds need stitches, fractures need splints', () => {
    const b = createBody();
    inflictWound(b, BodyRegionId.TorsoLower, 'DEEP_WOUND', rng());
    applyBandage(b, BodyRegionId.TorsoLower);
    expect(totalBleed(b)).toBeGreaterThan(0);
    expect(stitch(b, BodyRegionId.TorsoLower)).toBe(true);
    expect(totalBleed(b)).toBe(0);
    expect(applySplint(b, BodyRegionId.TorsoLower)).toBe(false);
    expect(disinfect(b, BodyRegionId.TorsoLower)).toBe(true);
  });

  it('scratches clot on their own; wounds heal and disappear over game time', () => {
    const b = createBody();
    inflictWound(b, BodyRegionId.HandRight, 'SCRATCH', rng());
    expect(totalBleed(b)).toBeGreaterThan(0);
    tick(b, 31);
    expect(totalBleed(b)).toBe(0);
    for (let i = 0; i < 5 * 3600; i++) updateBody(b, 0, 1);
    expect(region(b, BodyRegionId.HandRight).wounds.length).toBe(0);
  });

  it('bites carry ~95% infection, scratches ~15%', () => {
    const r = new Rng(5);
    let bites = 0;
    let scratches = 0;
    for (let i = 0; i < 400; i++) {
      if (inflictWound(createBody(), BodyRegionId.ArmRight, 'BITE', r, { infectious: true }).causesZombieInfection) bites++;
      if (inflictWound(createBody(), BodyRegionId.ArmRight, 'SCRATCH', r, { infectious: true }).causesZombieInfection) scratches++;
    }
    expect(bites / 400).toBeGreaterThan(0.9);
    expect(scratches / 400).toBeGreaterThan(0.08);
    expect(scratches / 400).toBeLessThan(0.23);
  });

  it('bandages turn dirty after two game hours', () => {
    const b = createBody();
    inflictWound(b, BodyRegionId.LegLeft, 'LACERATION', rng());
    applyBandage(b, BodyRegionId.LegLeft);
    for (let i = 0; i < 2 * 3600 + 5; i++) updateBody(b, 0, 1);
    expect(region(b, BodyRegionId.LegLeft).wounds[0]!.bandageDirty).toBe(true);
  });
});

describe('functional penalties', () => {
  it('each injured arm multiplies swing speed by 0.65 and adds 25% scatter', () => {
    const b = createBody();
    expect(meleeSpeedMult(b)).toBe(1);
    inflictWound(b, BodyRegionId.HandLeft, 'LACERATION', rng());
    expect(injuredArms(b)).toBe(1);
    expect(meleeSpeedMult(b)).toBeCloseTo(0.65);
    expect(aimScatterMult(b)).toBeCloseTo(1.25);
    inflictWound(b, BodyRegionId.ArmRight, 'BITE', rng());
    expect(meleeSpeedMult(b)).toBeCloseTo(0.65 * 0.65);
    expect(aimScatterMult(b)).toBeCloseTo(1.5);
  });

  it('an unsplinted leg fracture caps speed at 0.4x and disables sprinting', () => {
    const b = createBody();
    inflictWound(b, BodyRegionId.LegRight, 'FRACTURE', rng());
    expect(moveSpeedMult(b)).toBeCloseTo(0.4);
    expect(canSprint(b)).toBe(false);
    applySplint(b, BodyRegionId.LegRight);
    expect(moveSpeedMult(b)).toBeCloseTo(0.75);
    expect(canSprint(b)).toBe(true);
  });
});

describe('survival vitals', () => {
  it('hunger and thirst rise over game time and cap endurance', () => {
    const v = createVitals();
    const b = createBody();
    for (let i = 0; i < 24 * 3600; i++) updateVitals(v, b, 0, 1, idle);
    expect(v.thirst).toBeGreaterThan(90);
    expect(v.hunger).toBeGreaterThan(60);
    expect(maxEndurance(v)).toBeLessThan(100);
    expect(v.endurance).toBeLessThanOrEqual(maxEndurance(v));
    consumeFood(v, { hunger: -35, thirst: -45 });
    expect(v.thirst).toBeLessThan(60);
  });

  it('sprinting drains endurance, resting recovers it', () => {
    const v = createVitals();
    const b = createBody();
    for (let i = 0; i < 60 * 5; i++) updateVitals(v, b, 1 / 60, 1, { moving: true, sprinting: true, aiming: false });
    expect(v.endurance).toBeLessThan(65);
    const low = v.endurance;
    for (let i = 0; i < 60 * 3; i++) updateVitals(v, b, 1 / 60, 1, idle);
    expect(v.endurance).toBeGreaterThan(low + 10);
  });

  it('zombie infection progresses to 100 in two game days', () => {
    const v = createVitals();
    const b = createBody();
    b.zombieInfected = true;
    expect(INFECTION_PER_GAME_SEC * 2 * 86400).toBeCloseTo(100);
    for (let i = 0; i < 86400; i++) updateVitals(v, b, 0, 1, idle);
    expect(v.zombieInfection).toBeCloseTo(50, 0);
  });
});
