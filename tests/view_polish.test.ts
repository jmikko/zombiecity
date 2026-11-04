import { describe, it, expect } from 'vitest';
import { poseOffset, stanceProgress, type PoseMods } from '../src/view/anim/pose';
import { injuryLook, zombieDamageLevel, BANDAGE, NO_INJURY } from '../src/view/anim/injury';
import { zombieLook, humanLook, zombieMissing } from '../src/view/anim/looks';
import { puddleAt, puddleChance, puddleRain, stepWetness, wetDarkening, RippleField, WET_DRY_SECONDS, WET_FILL_SECONDS } from '../src/view/fx/wet_ground';
import { leafRate, stepLeaves, swayAngle, windStrength, type Leaf } from '../src/view/fx/wind';
import { floorSurface, gaitOf, recipeDuration, stepRecipe, surfaceFor, SURFACES, zombieGait } from '../src/view/audio/footsteps';
import { clampToRadius, colorMatrix, gradeMatrix, nextGrade, panDirection, photoFilename, GRADES, IDENTITY_MATRIX } from '../src/view/photo_math';
import { ActorMarksArt } from '../src/view/art/actor_marks_art';
import { FloorMat } from '../src/data/materials';

const wound = (type: string, extra: Partial<{ isBandaged: boolean; isSplinted: boolean }> = {}) => ({ type, isBandaged: false, isSplinted: false, ...extra });
const calm = { pain: 0, sickness: 0, cold: 0 };
const mods = (m: Partial<PoseMods>): PoseMods => ({ limp: 0, limpSide: 0, hunch: 0, shiver: 0, ...m });

describe('injury looks', () => {
  it('limps on the hurt leg; an unsplinted fracture is worst, a splint helps', () => {
    const broken = injuryLook([{ id: 'LEG_R', wounds: [wound('FRACTURE')] }], calm);
    expect(broken.limpSide).toBe(1);
    expect(broken.limp).toBe(1);
    const splinted = injuryLook([{ id: 'FOOT_L', wounds: [wound('FRACTURE', { isSplinted: true })] }], calm);
    expect(splinted.limpSide).toBe(-1);
    expect(splinted.limp).toBeLessThan(1);
    expect(splinted.bandages & BANDAGE.LEG_L).toBeTruthy();
    expect(injuryLook([{ id: 'ARM_L', wounds: [wound('BITE')] }], calm).limp).toBe(0);
  });

  it('hunches with pain or sickness, shivers with cold, shows bandages per region', () => {
    expect(injuryLook([], { pain: 90, sickness: 0, cold: 0 }).hunch).toBe(1);
    expect(injuryLook([], { pain: 0, sickness: 70, cold: 0 }).hunch).toBeGreaterThan(0);
    expect(injuryLook([], calm).hunch).toBe(0);
    expect(injuryLook([], { pain: 0, sickness: 0, cold: 95 }).shiver).toBe(1);
    const b = injuryLook([
      { id: 'HEAD', wounds: [wound('SCRATCH', { isBandaged: true })] },
      { id: 'HAND_R', wounds: [wound('LACERATION', { isBandaged: true })] },
      { id: 'TORSO_LOWER', wounds: [wound('LACERATION')] },
    ], calm).bandages;
    expect(b).toBe(BANDAGE.HEAD | BANDAGE.ARM_R);
  });

  it('zombie damage level rises as hp drops; corpses are fully bloodied', () => {
    expect([10, 7, 5, 2, 0].map((hp) => zombieDamageLevel(hp, 10))).toEqual([0, 1, 2, 3, 3]);
  });
});

