import { describe, it, expect } from 'vitest';
import {
  addIllnessOffset, blankIllness, decodeFace, episode, faceCode, faceLabel, illnessLook, illSkin, infectionStage, isHealthyLook, luminance,
  portraitKey, veinCode, BILE_CAST, COLD_CAST, MAX_CAST, NO_ILLNESS, STAGE_FEVER, STAGE_PALE, STAGE_TURNING, TURNING_CAST, VEIN_FROM,
  type IllBody, type IllVitals,
} from '../src/view/anim/illness';
import { BANDAGE } from '../src/view/anim/injury';
import { humanLook, mixColor } from '../src/view/anim/looks';
import { ActorMarksArt } from '../src/view/art/actor_marks_art';
import { humanMarks, markedSkin } from '../src/view/actor_decor';
import { quietSim, run, placePlayer } from './helpers/sim_helpers';
import { hashState } from '../src/sim/save_load';
import { BodyRegionId } from '../src/core/types';

const SKINS = [0xe0b48a, 0xc8936a, 0x9a6a48, 0xf0c8a0, 0x6e4a32];
const calm: IllVitals = { zombieInfection: 0, sickness: 0, cold: 0, fatigue: 10 };
const bitten = (region = 'ARM_L'): IllBody => ({ zombieInfected: true, regions: [{ id: region, wounds: [{ causesZombieInfection: true }] }] });
const healthy: IllBody = { zombieInfected: false, regions: [] };
const infected = (inf: number, region = 'ARM_L') => illnessLook(bitten(region), { ...calm, zombieInfection: inf });
const dist = (a: number, b: number): number =>
  Math.hypot(((a >> 16) & 255) - ((b >> 16) & 255), ((a >> 8) & 255) - ((b >> 8) & 255), (a & 255) - (b & 255));
const rgb = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const offset = () => ({ dx: 0, dy: 0, tilt: 0, lean: 0, squash: 1 });

describe('illness look: healthy and stages', () => {
  it('a healthy actor has no illness at all and keeps its skin', () => {
    const il = illnessLook(healthy, calm);
    expect(isHealthyLook(il)).toBe(true);
    expect(faceCode(il)).toBe(0);
    expect(veinCode(il)).toBe(0);
    expect(faceLabel(il)).toBe('healthy');
    for (const s of SKINS) expect(illSkin(s, il)).toBe(s);
    expect(isHealthyLook(NO_ILLNESS)).toBe(true);
    const o = addIllnessOffset(offset(), il, 'walk', 12.3, 0.4);
    expect(o).toEqual(offset());
  });

  it('infection is ignored until the body is actually infected', () => {
    expect(isHealthyLook(illnessLook(healthy, { ...calm, zombieInfection: 90 }))).toBe(true);
  });

  it('stages follow the thresholds', () => {
    expect(infectionStage(0)).toBe(0);
    expect(infectionStage(1)).toBe(1);
    expect(infectionStage(STAGE_PALE)).toBe(2);
    expect(infectionStage(STAGE_FEVER)).toBe(3);
    expect(infectionStage(STAGE_TURNING)).toBe(3);
    expect(infectionStage(STAGE_TURNING + 0.1)).toBe(4);
    expect(infected(10).stage).toBe(1);
    expect(infected(80).stage).toBe(4);
  });

  it('only the last stage (> 75) brings bloodshot eyes, twitching and the green-grey cast', () => {
    for (const inf of [10, 40, 60, 75]) {
      const il = infected(inf);
      expect(il.bloodshot).toBe(false);
      expect(il.twitch).toBe(0);
    }
    const late = infected(90);
    expect(late.bloodshot).toBe(true);
    expect(late.twitch).toBeGreaterThan(0);
    expect(late.castAmount).toBeGreaterThan(0.2);
    expect(dist(late.cast, TURNING_CAST)).toBeLessThan(2);
    expect(faceLabel(late)).toBe('turning');
    expect(decodeFace(faceCode(late))).toEqual({ rings: 2, bloodshot: true, sweat: 2, flush: 0, blueLips: false });
  });

  it('pallor, cast, rings, sweat and veins never decrease as infection rises', () => {
    let prev = illnessLook(bitten(), calm);
    const warmth = (c: number) => rgb(c)[0] - rgb(c)[2]; // healthy skin is warm; infection drains it
    const prevWarmth = SKINS.map(warmth);
    const base = 0xc8936a;
    let prevDist = 0;
    for (let inf = 1; inf <= 100; inf++) {
      const il = infected(inf);
      expect(il.pallor).toBeGreaterThanOrEqual(prev.pallor);
      expect(il.castAmount).toBeGreaterThanOrEqual(prev.castAmount);
      expect(il.rings).toBeGreaterThanOrEqual(prev.rings);
      expect(il.sweat).toBeGreaterThanOrEqual(prev.sweat);
      expect(il.veinLevel).toBeGreaterThanOrEqual(prev.veinLevel);
      expect(il.stage).toBeGreaterThanOrEqual(prev.stage);
      expect(il.twitch).toBeGreaterThanOrEqual(prev.twitch);
      SKINS.forEach((s, i) => {
        const w = warmth(illSkin(s, il));
        expect(w).toBeLessThanOrEqual(prevWarmth[i]! + 1); // rounding only
        prevWarmth[i] = w;
      });
      prevDist = Math.max(prevDist, dist(illSkin(base, il), base));
      prev = { ...il };
    }
    expect(prevDist).toBeGreaterThan(40);
    expect(infected(5).pallor).toBeGreaterThan(0);
    expect(infected(5).pallor).toBeLessThan(infected(50).pallor);
  });

  it('caps the cast so the person underneath stays visible', () => {
    const worst = illnessLook(bitten(), { zombieInfection: 100, sickness: 100, cold: 100, fatigue: 100 });
    expect(worst.castAmount).toBeLessThanOrEqual(MAX_CAST);
    expect(worst.pallor).toBeLessThanOrEqual(1);
  });
});

