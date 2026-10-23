import { describe, it, expect } from 'vitest';
import { createClock, advanceClock, getTimeOfDay, ambientLight, formatTime, TICKS_PER_SECOND } from '../src/core/clock';
import { Rng, hashSeed } from '../src/core/rng';
import { EventBus } from '../src/core/event_bus';
import { bytesToBase64, base64ToBytes } from '../src/core/base64';

describe('clock', () => {
  it('advances one game minute per real second at 60 Hz', () => {
    const c = createClock(1, 0, 0);
    for (let i = 0; i < TICKS_PER_SECOND; i++) advanceClock(c);
    expect(getTimeOfDay(c)).toEqual({ day: 1, hour: 0, minute: 1 });
  });

  it('rolls over days', () => {
    const c = createClock(1, 23, 59);
    advanceClock(c, 60);
    expect(getTimeOfDay(c)).toEqual({ day: 2, hour: 0, minute: 0 });
    expect(formatTime(c)).toBe('Day 2 00:00');
  });

  it('daylight is 1.0 at noon and 0.15 at midnight', () => {
    expect(ambientLight(createClock(1, 12, 0))).toBeCloseTo(1.0, 6);
    expect(ambientLight(createClock(1, 0, 0))).toBeCloseTo(0.15, 6);
    expect(ambientLight(createClock(1, 6, 0))).toBeCloseTo(0.575, 6);
  });
});

describe('rng', () => {
  it('is deterministic per seed and resumable from its state', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const seqA = Array.from({ length: 5 }, () => a.next());
    expect(Array.from({ length: 5 }, () => b.next())).toEqual(seqA);
    const c = new Rng(0);
    c.state = a.state;
    expect(c.next()).toBe(a.next());
    expect(new Rng(43).next()).not.toBe(seqA[0]);
  });

  it('int is inclusive and in range', () => {
    const r = new Rng(7);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(r.int(1, 3));
    expect([...seen].sort()).toEqual([1, 2, 3]);
    expect(hashSeed('abc')).toBe(hashSeed('abc'));
  });
});

describe('event bus', () => {
  it('delivers synchronously in subscription order and supports unsubscribe', () => {
    const bus = new EventBus<{ PING: number }>();
    const got: string[] = [];
    const off = bus.on('PING', (n) => got.push(`a${n}`));
    bus.on('PING', (n) => got.push(`b${n}`));
    bus.emit('PING', 1);
    off();
    bus.emit('PING', 2);
    expect(got).toEqual(['a1', 'b1', 'b2']);
  });
});

describe('base64', () => {
  it('round-trips arbitrary bytes', () => {
    for (const len of [0, 1, 2, 3, 4, 255]) {
      const bytes = new Uint8Array(len).map((_, i) => (i * 37) & 255);
      expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
    }
  });
});
