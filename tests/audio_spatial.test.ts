import { describe, it, expect } from 'vitest';
import { spatialize, SFX_FOR } from '../src/view/audio/spatial';
import { SOUND_RADII } from '../src/sim/events';

describe('audio routing', () => {
  const me = { x: 10, y: 10, z: 0 };

  it('maps every simulated sound type to a recipe (or an explicit handler)', () => {
    for (const t of Object.keys(SOUND_RADII)) expect(t in SFX_FOR).toBe(true);
    expect(SFX_FOR.GUNSHOT_9MM).toBe('gunshot');
  });

  it('gets quieter with distance and floors, and silent beyond reach', () => {
    const near = spatialize(me, { x: 11, y: 10, z: 0 }, 80)!;
    const far = spatialize(me, { x: 40, y: 10, z: 0 }, 80)!;
    expect(near.gain).toBeGreaterThan(far.gain);
    const upstairs = spatialize(me, { x: 11, y: 10, z: 1 }, 80)!;
    expect(upstairs.gain).toBeCloseTo(near.gain * 0.6, 6);
    expect(spatialize(me, { x: 25, y: 10, z: 0 }, 5)).toBeNull();          // a footstep 15 tiles away
  });

  it('pans with screen x (world x - y)', () => {
    expect(spatialize(me, { x: 14, y: 10, z: 0 }, 20)!.pan).toBeGreaterThan(0);   // east = screen right
    expect(spatialize(me, { x: 10, y: 14, z: 0 }, 20)!.pan).toBeLessThan(0);      // south = screen left
    expect(spatialize(me, { x: 13, y: 13, z: 0 }, 20)!.pan).toBeCloseTo(0);       // straight down the screen
  });
});
