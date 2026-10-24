import { describe, it, expect } from 'vitest';
import {
  nextAngle, worldToCamera, cameraToWorld, rotateVector, unrotateVector,
  worldToRotatedScreen, rotateEdge, rotatedDepthKey, tileToCamera, vehicleAngle,
  stairCameraDir, STAIR_DIRS, type ViewAngle,
} from '../src/view/view_rotation';
import { worldToScreen, DepthLayer } from '../src/core/iso_math';
import { actionFor, defaultPrefs, loadPrefs, DEFAULT_BINDINGS } from '../src/view/prefs';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { TileFlags } from '../src/core/types';
import { RoofCache } from '../src/view/tile_scan';
import { furnCode, stairCode } from '../src/view/tex_codes';

describe('view rotation math', () => {
  it('cycles angles with nextAngle', () => {
    expect(nextAngle(0, 1)).toBe(1);
    expect(nextAngle(1, 1)).toBe(2);
    expect(nextAngle(2, 1)).toBe(3);
    expect(nextAngle(3, 1)).toBe(0);
    expect(nextAngle(0, -1)).toBe(3);
    expect(nextAngle(3, -1)).toBe(2);
    expect(nextAngle(2, -1)).toBe(1);
    expect(nextAngle(1, -1)).toBe(0);
  });

  it('transforms continuous world coordinates to camera and round-trips for all 4 angles', () => {
    const angles: ViewAngle[] = [0, 1, 2, 3];
    const points = [{ x: 14.5, y: 18.2 }, { x: 0, y: 0 }, { x: -5, y: 12 }];

    for (const a of angles) {
      for (const p of points) {
        const cam = worldToCamera(p.x, p.y, a);
        const back = cameraToWorld(cam.u, cam.v, a);
        expect(back.x).toBeCloseTo(p.x);
        expect(back.y).toBeCloseTo(p.y);
      }
    }
  });

  it('unrotates screen movement vectors so Up moves screen-up in every angle', () => {
    for (const a of [0, 1, 2, 3] as ViewAngle[]) {
      const w = unrotateVector(-1, -1, a);
      const cam = rotateVector(w.x, w.y, a);
      expect(cam.u).toBeCloseTo(-1);
      expect(cam.v).toBeCloseTo(-1);
    }
  });

  it('matches default worldToScreen at angle 0', () => {
    const s0 = worldToScreen(10, 20, 1);
    const sr = worldToRotatedScreen(10, 20, 1, 0);
    expect(sr).toEqual(s0);
  });

  it('maps edges correctly so that 180° rotation flips front and back faces', () => {
    const e0 = rotateEdge(10, 10, 'N', 0);
    expect(e0).toEqual({ u: 10, v: 10, edge: 'N', faceX: 10, faceY: 10 });

    const e2 = rotateEdge(10, 10, 'N', 2);
    expect(e2.faceX).toBe(10);
    expect(e2.faceY).toBe(9);
    expect(e2.edge).toBe('N');
  });

  it('computes rotated depth keys strictly increasing with camera-space u + v', () => {
    const k0 = rotatedDepthKey(10, 10, 0, DepthLayer.ACTOR, 0);
    const k1 = rotatedDepthKey(10, 11, 0, DepthLayer.ACTOR, 0);
    expect(k1).toBeGreaterThan(k0);

    const rBack = rotatedDepthKey(10, 11, 0, DepthLayer.ACTOR, 2);
    const rFront = rotatedDepthKey(10, 9, 0, DepthLayer.ACTOR, 2);
    expect(rFront).toBeGreaterThan(rBack);
  });

  it('ensures Q and E are strictly assigned to rotateLeft and rotateRight', () => {
    const prefs = defaultPrefs();
    expect(DEFAULT_BINDINGS.rotateLeft).toBe('KeyQ');
    expect(DEFAULT_BINDINGS.rotateRight).toBe('KeyE');
    expect(DEFAULT_BINDINGS.sprint).toBe('ShiftLeft');
    expect(DEFAULT_BINDINGS.sneak).toBe('KeyC');
    expect(DEFAULT_BINDINGS.interact).toBe('KeyF');

    expect(actionFor(prefs, 'KeyQ')).toBe('rotateLeft');
    expect(actionFor(prefs, 'KeyE')).toBe('rotateRight');
    expect(actionFor(prefs, 'ShiftLeft')).toBe('sprint');
    expect(actionFor(prefs, 'KeyF')).toBe('interact');
    expect(actionFor(prefs, 'KeyC')).toBe('sneak');
  });

  it('migrates legacy preferences to ensure sprint and other actions never collide with KeyQ or KeyE', () => {
    const fakeStorage = new Map<string, string>();
    fakeStorage.set('zombiecity.prefs.v2', JSON.stringify({
      bindings: { sprint: 'KeyQ', sneak: 'KeyQ', interact: 'KeyE' },
    }));
    const mockStorage = {
      getItem: (k: string) => fakeStorage.get(k) ?? null,
      setItem: (k: string, v: string) => fakeStorage.set(k, v),
      removeItem: (k: string) => fakeStorage.delete(k),
      clear: () => fakeStorage.clear(),
      key: () => null,
      length: 0,
    };
    const orig = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true });
    try {
      const p = loadPrefs();
      expect(p.bindings.rotateLeft).toBe('KeyQ');
      expect(p.bindings.rotateRight).toBe('KeyE');
      expect(p.bindings.sprint).toBe('ShiftLeft');
      expect(p.bindings.sneak).toBe('KeyC');
      expect(p.bindings.interact).toBe('KeyF');
    } finally {
      if (orig) Object.defineProperty(globalThis, 'localStorage', orig);
    }
  });

  it('maps integer tile bounds to camera space containing all interior points', () => {
    const angles: ViewAngle[] = [0, 1, 2, 3];
    const tiles = [{ x: 10, y: 15 }, { x: 0, y: 0 }, { x: 25, y: 8 }];
    for (const a of angles) {
      for (const t of tiles) {
        const cam = tileToCamera(t.x, t.y, a);
        for (const s of [0.0, 0.25, 0.5, 0.75, 1.0]) {
          for (const v of [0.0, 0.25, 0.5, 0.75, 1.0]) {
            const pt = worldToCamera(t.x + s, t.y + v, a);
            expect(pt.u).toBeGreaterThanOrEqual(cam.u - 0.0001);
            expect(pt.u).toBeLessThanOrEqual(cam.u + 1.0001);
            expect(pt.v).toBeGreaterThanOrEqual(cam.v - 0.0001);
            expect(pt.v).toBeLessThanOrEqual(cam.v + 1.0001);
          }
        }
      }
    }
  });

  it('guarantees seamless roof corner heights between adjacent tiles across all 4 angles', () => {
    const world = new WorldGrid(1, 1);
    // Build a 6x6 test roof from (10, 10) to (15, 15)
    for (let x = 10; x <= 15; x++) {
      for (let y = 10; y <= 15; y++) {
        world.addFlags(x, y, 1, TileFlags.ROOF);
      }
    }
    const cache = new RoofCache();
    for (const a of [0, 1, 2, 3] as ViewAngle[]) {
      for (let x = 10; x <= 15; x++) {
        for (let y = 10; y <= 15; y++) {
          const r = cache.at(world, x, y, 1, a);
          // Check neighbor in camera +u direction
          const dU = cameraToWorld(1, 0, a);
          const nxU = x + dU.x;
          const nyU = y + dU.y;
          if (nxU >= 10 && nxU <= 15 && nyU >= 10 && nyU <= 15) {
            const rNeighbor = cache.at(world, nxU, nyU, 1, a);
            // Current tile's NE corner touches neighbor's NW corner
            expect(r.ne).toBe(rNeighbor.nw);
            // Current tile's SE corner touches neighbor's SW corner
            expect(r.se).toBe(rNeighbor.sw);
          }
          // Check neighbor in camera +v direction
          const dV = cameraToWorld(0, 1, a);
          const nxV = x + dV.x;
          const nyV = y + dV.y;
          if (nxV >= 10 && nxV <= 15 && nyV >= 10 && nyV <= 15) {
            const rNeighborV = cache.at(world, nxV, nyV, 1, a);
            // Current tile's SW corner touches neighbor's NW corner
            expect(r.sw).toBe(rNeighborV.nw);
            // Current tile's SE corner touches neighbor's NE corner
            expect(r.se).toBe(rNeighborV.ne);
          }
        }
      }
    }
  });

  it('generates unique texture codes for all furniture angles and tones', () => {
    const codes = new Set<number>();
    for (let id = 1; id <= 45; id++) {
      for (let t = 0; t < 2; t++) {
        for (let a = 0; a < 4; a++) {
          const c = furnCode(id, t, a);
          expect(codes.has(c)).toBe(false);
          codes.add(c);
        }
      }
    }
    expect(codes.size).toBe(45 * 2 * 4);
  });

  it('determines vehicle orientation on East-West vs North-South roads', () => {
    const ROAD = 12;
    const GRASS = 2;
    const isRoad = (m: number): boolean => m === ROAD;

    // East-West road: neighbors along X are road, neighbors along Y are grass
    const ewGrid = (_x: number, y: number): number => (y === 5 ? ROAD : GRASS);
    expect(vehicleAngle(isRoad, ewGrid, 10, 5, 0)).toBe(0);
    expect(vehicleAngle(isRoad, ewGrid, 10, 5, 1)).toBe(1);
    expect(vehicleAngle(isRoad, ewGrid, 10, 5, 2)).toBe(2);
    expect(vehicleAngle(isRoad, ewGrid, 10, 5, 3)).toBe(3);

    // North-South road: neighbors along Y are road, neighbors along X are grass
    const nsGrid = (x: number, _y: number): number => (x === 10 ? ROAD : GRASS);
    expect(vehicleAngle(isRoad, nsGrid, 10, 5, 0)).toBe(3);
    expect(vehicleAngle(isRoad, nsGrid, 10, 5, 1)).toBe(0);
    expect(vehicleAngle(isRoad, nsGrid, 10, 5, 2)).toBe(1);
    expect(vehicleAngle(isRoad, nsGrid, 10, 5, 3)).toBe(2);

    // Off-road / intersection
    const yardGrid = (): number => GRASS;
    expect(vehicleAngle(isRoad, yardGrid, 10, 5, 0)).toBe(0);
    expect(vehicleAngle(isRoad, yardGrid, 10, 5, 1)).toBe(1);
  });

  it('maps stair ascension directions across all 4 camera angles', () => {
    expect(stairCameraDir('N', 0)).toBe('N');
    expect(stairCameraDir('N', 1)).toBe('W');
    expect(stairCameraDir('N', 2)).toBe('S');
    expect(stairCameraDir('N', 3)).toBe('E');

    expect(stairCameraDir('S', 0)).toBe('S');
    expect(stairCameraDir('S', 1)).toBe('E');
    expect(stairCameraDir('S', 2)).toBe('N');
    expect(stairCameraDir('S', 3)).toBe('W');

    expect(stairCameraDir('E', 0)).toBe('E');
    expect(stairCameraDir('E', 1)).toBe('N');
    expect(stairCameraDir('E', 2)).toBe('W');
    expect(stairCameraDir('E', 3)).toBe('S');

    expect(stairCameraDir('W', 0)).toBe('W');
    expect(stairCameraDir('W', 1)).toBe('S');
    expect(stairCameraDir('W', 2)).toBe('E');
    expect(stairCameraDir('W', 3)).toBe('N');
  });

  it('encodes unique numeric texture codes for all stair directions, tiles, and tones', () => {
    const codes = new Set<number>();
    for (let di = 0; di < STAIR_DIRS.length; di++) {
      for (let k = 0; k < 3; k++) {
        for (let t = 0; t < 2; t++) {
          const c = stairCode(di, k, t);
          expect(codes.has(c)).toBe(false);
          codes.add(c);
        }
      }
    }
    expect(codes.size).toBe(4 * 3 * 2);
  });
});
