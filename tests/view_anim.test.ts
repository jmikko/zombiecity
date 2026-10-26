import { describe, it, expect } from 'vitest';
import { advancePhase, canonicalDir, dir8, phaseFrame, selectPose, swingProgress, FRAME_COUNTS, type PoseInput } from '../src/view/anim/pose';
import { skeleton, project, BUILDS } from '../src/view/anim/skeleton';
import { charColor, humanLook, zombieLook } from '../src/view/anim/looks';

const base: PoseInput = {
  zombie: false, crawler: false, dead: false, lying: false, stance: 'STAND', speed: 0, phase: 0,
  swing: -1, lunge: -1, firearm: 'none', carrying: false, screaming: false,
};

describe('directions', () => {
  it('maps facing vectors to 8 directions', () => {
    expect(dir8(1, 0)).toBe(0);
    expect(dir8(1, 1)).toBe(1);
    expect(dir8(0, 1)).toBe(2);
    expect(dir8(-1, 0)).toBe(4);
    expect(dir8(0, -1)).toBe(6);
    expect(dir8(1, -0.01)).toBe(0);
  });

  it('draws 5 directions and mirrors the other 3 (screen x negated)', () => {
    const drawn = new Set<number>();
    for (let d = 0; d < 8; d++) {
      const c = canonicalDir(d);
      drawn.add(c.dir);
      if (!c.mirror) continue;
      // Mirror identity: projecting a forward point for d equals the mirrored canonical projection.
      const p = project([0.3, 0, 10], (d * Math.PI) / 4);
      const q = project([0.3, 0, 10], (c.dir * Math.PI) / 4);
      expect(p[0]).toBeCloseTo(-q[0], 6);
      expect(p[1]).toBeCloseTo(q[1], 6);
    }
    expect([...drawn].sort()).toEqual([0, 1, 5, 6, 7]);
  });
});

describe('pose selection', () => {
  it('idles when still, walks/runs by speed, sneaks crouched', () => {
    expect(selectPose(base).pose).toBe('idle');
    expect(selectPose({ ...base, speed: 2.8, phase: 0.5 })).toEqual({ pose: 'walk', frame: 4 });
    expect(selectPose({ ...base, speed: 4.6 }).pose).toBe('run');
    expect(selectPose({ ...base, stance: 'SNEAK', speed: 1.3 }).pose).toBe('sneak');
  });

  it('aims with the right weapon pose and swings through 4 frames', () => {
    expect(selectPose({ ...base, stance: 'AIM_STANCE', firearm: 'pistol' }).pose).toBe('aim_pistol');
    expect(selectPose({ ...base, stance: 'AIM_STANCE', firearm: 'long' }).pose).toBe('aim_gun');
    expect(selectPose({ ...base, stance: 'AIM_STANCE' }).pose).toBe('ready');
    const frames = [0.05, 0.3, 0.5, 0.7].map((s) => selectPose({ ...base, swing: s }).frame);
    expect(frames).toEqual([0, 1, 2, 3]);
  });

  it('death and lying win over everything; crawlers always crawl', () => {
    expect(selectPose({ ...base, dead: true, swing: 0.3 }).pose).toBe('dead');
    expect(selectPose({ ...base, lying: true }).pose).toBe('lie');
    expect(selectPose({ ...base, zombie: true, crawler: true }).pose).toBe('crawl');
    expect(selectPose({ ...base, zombie: true, lunge: 0.9 })).toEqual({ pose: 'zlunge', frame: 2 });
    expect(selectPose({ ...base, zombie: true, speed: 4.2 }).pose).toBe('run');
  });

  it('gait phase advances with distance and wraps', () => {
    expect(advancePhase(0.9, 0.23, 1.15)).toBeCloseTo(0.1, 6);
    expect(phaseFrame(0.999, 8)).toBe(7);
  });

  it('recovers melee swing progress from windup/cooldown', () => {
    const start = swingProgress(0.4, 1.0, 0);
    expect(start.progress).toBeCloseTo(0, 6);
    expect(start.duration).toBeCloseTo(1, 6);
    const impact = swingProgress(0.0001, 0.6001, 0);
    expect(impact.progress).toBeCloseTo(0.4, 3);
    expect(swingProgress(0, 0.3, 1).progress).toBeCloseTo(0.7, 6);
    expect(swingProgress(0, 0, 0).progress).toBe(-1);
  });
});

describe('skeletons', () => {
  it('walk cycle alternates the feet', () => {
    const a = skeleton('HUMAN', 'walk', 2);
    const b = skeleton('HUMAN', 'walk', 6);
    expect(a.ftL[0]).toBeGreaterThan(0.05);
    expect(a.ftR[0]).toBeLessThan(-0.05);
    expect(b.ftL[0]).toBeLessThan(-0.05);
    expect(b.ftR[0]).toBeGreaterThan(0.05);
  });

  it('crouches when sneaking and lies near the ground', () => {
    expect(skeleton('HUMAN', 'sneak', 0).head[2]).toBeLessThan(skeleton('HUMAN', 'idle', 0).head[2] - 5);
    for (const p of Object.values(skeleton('HUMAN', 'dead', 0))) expect(p[2]).toBeLessThan(8);
    expect(skeleton('CRAWLER', 'crawl', 3).head[2]).toBeLessThan(15);
  });

  it('brutes are bulkier than sprinters, and every pose has every joint', () => {
    expect(BUILDS.BRUTE.sh).toBeGreaterThan(BUILDS.SPRINTER.sh);
    for (const pose of Object.keys(FRAME_COUNTS) as (keyof typeof FRAME_COUNTS)[]) {
      for (let f = 0; f < FRAME_COUNTS[pose]; f++) {
        const s = skeleton('SHAMBLER', pose, f);
        expect(Object.keys(s).length).toBe(14);
        for (const p of Object.values(s)) for (const v of p) expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
});

describe('appearance', () => {
  it('is stable per id and varies across ids', () => {
    expect(humanLook(5, null, null)).toEqual(humanLook(5, null, null));
    const shirts = new Set(Array.from({ length: 40 }, (_, i) => humanLook(i, null, null).shirt));
    expect(shirts.size).toBeGreaterThan(4);
    expect(zombieLook(3, 'BRUTE', 0x9aa37e).build).toBe('BRUTE');
    expect(zombieLook(3, 'BRUTE', 0x9aa37e).zombie).toBe(true);
  });
});

describe('fire-charred bodies', () => {
  const rgb = (c: number): number[] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  it('leaves unburnt colours alone and darkens toward brown, then near black', () => {
    expect(charColor(0xd8b48c, 0)).toBe(0xd8b48c);
    const [r, g, b] = rgb(charColor(0xd8b48c, 0.4));
    expect(r).toBeGreaterThan(g);             // brown, not grey
    expect(g).toBeGreaterThan(b);
    expect(r).toBeLessThan(0xd8);
    const full = rgb(charColor(0xffffff, 1));
    expect(Math.max(...full)).toBeLessThanOrEqual(0x1c);
  });
});