describe('pose offsets', () => {
  it('dips and tilts only while the hurt leg carries the weight', () => {
    // Left foot is planted for phase 0.25..0.75.
    expect(stanceProgress(0.5, -1)).toBeCloseTo(0.5);
    expect(stanceProgress(0.1, -1)).toBe(-1);
    expect(stanceProgress(0.0, 1)).toBeCloseTo(0.5);
    const m = mods({ limp: 1, limpSide: -1 });
    expect(poseOffset(m, 'walk', 0.5, 0).dy).toBeGreaterThan(2);
    expect(poseOffset(m, 'walk', 0.5, 0).tilt).toBeLessThan(0);
    expect(poseOffset(m, 'walk', 0.0, 0).dy).toBe(0);
    expect(poseOffset(mods({ limp: 1, limpSide: 1 }), 'walk', 0.0, 0).tilt).toBeGreaterThan(0);
  });

  it('hunch leans and squashes; shiver jitters; lying bodies stay still', () => {
    const h = poseOffset(mods({ hunch: 1 }), 'idle', 0, 0);
    expect(h.lean).toBeGreaterThan(0.1);
    expect(h.squash).toBeLessThan(1);
    const xs = [0.1, 0.2, 0.3].map((t) => poseOffset(mods({ shiver: 1 }), 'idle', 0, t).dx);
    expect(new Set(xs.map((x) => x.toFixed(3))).size).toBe(3);
    expect(Math.max(...xs.map(Math.abs))).toBeLessThan(1);
    expect(poseOffset(mods({ limp: 1, limpSide: 1, hunch: 1, shiver: 1 }), 'dead', 0.5, 1)).toEqual({ dx: 0, dy: 0, tilt: 0, lean: 0, squash: 1 });
    expect(poseOffset(NO_INJURY, 'walk', 0.5, 1)).toEqual({ dx: 0, dy: 0, tilt: 0, lean: 0, squash: 1 });
  });
});

describe('zombie variety', () => {
  it('varies skin decay, torn clothes and missing limbs per id, deterministically', () => {
    const looks = Array.from({ length: 200 }, (_, i) => zombieLook(i, 'SHAMBLER', 0x9aa37e));
    expect(new Set(looks.map((l) => l.skin)).size).toBeGreaterThan(10);
    expect(new Set(looks.map((l) => l.tear)).size).toBe(4);
    const arms = looks.filter((l) => l.missing === 1).length;
    const jaws = looks.filter((l) => l.missing === 2).length;
    expect(arms).toBeGreaterThan(5);
    expect(jaws).toBeGreaterThan(5);
    expect(arms + jaws).toBeLessThan(80);
    expect(zombieLook(7, 'SHAMBLER', 0x9aa37e)).toEqual(zombieLook(7, 'SHAMBLER', 0x9aa37e));
    expect(zombieMissing(0xffffffff, 'RIOT')).toBe(0);
    expect(humanLook(3, null, null).missing).toBe(0);
  });

  it('keeps outfit clothing while adding damage variants on top', () => {
    const plain = zombieLook(11, 'SHAMBLER', 0x9aa37e);
    const dressed = zombieLook(11, 'SHAMBLER', 0x9aa37e, 'NURSE');
    expect(dressed.tear).toBe(plain.tear);
    expect(dressed.missing).toBe(plain.missing);
    expect(dressed.skin).toBe(plain.skin);
  });

  it('bakes overlay contexts once and shares them; empty variants draw nothing', () => {
    const art = new ActorMarksArt();
    const a = art.get('gore', 'SHAMBLER', 'zwalk', 2, 1, 3 + 16);
    expect(art.get('gore', 'SHAMBLER', 'zwalk', 2, 1, 3 + 16)).toBe(a);
    expect(a.instructions.length).toBeGreaterThan(0);
    expect(art.get('band', 'HUMAN', 'walk', 0, 0, 0).instructions.length).toBe(0);
    for (const dir of [0, 1, 5, 6, 7]) {
      expect(art.get('band', 'HUMAN', 'idle', 0, dir, 127).instructions.length).toBeGreaterThan(0);
      expect(art.get('rips', 'SHAMBLER', 'idle', 0, dir, 3).instructions.length).toBeGreaterThan(0);
      art.get('gore', 'BRUTE', 'zlunge', 1, dir, 2 + 4 + 32);
    }
    art.destroy();
  });
});

