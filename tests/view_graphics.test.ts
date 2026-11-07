import { describe, it, expect } from 'vitest';
import {
  faceFactor, fogBrightness, fogTint, lampLevel, rimStrength, visibleLight, FOG_BRIGHTNESS, type LightRig,
} from '../src/view/light/light_math';
import { applyGrade, gradeMatrix, gradeParams } from '../src/view/light/grading';
import { windowExposure } from '../src/view/tile_rules';
import { DETAIL, DETAIL_VARIANTS, groundClassOf, groundDetailOf, litterChance, weedChance } from '../src/view/art/ground_detail';
import { fliesFor, flyOffset, foamPulse, glintAlpha, mistAlpha, moteOffset, shaftAlpha, shimmer } from '../src/view/fx/ambient_rules';
import { HitReactions, HIT_DURATION, knockCurve } from '../src/view/anim/hit_react';
import { DecalStore, poolGrowth, POOL_GROW_S } from '../src/view/fx/fx_state';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { paintInterior, setOpening, wallRect } from '../src/sim/world/world_builder';
import { FloorMat, WallMat } from '../src/data/materials';

const rig = (over: Partial<LightRig> = {}): LightRig => ({
  ambient: 1, lamp: lampLevel(1), grade: [1, 1, 1], eye: { x: 0, y: 0, z: 0, fx: 1, fy: 0 }, range: 18, coneHalf: 1.74, awareness: 5, beam: null, ...over,
});
const lum = (c: number[]): number => 0.299 * c[0]! + 0.587 * c[1]! + 0.114 * c[2]!;

describe('fog of war follows daylight', () => {
  it('is dim at night and lifts by day, staying below lit tiles', () => {
    expect(fogBrightness(0.15)).toBeCloseTo(FOG_BRIGHTNESS, 6);
    expect(fogBrightness(1)).toBeGreaterThan(0.6);
    expect(fogBrightness(1)).toBeLessThan(0.88);
    const day = fogTint(1, [1, 1, 1]);
    expect(day & 0xff).toBeGreaterThan((day >> 16) & 0xff); // cool memory tint
    expect(fogTint(0.15, [0.66, 0.76, 1])).toBeLessThan(day);
  });
});

describe('illumination is independent of where the player looks', () => {
  it('lamps light a powered room the same in and out of the cone (before the visibility mask)', () => {
    const night = rig({ ambient: 0.15, lamp: lampLevel(0.15), grade: [0.66, 0.76, 1], awareness: 0, coneHalf: 0.5 });
    const ahead = visibleLight(night, 6, 0, 0, true, true);
    const behind = visibleLight(night, -6, 0, 0, true, true);
    expect(lum(ahead)).toBeGreaterThan(lum(behind)); // visibility mask still dims the cone's edge
    expect(lum(behind)).toBeGreaterThanOrEqual(fogBrightness(0.15) * 0.66 - 1e-6);
  });

  it('dims interiors away from windows by day only', () => {
    const near = visibleLight(rig(), 2, 0, 0, true, false, 1);
    const deep = visibleLight(rig(), 2, 0, 0, true, false, 0);
    expect(lum(deep)).toBeLessThan(lum(near));
    expect(lum(deep)).toBeGreaterThanOrEqual(fogBrightness(1) - 1e-6);
    const n0 = visibleLight(rig({ ambient: 0.15 }), 2, 0, 0, true, false, 1);
    const n1 = visibleLight(rig({ ambient: 0.15 }), 2, 0, 0, true, false, 0);
    expect(n1).toEqual(n0);
  });

  it('keeps less of the golden-hour cast indoors than outdoors', () => {
    const golden = rig({ grade: [1, 0.8, 0.58] });
    const out = visibleLight(golden, 2, 0, 0, false);
    const inside = visibleLight(golden, 2, 0, 0, true);
    expect(out[0] - out[2]).toBeGreaterThan(inside[0] - inside[2]);
  });
});

describe('lights are stopped by walls and lit faces turn toward them', () => {
  const beam = { x: 0, y: 0, z: 0, fx: 1, fy: 0, range: 14, half: 0.5, intensity: 1 };
  it('a blocked beam does not light the tile behind the wall', () => {
    const night = { ambient: 0.15, grade: [0.66, 0.76, 1] as [number, number, number], beam };
    const open = visibleLight(rig(night), 4, 0, 0, false);
    const walled = visibleLight(rig({ ...night, blocked: () => true }), 4, 0, 0, false);
    expect(open[0]).toBeGreaterThan(walled[0] + 0.3);
  });

  it('faces turned away from a light catch none of it', () => {
    expect(faceFactor(4, 0, -1, 0, 0, 0)).toBeCloseTo(1, 6);
    expect(faceFactor(4, 0, 1, 0, 0, 0)).toBe(0);
    expect(faceFactor(4, 0, 0, 0, 0, 0)).toBe(1);
    const glancing = faceFactor(4, 0, 0, 1, 0, 0);
    expect(glancing).toBeGreaterThan(0);
    expect(glancing).toBeLessThan(0.5);
  });

  it('outdoor wall faces brighten toward the sun and darken away from it', () => {
    const sunny = rig({ sun: { dx: 0, dy: 1, k: 1 }, ambient: 0.8 });
    const facingSun = visibleLight(sunny, 2, 0, 0, false, false, 1, 0, -1);
    const facingAway = visibleLight(sunny, 2, 0, 0, false, false, 1, 0, 1);
    expect(lum(facingSun)).toBeGreaterThan(lum(facingAway));
  });
});