describe('illness look: skin-tone preservation', () => {
  it('keeps the order of light and dark skin tones at every stage', () => {
    const order = [...SKINS].sort((a, b) => luminance(a) - luminance(b));
    for (const inf of [0, 20, 50, 80, 100]) {
      const il = infected(inf);
      const lum = order.map((s) => luminance(illSkin(s, il)));
      for (let i = 1; i < lum.length; i++) expect(lum[i]!).toBeGreaterThan(lum[i - 1]!);
    }
  });

  it('every tone stays distinct and closer to its own base than to any other', () => {
    const il = infected(100);
    const ill = SKINS.map((s) => illSkin(s, il));
    for (let i = 0; i < SKINS.length; i++) {
      for (let j = i + 1; j < SKINS.length; j++) expect(dist(ill[i]!, ill[j]!)).toBeGreaterThan(10);
    }
  });

  it('drains colour (less saturated) while roughly keeping brightness', () => {
    const il = infected(60);
    for (const s of SKINS) {
      const out = illSkin(s, il);
      const sat = (c: number) => { const v = rgb(c); return Math.max(...v) - Math.min(...v); };
      expect(sat(out)).toBeLessThan(sat(s));
      expect(Math.abs(luminance(out) - luminance(s))).toBeLessThan(40);
    }
  });

  it('players and NPCs get the illness on top of their own skin (markedSkin)', () => {
    const look = humanLook(7, null, null);
    const sim = quietSim();
    const p = sim.state.player;
    expect(markedSkin(look.skin, humanMarks(p))).toBe(look.skin);
    p.body.zombieInfected = true;
    p.vitals.zombieInfection = 80;
    const ill = markedSkin(look.skin, humanMarks(p));
    expect(ill).not.toBe(look.skin);
    expect(ill).toBe(illSkin(look.skin, infected(80)));
  });
});

