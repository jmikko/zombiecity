import { describe, it, expect } from 'vitest';
import { GAITS, gaitPose, newGaitTrack, stepGait } from '../src/view/anim/gait';

const DT = 1 / 60;
const dog = GAITS.FERAL_DOG;

/** Walks a track east at `speed` tiles/s for `frames` frames. */
function walk(speed: number, frames: number, t = newGaitTrack(0, 0)) {
  for (let i = 0; i < frames; i++) stepGait(t, t.x + speed * DT, t.y, DT, dog);
  return t;
}

describe('animal gaits', () => {
  it('a standing animal keeps its legs planted', () => {
    const t = newGaitTrack(3, 3);
    for (let i = 0; i < 30; i++) stepGait(t, 3, 3, DT, dog);
    const pose = gaitPose(dog, t);
    expect(t.amp).toBe(0);
    expect(pose.legs.every((l) => l.swing === 0 && l.lift === 0)).toBe(true);
    expect(pose.bob).toBe(0);
  });

  it('a walking dog swings its legs in diagonal pairs and the cycle follows the distance moved', () => {
    const t = walk(1, 30);
    expect(t.amp).toBeGreaterThan(0.9);
    const before = t.phase;
    walk(1, 6, t);                                       // 0.1 tiles
    expect((t.phase - before + 1) % 1).toBeCloseTo(0.1 / dog.stride, 5);
    t.phase = 0.25;
    const legs = gaitPose(dog, t).legs;
    expect(legs[0]!.swing).toBeCloseTo(legs[2]!.swing);  // hind far + front near
    expect(legs[1]!.swing).toBeCloseTo(legs[3]!.swing);  // hind near + front far
    expect(legs[0]!.swing).toBeCloseTo(-legs[1]!.swing);
  });

  it('a slow amble takes shorter steps; the stride fades out within half a second of stopping', () => {
    const slow = walk(0.2, 60);
    const fast = walk(3.8, 60);
    expect(slow.amp).toBeLessThan(0.5);
    expect(fast.amp).toBeCloseTo(1);
    // A render frame without a sim step must not freeze the legs mid-stride.
    stepGait(fast, fast.x, fast.y, DT, dog);
    expect(fast.amp).toBeGreaterThan(0.9);
    for (let i = 0; i < 30; i++) stepGait(fast, fast.x, fast.y, DT, dog);
    expect(fast.amp).toBeLessThan(0.1);                  // < 0.3 px of foot travel on a dog
  });

  it('a jump (spawn, load) is not a step', () => {
    const t = walk(1, 30);
    const phase = t.phase;
    stepGait(t, t.x + 40, t.y, DT, dog);
    expect(t.phase).toBe(phase);
    expect(t.amp).toBe(0);
  });

  it('rabbits hop: all feet leave the ground together', () => {
    const t = newGaitTrack(0, 0);
    for (let i = 0; i < 30; i++) stepGait(t, t.x + 2 * DT, 0, DT, GAITS.RABBIT);
    t.phase = 0.25;
    const pose = gaitPose(GAITS.RABBIT, t);
    expect(pose.bob).toBeGreaterThan(0.5);
    expect(new Set(pose.legs.map((l) => l.lift)).size).toBe(1);
  });
});