describe('rim light and screen grade', () => {
  it('rims characters only in the dark', () => {
    expect(rimStrength(0xffffff)).toBe(0);
    expect(rimStrength(0x202020)).toBeGreaterThan(0.9);
  });

  it('is near-neutral at noon, desaturated and cool at night, flat in fog', () => {
    const noon = gradeMatrix({ hour: 12, ambient: 1, rain: 0, fog: 0, indoors: false });
    const grey = applyGrade(noon, [0.5, 0.5, 0.5]);
    for (const c of grey) expect(c).toBeCloseTo(0.5, 1);
    const night = gradeParams({ hour: 0, ambient: 0.15, rain: 0, fog: 0, indoors: false });
    expect(night.sat).toBeLessThan(0.9);
    expect(night.lift[2]).toBeGreaterThan(night.lift[0]);
    const fog = gradeParams({ hour: 12, ambient: 1, rain: 0, fog: 1, indoors: false });
    expect(fog.contrast).toBeLessThan(gradeParams({ hour: 12, ambient: 1, rain: 0, fog: 0, indoors: false }).contrast);
    expect(noon).toHaveLength(20);
  });
});

describe('window exposure', () => {
  it('is full beside a window and fades deeper into the room', () => {
    const w = new WorldGrid(1, 1);
    const r = { x0: 4, y0: 4, x1: 14, y1: 10 };
    paintInterior(w, r, 0, FloorMat.WOOD, 3);
    wallRect(w, r, 0, WallMat.SIDING);
    setOpening(w, { x: 6, y: 4, z: 0, edge: 'N' }, 'WINDOW', WallMat.SIDING);
    expect(windowExposure(w, 6, 4, 0)).toBeCloseTo(1);
    expect(windowExposure(w, 6, 6, 0)).toBeLessThan(windowExposure(w, 6, 5, 0));
    expect(windowExposure(w, 12, 8, 0)).toBe(0);
  });
});

describe('ground detail and decay', () => {
  it('classifies floors and is deterministic', () => {
    expect(groundClassOf(FloorMat.ASPHALT, false)).toBe('road');
    expect(groundClassOf(FloorMat.WOOD, true)).toBe('indoor');
    expect(groundClassOf(FloorMat.GRASS, false)).toBe('natural');
    expect(groundClassOf(FloorMat.WATER, false)).toBe('none');
    expect(groundDetailOf(10, 20, 'road', 5, false)).toBe(groundDetailOf(10, 20, 'road', 5, false));
  });

  it('grows weeds and litter as the days pass', () => {
    expect(weedChance(1)).toBe(0);
    expect(weedChance(30)).toBeGreaterThan(weedChance(10));
    expect(litterChance(30)).toBeGreaterThan(litterChance(1));
    const weeds = (day: number): number => {
      let n = 0;
      for (let x = 0; x < 80; x++) for (let y = 0; y < 80; y++) if (Math.floor(groundDetailOf(x, y, 'road', day, false) / DETAIL_VARIANTS) === DETAIL.WEEDS) n++;
      return n;
    };
    expect(weeds(1)).toBe(0);
    expect(weeds(25)).toBeGreaterThan(400);
  });
});

describe('ambient atmosphere rules', () => {
  it('flies swarm only bloated and rotting corpses and stay close', () => {
    expect(fliesFor('FRESH')).toBe(0);
    expect(fliesFor('ROTTING')).toBeGreaterThan(fliesFor('BLOATED'));
    expect(fliesFor('SKELETON')).toBe(0);
    for (let t = 0; t < 10; t += 0.37) {
      const o = flyOffset(t, 42, 1);
      expect(Math.hypot(o.dx, o.dy)).toBeLessThan(0.5);
      expect(o.h).toBeGreaterThan(0);
    }
  });

  it('motes, mist, shafts and water stay in range', () => {
    for (let t = 0; t < 30; t += 0.9) {
      const m = moteOffset(t, 7, 2);
      expect(m.a).toBeGreaterThanOrEqual(0);
      expect(m.a).toBeLessThanOrEqual(1);
      expect(shimmer(t, 3)).toBeGreaterThanOrEqual(0);
      expect(glintAlpha(t, 3)).toBeLessThanOrEqual(1);
      expect(foamPulse(t, 3, 4)).toBeGreaterThanOrEqual(0.35);
    }
    expect(mistAlpha(6, 2)).toBeGreaterThan(0.3);
    expect(mistAlpha(13, 2)).toBe(0);
    expect(shaftAlpha(0, 0.32)).toBe(0);
    expect(shaftAlpha(1, 0.32)).toBeGreaterThan(0.2);
  });
});

describe('hit reactions and blood pools', () => {
  it('knocks back away from the blow, flashes, and settles', () => {
    expect(knockCurve(0)).toBe(0);
    expect(knockCurve(0.05)).toBeCloseTo(1);
    expect(knockCurve(HIT_DURATION)).toBe(0);
    const h = new HitReactions();
    h.hit(7, 3, 0, 1);
    h.step(0.05);
    const p = h.pose(7);
    expect(p.x).toBeGreaterThan(3);
    expect(p.flash).toBeGreaterThan(0);
    h.step(1);
    expect(h.pose(7).x).toBe(0);
    expect(h.size).toBe(0);
  });

  it('spreads a fresh pool from a third of its size to full', () => {
    expect(poolGrowth(0)).toBeCloseTo(0.35);
    expect(poolGrowth(POOL_GROW_S)).toBeGreaterThan(0.95);
    const d = new DecalStore();
    d.tick(5);
    d.add({ kind: 'BLOOD_POOL', x: 1, y: 1, z: 0, scale: 1, rot: 1, variant: 0 });
    expect(d.list[0]!.born).toBe(5);
    expect(d.growing).toBe(true);
    d.tick(POOL_GROW_S + 1);
    expect(d.growing).toBe(false);
  });
});
