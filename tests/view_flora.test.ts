import { describe, it, expect } from 'vitest';
import {
  COVER_LEAVES, COVER_PATCHY_SNOW, COVER_SNOW, COVER_VARIANTS, TREE_VARIANTS,
  foliageFor, groundCoverOf, isConifer, seasonPhase, treeHalfWidthPx, treeHeightPx, treeVariantOf,
} from '../src/view/art/flora';
import { roadLineAxis } from '../src/view/art/variants';
import { computeCutaway, tallOccludes, type Cutaway } from '../src/view/cutaway';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { paintRoof } from '../src/sim/world/world_builder';
import { FloorMat } from '../src/data/materials';

const cut = (pu: number, pv: number, level = 0): Cutaway =>
  ({ active: false, level, buildingId: 0, px: pu, py: pv, pu, pv, nearBuildingId: 0, occluders: [] });

describe('flora', () => {
  it('picks a stable tree per tile, favouring conifers in forests', () => {
    expect(treeVariantOf(10, 20, false)).toBe(treeVariantOf(10, 20, false));
    let forestConifers = 0;
    let openConifers = 0;
    for (let i = 0; i < 400; i++) {
      if (isConifer(TREE_VARIANTS[treeVariantOf(i, i * 7, true)]!.species)) forestConifers++;
      if (isConifer(TREE_VARIANTS[treeVariantOf(i, i * 7, false)]!.species)) openConifers++;
    }
    expect(forestConifers).toBeGreaterThan(openConifers * 2);
    for (let v = 0; v < TREE_VARIANTS.length; v++) {
      expect(treeHeightPx(v)).toBeGreaterThan(100);
      // The baked frame is ±80 px; clumps reach ~1.18× the crown half-width.
      expect(treeHalfWidthPx(v) * 1.18).toBeLessThan(80);
    }
  });

  it('follows the sim calendar: day 1 is early autumn, winter is bare, conifers keep needles', () => {
    expect(seasonPhase(1)).toBe(0);
    expect(seasonPhase(16)).toBe(1);
    expect(seasonPhase(31)).toBe(2);
    expect(seasonPhase(120)).toBe(7);
    expect(seasonPhase(121)).toBe(0);
    expect(foliageFor('OAK', 3).density).toBe(0);
    expect(foliageFor('OAK', 3).snow).toBeGreaterThan(0);
    expect(foliageFor('SPRUCE', 3).density).toBe(1);
    expect(foliageFor('OAK', 6).snow).toBe(0);
  });

  it('covers the ground with leaves in autumn and snow in winter, keeping roads readable', () => {
    const kinds = (phase: number, natural: boolean, road = false): Set<number> => {
      const s = new Set<number>();
      for (let i = 0; i < 300; i++) {
        const c = groundCoverOf(phase, natural, i, i * 3, road);
        s.add(c < 0 ? -1 : Math.floor(c / COVER_VARIANTS));
      }
      return s;
    };
    expect(kinds(3, true)).toEqual(new Set([COVER_SNOW]));
    expect(kinds(3, false, true).has(COVER_SNOW)).toBe(false);
    expect(kinds(2, true).has(COVER_PATCHY_SNOW)).toBe(true);
    expect(kinds(1, true).has(COVER_LEAVES)).toBe(true);
    expect(kinds(1, false)).toEqual(new Set([-1]));
    expect(kinds(6, true)).toEqual(new Set([-1]));
  });
});

describe('road lines', () => {
  it('run along the long axis of the road band', () => {
    const eastWest = (_dx: number, dy: number): boolean => Math.abs(dy) <= 2;
    expect(roadLineAxis(eastWest)).toBe(0);
    expect(roadLineAxis((dx, dy) => eastWest(dy, dx))).toBe(1);
  });
});

describe('occlusion fading', () => {
  it('fades a tree only when its crown covers the viewer', () => {
    const c = cut(10, 10);
    expect(tallOccludes(c, 11, 11, 0, 170, 60)).toBe(true);
    expect(tallOccludes(c, 8, 8, 0, 170, 60)).toBe(false);
    expect(tallOccludes(c, 15, 7, 0, 170, 60)).toBe(false);
    expect(tallOccludes(c, 16, 16, 0, 170, 60)).toBe(false);
  });

  it('finds the building whose roof hides the viewer, and none when nothing is in front', () => {
    const world = new WorldGrid(1, 1);
    paintRoof(world, { x0: 12, y0: 12, x1: 18, y1: 18 }, 1, FloorMat.ROOF, 7);
    expect(computeCutaway(world, 10.5, 10.5, 0).occluders).toEqual([7]);
    expect(computeCutaway(world, 25.5, 4.5, 0).occluders).toEqual([]);
  });
});
