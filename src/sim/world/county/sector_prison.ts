import { TileFlags } from '../../../core/types';
import { FloorMat, WallMat } from '../../../data/materials';
import { L } from '../../../data/rooms_registry';
import type { Rect } from '../world_builder';
import { addBuilding, lr, setFloor, ROAD_A, ROAD_B, type SectorCtx } from './sector_common';
import { fenceRect, prop } from './sector_props';
import { carveCellBlock } from './prison_blocks';

/**
 * The state prison: a double perimeter (chain-link outer fence, concrete inner
 * wall) with gates only where the access road comes in, guard towers on the
 * corners and by the gates, two cell blocks facing a dirt exercise yard, the
 * administration building (reception, armory, guard lockers; warden's office
 * upstairs) and the mess hall with the infirmary. Road bands stay clear: every
 * building sits in one quadrant around the [43, 50) cross.
 */

const TOWER_LOOT = { rolls: [1, 2] as [number, number], entries: [L('ShotgunShells', 2, 3, 8), L('Ammo9mm', 2, 6, 12), L('Flashlight', 1), L('Battery', 1), L('Cigarettes', 1, 1, 2)] };
export const PRISON_OUTER: Rect = { x0: 6, y0: 6, x1: 90, y1: 90 };
export const PRISON_WALL: Rect = { x0: 9, y0: 9, x1: 87, y1: 87 };

const inBand = (v: number): boolean => v >= ROAD_A - 1 && v < ROAD_B + 1;

/** Gate gaps: only on the sides the county road actually enters from. */
function gates(ctx: SectorCtx, r: Rect): (x: number, y: number) => boolean {
  const roads = ctx.sp.roads;
  const lx = (x: number): number => x - ctx.ox;
  const ly = (y: number): number => y - ctx.oy;
  return (x, y) => (inBand(lx(x)) && ((roads.N && y === r.y0) || (roads.S && y === r.y1 - 1)))
    || (inBand(ly(y)) && ((roads.W && x === r.x0) || (roads.E && x === r.x1 - 1)));
}

/** Does the county road band (painted before the compound) cover this local tile? */
function onRoad(ctx: SectorCtx, lx: number, ly: number): boolean {
  const r = ctx.sp.roads;
  return (inBand(lx) && ((r.N && ly < ROAD_B + 1) || (r.S && ly >= ROAD_A - 1))) || (inBand(ly) && ((r.W && lx < ROAD_B + 1) || (r.E && lx >= ROAD_A - 1)));
}

function paintArea(ctx: SectorCtx, r: Rect, mat: number): void {
  for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) {
    if (onRoad(ctx, x - ctx.ox, y - ctx.oy) || ctx.world.get('floorId', x, y, 0) === FloorMat.WATER) continue;
    if (!ctx.world.has(x, y, 0, TileFlags.BLOCKS_MOVEMENT | TileFlags.INTERIOR_TILE)) setFloor(ctx.world, x, y, mat);
  }
}

export function genPrison(ctx: SectorCtx): void {
  const R = (r: Rect): Rect => lr(ctx, r.x0, r.y0, r.x1, r.y1);
  const outer = R(PRISON_OUTER);
  const wall = R(PRISON_WALL);
  paintArea(ctx, outer, FloorMat.GRAVEL);
  paintArea(ctx, wall, FloorMat.CONCRETE);
  // Exercise yards between the cell blocks and the road cross.
  paintArea(ctx, lr(ctx, 13, 27, 40, 40), FloorMat.DIRT);
  paintArea(ctx, lr(ctx, 54, 27, 83, 40), FloorMat.DIRT);
  fenceRect(ctx, outer, WallMat.CHAINLINK, gates(ctx, outer));
  fenceRect(ctx, wall, WallMat.CONCRETE, gates(ctx, wall));

  const cells = ctx.rng.chance(0.5) ? 7 : 6;
  carveCellBlock(ctx, ctx.ox + 13, ctx.oy + 14, cells);
  carveCellBlock(ctx, ctx.ox + 55, ctx.oy + 14, cells);
  const aw = ctx.rng.int(13, 15);
  const ah = ctx.rng.int(11, 13);
  addBuilding(ctx, 'PRISON_ADMIN', lr(ctx, 40 - aw - 2, 55, 38, 55 + ah), 'N');
  const sw = ctx.rng.int(15, 16);
  const sh = ctx.rng.int(12, 14);
  addBuilding(ctx, 'PRISON_SERVICES', lr(ctx, 55, 56, 55 + sw, 56 + sh), 'N');

  // Watchtowers on the inner corners and flanking every gate; yard benches.
  for (const [x, y] of [[11, 11], [84, 11], [11, 84], [84, 84]] as const) prop(ctx, 'GUARD_TOWER', ctx.ox + x, ctx.oy + y, TOWER_LOOT);
  const r = ctx.sp.roads;
  const flank: [number, number][] = [];
  if (r.N) flank.push([ROAD_A - 3, 11], [ROAD_B + 2, 11]);
  if (r.S) flank.push([ROAD_A - 3, 84], [ROAD_B + 2, 84]);
  if (r.W) flank.push([11, ROAD_A - 3], [11, ROAD_B + 2]);
  if (r.E) flank.push([84, ROAD_A - 3], [84, ROAD_B + 2]);
  for (const [x, y] of flank) prop(ctx, 'GUARD_TOWER', ctx.ox + x, ctx.oy + y, TOWER_LOOT);
  for (const [x, y] of flank) prop(ctx, 'SANDBAGS', ctx.ox + x + (x < 48 ? 1 : -1), ctx.oy + y + (y < 48 ? 1 : -1));
  for (let i = 0; i < 6; i++) {
    const west = i % 2 === 0;
    prop(ctx, 'PICNIC_TABLE', ctx.ox + ctx.rng.int(west ? 15 : 56, west ? 38 : 81), ctx.oy + ctx.rng.int(30, 38));
  }
  for (let i = 0; i < 2; i++) prop(ctx, ctx.rng.chance(0.5) ? 'VAN' : 'CAR_POLICE', ctx.ox + ctx.rng.int(15, 37), ctx.oy + ctx.rng.int(72, 82));
}