describe('wet ground', () => {
  it('soaks with rain duration and dries afterwards', () => {
    let w = 0;
    w = stepWetness(w, 1, WET_FILL_SECONDS / 2);
    expect(w).toBeCloseTo(0.5);
    w = stepWetness(w, 1, WET_FILL_SECONDS);
    expect(w).toBe(1);
    expect(stepWetness(0, 0.2, 1e6)).toBeCloseTo(0.35 + 0.65 * 0.2);
    w = stepWetness(w, 0, WET_DRY_SECONDS / 2);
    expect(w).toBeCloseTo(0.5);
    expect(stepWetness(w, 0, WET_DRY_SECONDS)).toBe(0);
    expect(puddleRain(0.9, true)).toBe(0);
  });

  it('puddles sit on stable hashed tiles and grow with wetness', () => {
    let sites = 0;
    let grows = true;
    for (let x = 0; x < 50; x++) for (let y = 0; y < 50; y++) {
      const full = puddleAt(x, y, FloorMat.ASPHALT, 1);
      if (full) sites++;
      const half = puddleAt(x, y, FloorMat.ASPHALT, 0.5);
      if (half && (!full || half.size > full.size || half.variant !== full.variant)) grows = false;
    }
    expect(grows).toBe(true);
    expect(sites / 2500).toBeGreaterThan(0.12);
    expect(sites / 2500).toBeLessThan(0.28);
    expect(puddleAt(3, 4, FloorMat.ASPHALT, 0)).toBeNull();
    expect(puddleChance(FloorMat.WOOD)).toBe(0);
    expect(wetDarkening(FloorMat.ASPHALT)).toBeGreaterThan(wetDarkening(FloorMat.GRASS));
    expect(wetDarkening(FloorMat.CARPET)).toBe(0);
  });

  it('ripples spawn on puddles in rain and expire', () => {
    const f = new RippleField();
    let seed = 1;
    const rand = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const sites = [{ x: 5, y: 5, z: 0, r: 0.2 }];
    for (let i = 0; i < 60; i++) f.step(1 / 30, 1, sites, rand);
    expect(f.list.length).toBeGreaterThan(0);
    for (const r of f.list) expect(Math.hypot(r.x - 5, r.y - 5)).toBeLessThanOrEqual(0.2 + 1e-9);
    for (let i = 0; i < 60; i++) f.step(1 / 30, 0, sites, rand);
    expect(f.list.length).toBe(0);
  });
});

describe('wind', () => {
  it('sways harder in storms, with a per-plant phase', () => {
    const amp = (wind: number): number => Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(swayAngle(1234, i * 0.1, wind, 0))));
    expect(amp(windStrength(1, true))).toBeGreaterThan(amp(windStrength(0, false)) * 2);
    expect(amp(1)).toBeLessThan(0.08);
    expect(swayAngle(1, 2, 0.5, 0)).not.toBe(swayAngle(999, 2, 0.5, 0));
    expect(windStrength(0, false)).toBeGreaterThan(0);
  });

  it('drops leaves in autumn only; they drift downwind, land and fade', () => {
    expect(leafRate(1, 0.5)).toBeGreaterThan(leafRate(0, 0.5));
    expect(leafRate(3, 1)).toBe(0);
    expect(leafRate(5, 1)).toBe(0);
    const l: Leaf = { x: 0, y: 0, z: 0, vx: 0, vy: 20, ground: 30, rot: 0, spin: 1, age: 0, life: 6, color: 0, landed: false };
    const list = [l];
    for (let i = 0; i < 60; i++) stepLeaves(list, 1 / 20, 1, i / 20);
    expect(l.landed).toBe(true);
    expect(l.y).toBe(30);
    expect(l.x).toBeLessThan(0);
    for (let i = 0; i < 60; i++) stepLeaves(list, 1 / 20, 1, 3 + i / 20);
    expect(list.length).toBe(0);
  });
});