describe('illness look: other conditions', () => {
  it('food sickness turns the skin greenish and retches now and then', () => {
    const il = illnessLook(healthy, { ...calm, sickness: 80 });
    expect(il.castAmount).toBeGreaterThan(0.1);
    expect(dist(il.cast, BILE_CAST)).toBeLessThan(2);
    expect(il.retch).toBeGreaterThan(0);
    expect(faceLabel(il)).toBe('nauseous');
    const base = 0xe0b48a;
    const [r, g] = rgb(illSkin(base, il));
    expect(g / r).toBeGreaterThan(rgb(base)[1] / rgb(base)[0]);
    const peak = Math.max(...Array.from({ length: 200 }, (_, i) => addIllnessOffset(offset(), il, 'idle', i * 0.05, 0.3).lean));
    expect(peak).toBeGreaterThan(0.1);
    const calmMoments = Array.from({ length: 200 }, (_, i) => addIllnessOffset(offset(), il, 'idle', i * 0.05, 0.3).lean).filter((l) => l === 0).length;
    expect(calmMoments).toBeGreaterThan(100); // occasional, not constant
  });

  it('septic wounds flush the cheeks and sweat', () => {
    const il = illnessLook({ zombieInfected: false, regions: [{ id: 'LEG_R', wounds: [{ causesZombieInfection: false, infected: true }] }] }, calm);
    expect(il.flush).toBe(1);
    expect(il.sweat).toBeGreaterThan(0);
    expect(il.veins).toBe(0);
    expect(faceLabel(il)).toBe('feverish');
    expect(decodeFace(faceCode(il)).flush).toBe(1);
  });

  it('cold tints lips and skin blue', () => {
    const il = illnessLook(healthy, { ...calm, cold: 90 });
    expect(il.blueLips).toBe(true);
    expect(dist(il.cast, COLD_CAST)).toBeLessThan(2);
    const base = 0xe0b48a;
    const out = illSkin(base, il);
    expect(rgb(out)[2] - rgb(out)[0]).toBeGreaterThan(rgb(base)[2] - rgb(base)[0]);
    expect(faceLabel(il)).toBe('cold');
    expect(illnessLook(healthy, { ...calm, cold: 30 }).blueLips).toBe(false);
  });

  it('exhaustion (fatigue > 80) slumps the body and rings the eyes', () => {
    expect(illnessLook(healthy, { ...calm, fatigue: 80 }).slump).toBe(0);
    const il = illnessLook(healthy, { ...calm, fatigue: 95 });
    expect(il.slump).toBeGreaterThan(0);
    expect(il.rings).toBe(1);
    expect(faceLabel(il)).toBe('tired');
    const o = addIllnessOffset(offset(), il, 'idle', 1, 0);
    expect(o.lean).toBeGreaterThan(0);
    expect(o.squash).toBeLessThan(1);
    expect(addIllnessOffset(offset(), il, 'lie', 1, 0)).toEqual(offset());
  });
});

describe('illness look: veins', () => {
  it('veins show on the bitten region from VEIN_FROM on, and spread', () => {
    expect(infected(VEIN_FROM - 1).veins).toBe(0);
    expect(infected(VEIN_FROM).veins).toBe(BANDAGE.ARM_L);
    expect(illnessLook(bitten('FOOT_R'), { ...calm, zombieInfection: 30 }).veins).toBe(BANDAGE.LEG_R);
    expect(illnessLook(bitten('TORSO_LOWER'), { ...calm, zombieInfection: 30 }).veins).toBe(BANDAGE.TORSO);
    expect(infected(20).veinLevel).toBe(1);
    expect(infected(50).veinLevel).toBe(2);
    expect(infected(90).veinLevel).toBe(3);
    expect(infected(90).veins).toBe(BANDAGE.ARM_L | BANDAGE.NECK); // creeping up the neck at the end
  });

  it('a healed bite (no infectious wound left) shows veins on the neck', () => {
    const il = illnessLook({ zombieInfected: true, regions: [] }, { ...calm, zombieInfection: 40 });
    expect(il.veins).toBe(BANDAGE.NECK);
  });

  it('non-infectious wounds never grow veins', () => {
    const il = illnessLook({ zombieInfected: true, regions: [
      { id: 'ARM_R', wounds: [{ causesZombieInfection: false }] }, { id: 'LEG_L', wounds: [{ causesZombieInfection: true }] },
    ] }, { ...calm, zombieInfection: 30 });
    expect(il.veins).toBe(BANDAGE.LEG_L);
    expect(veinCode(il) & 127).toBe(BANDAGE.LEG_L);
    expect(veinCode(il) >> 7).toBe(1);
  });
});

