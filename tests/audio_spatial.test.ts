import { describe, it, expect } from 'vitest';
import { spatialize, SFX_FOR } from '../src/view/audio/spatial';
import { SOUND_RADII } from '../src/sim/events';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { setEdgeStructure } from '../src/sim/world/tile_flags';

describe('audio routing and 3D spatialization', () => {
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
    expect(spatialize(me, { x: 25, y: 10, z: 0 }, 5)).toBeNull(); // a footstep 15 tiles away
  });

  it('pans with screen x (world x - y)', () => {
    expect(spatialize(me, { x: 14, y: 10, z: 0 }, 20)!.pan).toBeGreaterThan(0); // east = screen right
    expect(spatialize(me, { x: 10, y: 14, z: 0 }, 20)!.pan).toBeLessThan(0); // south = screen left
    expect(spatialize(me, { x: 13, y: 13, z: 0 }, 20)!.pan).toBeCloseTo(0); // straight down the screen
  });

  it('calculates 3D coordinates for headphone listener (x=right, y=up, -z=front, +z=back)', () => {
    // East (+x) is screen right and slightly down
    const east = spatialize(me, { x: 14, y: 10, z: 0 }, 20)!;
    expect(east.x).toBeGreaterThan(0); // in right ear

    // South (+y) is screen left and slightly down
    const south = spatialize(me, { x: 10, y: 14, z: 0 }, 20)!;
    expect(south.x).toBeLessThan(0); // in left ear

    // Straight up the screen (North-West, dx = -4, dy = -4): in front of listener (-z)
    const inFront = spatialize(me, { x: 6, y: 6, z: 0 }, 20)!;
    expect(inFront.x).toBeCloseTo(0);
    expect(inFront.z).toBeLessThan(0); // ahead / front
    expect(inFront.cutoff).toBe(20000); // crisp high frequencies

    // Straight down the screen (South-East, dx = +4, dy = +4): behind listener (+z)
    const behind = spatialize(me, { x: 14, y: 14, z: 0 }, 20)!;
    expect(behind.x).toBeCloseTo(0);
    expect(behind.z).toBeGreaterThan(0); // behind
    expect(behind.cutoff).toBeLessThan(1200); // shadowed by ear flap
    expect(behind.gain).toBeLessThan(inFront.gain); // rear level attenuation

    // Upstairs vs Downstairs elevation
    const upstairs = spatialize(me, { x: 10, y: 10, z: 1 }, 20)!;
    expect(upstairs.y).toBeGreaterThan(0);
    const downstairs = spatialize({ x: 10, y: 10, z: 1 }, { x: 10, y: 10, z: 0 }, 20)!;
    expect(downstairs.y).toBeLessThan(0);
  });

  it('rotates 3D acoustic frame with camera view angle', () => {
    // In default NW view (0), world (-4, -4) is straight UP the screen
    const defaultFront = spatialize(me, { x: 6, y: 6, z: 0 }, 20, { viewAngle: 0 })!;
    expect(defaultFront.z).toBeLessThan(0);

    // In NE view (1, rotated 90° CW), what was screen right (+4, -4) becomes straight UP the screen
    const rotatedFront = spatialize(me, { x: 14, y: 6, z: 0 }, 20, { viewAngle: 1 })!;
    expect(rotatedFront.z).toBeLessThan(0);
    expect(rotatedFront.x).toBeCloseTo(0);
  });

  it('supports character-facing orientation mode', () => {
    // Character facing East (1, 0)
    const facingEast = { x: 1, y: 0 };

    // Sound to the East is in front of character
    const front = spatialize(me, { x: 14, y: 10, z: 0 }, 20, { orientation: 'character', facing: facingEast })!;
    expect(front.z).toBeLessThan(0);
    expect(front.x).toBeCloseTo(0);

    // Sound to the West is behind character
    const rear = spatialize(me, { x: 6, y: 10, z: 0 }, 20, { orientation: 'character', facing: facingEast })!;
    expect(rear.z).toBeGreaterThan(0);
    expect(rear.x).toBeCloseTo(0);

    // Sound to the South is to character's right
    const right = spatialize(me, { x: 10, y: 14, z: 0 }, 20, { orientation: 'character', facing: facingEast })!;
    expect(right.x).toBeGreaterThan(0);
  });

  it('applies lowpass occlusion cutoff and muffles sounds through walls', () => {
    const world = new WorldGrid(1, 1);
    // Build a solid wall at x=12, edge 'W'
    setEdgeStructure(world, { x: 12, y: 10, z: 0, edge: 'W' }, 'WALL', 1);

    const clear = spatialize(me, { x: 11, y: 10, z: 0 }, 20, { world })!;
    expect(clear.cutoff).toBe(20000);

    const occluded = spatialize(me, { x: 14, y: 10, z: 0 }, 20, { world })!;
    expect(occluded.cutoff).toBeLessThan(3000);
    expect(occluded.gain).toBeLessThan(clear.gain);
  });
});