describe('footstep surfaces', () => {
  it('maps every floor material to a surface; snow and puddles override', () => {
    expect(floorSurface(FloorMat.WOOD)).toBe('wood');
    expect(floorSurface(FloorMat.TILE)).toBe('tile');
    expect(floorSurface(FloorMat.CARPET)).toBe('carpet');
    expect(floorSurface(FloorMat.GRASS)).toBe('grass');
    expect(floorSurface(FloorMat.FOREST)).toBe('dirt');
    expect(floorSurface(FloorMat.ASPHALT)).toBe('gravel');
    expect(floorSurface(FloorMat.GRAVEL)).toBe('gravel');
    expect(floorSurface(FloorMat.WATER)).toBe('water');
    expect(floorSurface(FloorMat.BRIDGE)).toBe('metal');
    for (const id of Object.values(FloorMat)) expect(SURFACES).toContain(floorSurface(id));
    expect(surfaceFor(FloorMat.GRASS, { snow: true, puddle: false })).toBe('snow');
    expect(surfaceFor(FloorMat.ASPHALT, { snow: false, puddle: true })).toBe('water');
  });

  it('gives each surface a distinct recipe; carpet is quieter than tile, sprinting louder', () => {
    const sig = new Set(SURFACES.map((s) => JSON.stringify(stepRecipe(s, 'walk'))));
    expect(sig.size).toBe(SURFACES.length);
    const peak = (s: Parameters<typeof stepRecipe>[0], g: Parameters<typeof stepRecipe>[1]): number => stepRecipe(s, g).noise.reduce((a, l) => a + l.peak, 0);
    expect(peak('carpet', 'walk')).toBeLessThan(peak('tile', 'walk'));
    expect(peak('gravel', 'heavy')).toBeGreaterThan(peak('gravel', 'walk'));
    expect(peak('gravel', 'soft')).toBeLessThan(peak('gravel', 'walk'));
    expect(recipeDuration(stepRecipe('snow', 'walk'))).toBeGreaterThan(recipeDuration(stepRecipe('tile', 'walk')));
    expect(gaitOf('stepHeavy')).toBe('heavy');
    expect(zombieGait('BRUTE', 1)).toBe('heavy');
    expect(zombieGait('CRAWLER', 1)).toBe('soft');
  });
});

describe('photo mode maths', () => {
  it('grades are 5x4 matrices; live is identity, noir is grey', () => {
    for (const g of GRADES) expect(gradeMatrix(g)).toHaveLength(20);
    expect(gradeMatrix('live')).toEqual(IDENTITY_MATRIX);
    const n = gradeMatrix('noir');
    expect(n[0]).toBeCloseTo(n[5]!);
    expect(n[1]).toBeCloseTo(n[6]!);
    expect(colorMatrix(1, 1, [1, 1, 1], [0, 0, 0])[0]).toBeCloseTo(1);
    expect(nextGrade('noir')).toBe('live');
  });

  it('pans in screen directions for every view angle and stays near the player', () => {
    for (const angle of [0, 1, 2, 3] as const) {
      const up = panDirection(true, false, false, false, angle)!;
      expect(Math.hypot(up.x, up.y)).toBeCloseTo(1);
      const down = panDirection(false, true, false, false, angle)!;
      expect(up.x).toBeCloseTo(-down.x);
    }
    const nw = panDirection(true, false, false, false, 0)!;
    expect(nw.x).toBeCloseTo(-Math.SQRT1_2);
    expect(nw.y).toBeCloseTo(-Math.SQRT1_2);
    expect(panDirection(false, false, false, false, 0)).toBeNull();
    expect(clampToRadius({ x: 100, y: 0 }, { x: 0, y: 0 }, 10)).toEqual({ x: 10, y: 0 });
    expect(photoFilename(new Date(2026, 10, 4, 9, 5, 7))).toBe('zombiecity-20261104-090507.png');
  });
});