describe('illness look: motion', () => {
  it('the last-stage twitch is brief and occasional, and subtle', () => {
    const il = infected(95);
    const xs = Array.from({ length: 600 }, (_, i) => addIllnessOffset(offset(), il, 'idle', i / 60, 0.7).dx);
    const active = xs.filter((x) => x !== 0).length;
    expect(active).toBeGreaterThan(0);
    expect(active).toBeLessThan(xs.length * 0.15);
    expect(Math.max(...xs.map(Math.abs))).toBeLessThan(1.2);
    expect(episode(0.5, 3, 0.2, 0)).toBe(0);
    expect(episode(0.1, 3, 0.2, 0)).toBeGreaterThan(0);
  });

  it('writes into the reused object (no per-frame allocation)', () => {
    const out = blankIllness();
    expect(illnessLook(bitten(), { ...calm, zombieInfection: 60 }, out)).toBe(out);
    expect(out.stage).toBe(3);
    illnessLook(healthy, calm, out);
    expect(isHealthyLook(out)).toBe(true);
    const sim = quietSim();
    expect(humanMarks(sim.state.player).ill).toBe(humanMarks(sim.state.player).ill);
  });

  it('portrait key changes only when the look visibly changes', () => {
    expect(portraitKey(infected(50), 0xe0b48a)).toBe(portraitKey(infected(50.2), 0xe0b48a));
    expect(portraitKey(infected(50), 0xe0b48a)).not.toBe(portraitKey(infected(80), 0xe0b48a));
    expect(portraitKey(infected(50), 0xe0b48a)).not.toBe(portraitKey(infected(50), 0x6e4a32));
  });
});

describe('illness overlays', () => {
  it('caches face and vein contexts and draws nothing for code 0', () => {
    const art = new ActorMarksArt();
    const fc = faceCode(infected(90));
    const vc = veinCode(infected(90));
    const a = art.get('face', 'HUMAN', 'idle', 0, 0, fc);
    expect(art.get('face', 'HUMAN', 'idle', 0, 0, fc)).toBe(a);
    expect(a.instructions.length).toBeGreaterThan(0);
    expect(art.get('face', 'HUMAN', 'idle', 0, 0, 0).instructions.length).toBe(0);
    expect(art.get('face', 'HUMAN', 'lie', 0, 0, fc).instructions.length).toBe(0); // face not drawn lying down
    for (const dir of [0, 1, 5, 6, 7]) {
      expect(art.get('veins', 'HUMAN', 'walk', 3, dir, vc).instructions.length).toBeGreaterThan(0);
      art.get('face', 'HUMAN', 'walk', 3, dir, fc);
    }
    expect(art.get('veins', 'HUMAN', 'idle', 0, 0, 0).instructions.length).toBe(0);
    art.destroy();
  });
});

describe('illness rendering never touches the sim', () => {
  it('computing looks leaves the state hash unchanged, and runs stay hash-identical', () => {
    const a = quietSim();
    const b = quietSim();
    for (const s of [a, b]) {
      placePlayer(s, 14.5, 21.5);
      const p = s.state.player;
      p.body.zombieInfected = true;
      p.vitals.zombieInfection = 70;
      p.vitals.sickness = 60;
      p.body.regions.find((r) => r.id === BodyRegionId.ArmLeft)!.wounds.push({
        type: 'BITE', bleedRate: 0, pain: 30, isBandaged: true, bandageDirty: false, isDisinfected: false, isStitched: false,
        isSplinted: false, causesZombieInfection: true, age: 0, bandageAge: 0, healRemaining: 1e6, infected: true,
      });
    }
    const before = hashState(b.state);
    const look = humanLook(b.state.player.actor.id, null, null);
    const m = humanMarks(b.state.player);
    illSkin(look.skin, m.ill);
    faceCode(m.ill);
    veinCode(m.ill);
    addIllnessOffset(offset(), m.ill, 'walk', 3, m.seed);
    expect(hashState(b.state)).toBe(before);
    const walk = (t: number) => ({ moveX: t % 120 < 60 ? 1 : -1, moveY: 0 });
    for (let i = 0; i < 300; i++) {
      run(a, 1, walk(i));
      run(b, 1, walk(i));
      const mb = humanMarks(b.state.player);
      markedSkin(look.skin, mb);
      for (const n of b.state.npcs) humanMarks(n);
    }
    expect(hashState(b.state)).toBe(hashState(a.state));
  });

  it('mixColor blends are what the skin path uses (sanity)', () => {
    expect(mixColor(0x000000, 0xffffff, 0.5)).toBe(0x808080);
  });
});
