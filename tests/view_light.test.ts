import { describe, it, expect } from 'vitest';
import {
  visionFalloff, beamFalloff, flickerFactor, gradeColor, visibleLight, visibleTint, aboveLight, sunShadow, toTint,
  smoothstep, FOG_BRIGHTNESS, type LightRig,
} from '../src/view/light/light_math';

const HALF = (200 / 2) * (Math.PI / 180);

function rig(over: Partial<LightRig> = {}): LightRig {
  return {
    ambient: 1, grade: [1, 1, 1], eye: { x: 0, y: 0, z: 0, fx: 1, fy: 0 }, range: 18, coneHalf: HALF, awareness: 5.0, beam: null, ...over,
  };
}

describe('soft vision falloff', () => {
  it('is full on the axis and inside the awareness radius', () => {
    expect(visionFalloff(5, 0, 1, 0, 18, HALF)).toBe(1);
    expect(visionFalloff(-1, 0, 1, 0, 18, HALF)).toBe(1);
    expect(visionFalloff(-4, 0, 1, 0, 18, HALF)).toBe(1);
  });

  it('eases out toward the cone edge and the range limit instead of stepping', () => {
    const angles = [0, 60, 80, 95, 100, 110].map((deg) => {
      const a = (deg * Math.PI) / 180;
      return visionFalloff(Math.cos(a) * 6, Math.sin(a) * 6, 1, 0, 18, HALF);
    });
    for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeLessThanOrEqual(angles[i - 1]! + 1e-9);
    expect(angles[3]).toBeGreaterThan(0.05);
    expect(angles[3]).toBeLessThan(0.95);
    expect(angles[5]).toBe(0);
    expect(visionFalloff(16, 0, 1, 0, 18, HALF)).toBeLessThan(0.5);
    expect(visionFalloff(16, 0, 1, 0, 18, HALF)).toBeGreaterThan(0);
  });

  it('keeps visible tiles at or above fog brightness, so the VISIBLE/FOG seam is soft', () => {
    const edge = visibleLight(rig({ ambient: 0.15 }), Math.cos(HALF) * 10, Math.sin(HALF) * 10, 0, false);
    expect(edge[0]).toBeGreaterThanOrEqual(FOG_BRIGHTNESS - 1e-9);
    const centre = visibleLight(rig(), 5, 0, 0, false);
    expect(centre[0]).toBeCloseTo(1, 6);
    expect(visibleTint(rig(), 5, 0, 0, false)).toBe(toTint(centre));
  });
});

describe('flashlight', () => {
  it('has a feathered cone and fades with distance', () => {
    const half = Math.PI / 6;
    expect(beamFalloff(3, 0, 1, 0, 14, half)).toBeGreaterThan(0.9);
    expect(beamFalloff(Math.cos(0.45) * 3, Math.sin(0.45) * 3, 1, 0, 14, half)).toBeGreaterThan(0);
    expect(beamFalloff(Math.cos(0.45) * 3, Math.sin(0.45) * 3, 1, 0, 14, half)).toBeLessThan(0.6);
    expect(beamFalloff(0, 3, 1, 0, 14, half)).toBe(0);
    expect(beamFalloff(15, 0, 1, 0, 14, half)).toBe(0);
  });

  it('warms tiles in the beam at night and flickers only below 15 % charge', () => {
    const night = rig({ ambient: 0.15, grade: gradeColor(0, 0.15), beam: { x: 0, y: 0, z: 0, fx: 1, fy: 0, range: 14, half: Math.PI / 6, intensity: 1 } });
    const lit = visibleLight(night, 4, 0, 0, false);
    expect(lit[0]).toBeGreaterThan(0.8);
    expect(lit[0]).toBeGreaterThan(lit[2]);
    expect(flickerFactor(50, 0.01)).toBe(1);
    expect(flickerFactor(5, 0.01)).toBeLessThan(0.7);
    expect(flickerFactor(5, 0.9)).toBe(1);
  });
});

describe('time-of-day grading', () => {
  it('is neutral at noon, golden at dusk and blue at night', () => {
    const noon = gradeColor(12, 1);
    for (const c of noon) expect(c).toBeGreaterThan(0.97);
    const dusk = gradeColor(18.6, 0.55);
    expect(dusk[0]).toBeGreaterThan(dusk[2] + 0.2);
    const night = gradeColor(0, 0.15);
    expect(night[2]).toBeGreaterThan(night[0] + 0.2);
    expect(aboveLight(rig({ ambient: 1 }))[0]).toBeLessThan(1);
  });
});

describe('sun shadows', () => {
  it('sweep from west to east through the day and vanish at night', () => {
    const morning = sunShadow(8, 0.7);
    const evening = sunShadow(17, 0.7);
    expect(morning.dx).toBeLessThan(0);
    expect(evening.dx).toBeGreaterThan(0);
    expect(sunShadow(12, 1).len).toBeLessThan(morning.len);
    expect(sunShadow(23, 0.15).alpha).toBe(0);
    expect(sunShadow(12, 1).alpha).toBeGreaterThan(0);
  });

  it('smoothstep clamps and eases', () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5, 6);
    expect(smoothstep(1, 0, 0.25)).toBeGreaterThan(0.5);
  });
});
