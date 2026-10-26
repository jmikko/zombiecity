import { describe, it, expect } from 'vitest';
import { lampLevel, sunlitTint, visibleLight, type LightRig } from '../src/view/light/light_math';
import { WALL_DECOR_VARIANTS, wallDecorOf } from '../src/view/art/variants';
import { sunPool } from '../src/view/tile_rules';
import { computeCutaway, isCut } from '../src/view/cutaway';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { paintInterior, paintRoof, setOpening, wallRect } from '../src/sim/world/world_builder';
import { FloorMat, WallMat } from '../src/data/materials';

const rig = (ambient: number): LightRig => ({
  ambient, lamp: lampLevel(ambient), grade: [0.66, 0.76, 1],
  eye: { x: 5, y: 5, z: 0, fx: 1, fy: 0 }, range: 10, coneHalf: 1.7, beam: null,
});

describe('night lighting', () => {
  it('lamps only show once daylight fades', () => {
    expect(lampLevel(1)).toBe(0);
    expect(lampLevel(0.15)).toBe(1);
  });

  it('a powered room at night is warm and brighter than an unpowered one', () => {
    const dark = visibleLight(rig(0.15), 5.5, 5.5, 0, true, false);
    const lamp = visibleLight(rig(0.15), 5.5, 5.5, 0, true, true);
    expect(lamp[0]).toBeGreaterThan(dark[0] * 1.5);
    expect(lamp[0]).toBeGreaterThan(lamp[2]);
    expect(visibleLight(rig(1), 5.5, 5.5, 0, true, true)).toEqual(visibleLight(rig(1), 5.5, 5.5, 0, true, false));
  });

  it('sunlit tint moves toward warm light and leaves k = 0 untouched', () => {
    expect(sunlitTint(0x404040, 0)).toBe(0x404040);
    const t = sunlitTint(0x404040, 1);
    expect(t >> 16).toBe(255);
    expect(t & 0xff).toBeLessThan(255);
  });
});

describe('interiors', () => {
  const house = (): WorldGrid => {
    const w = new WorldGrid(1, 1);
    const r = { x0: 4, y0: 4, x1: 10, y1: 10 };
    paintInterior(w, r, 0, FloorMat.WOOD, 3);
    wallRect(w, r, 0, WallMat.SIDING);
    setOpening(w, { x: 6, y: 4, z: 0, edge: 'N' }, 'WINDOW', WallMat.SIDING);
    setOpening(w, { x: 4, y: 7, z: 0, edge: 'W' }, 'WINDOW', WallMat.SIDING);
    paintRoof(w, r, 1, FloorMat.ROOF, 3);
    paintRoof(w, { x0: 11, y0: 4, x1: 16, y1: 10 }, 1, FloorMat.ROOF, 4);
    return w;
  };

  it('sun pools by the windows facing the sun, fading one tile further in', () => {
    const w = house();
    expect(sunPool(w, 6, 4, 0, 0, 1)).toBeCloseTo(1);
    expect(sunPool(w, 6, 5, 0, 0, 1)).toBeCloseTo(0.5);
    expect(sunPool(w, 6, 6, 0, 0, 1)).toBe(0);
    expect(sunPool(w, 4, 7, 0, 0, 1)).toBe(0);
    expect(sunPool(w, 4, 7, 0, 0.9, 0)).toBeCloseTo(0.9);
  });

  it('decorates about one wall in five with a valid variant', () => {
    let n = 0;
    for (let i = 0; i < 500; i++) {
      const d = wallDecorOf(i, i * 3, i % 2 ? 'N' : 'W');
      if (d >= 0) { n++; expect(d).toBeLessThan(WALL_DECOR_VARIANTS); }
    }
    expect(n).toBeGreaterThan(60);
    expect(n).toBeLessThan(150);
  });

  it('indoors only the viewer’s building is cut; the neighbour is never holed', () => {
    const w = house();
    const c = computeCutaway(w, 9.5, 6.5, 0);
    expect(c.active).toBe(true);
    expect(isCut(w, c, 6, 6, 1)).toBe(true);
    expect(isCut(w, c, 11, 6, 1)).toBe(false);
  });
});
