import type { EdgeRef } from '../../../core/types';
import { FloorMat, WallMat } from '../../../data/materials';
import { ROOMS } from '../../../data/buildings_registry';
import type { BuildingPlan, RoomPlan } from '../building_gen';
import { EDGE_MASKS } from '../tile_flags';
import { paintInterior, paintRoof, setOpening, wallHorizontal, wallRect, wallVertical, type Rect } from '../world_builder';
import type { SectorCtx } from './sector_common';

/**
 * Prison cell block: a concrete hall with a row of 3 x 3 cells along each long
 * wall facing a 4-tile corridor through steel bars (block movement, never
 * sight), a metal door per cell (most left open when the power failed, some
 * still locked), a sally port into the yard in the middle of the south row
 * and a guard post at the east end. Rooms are registered for the furnisher.
 */

export const CELL = 3;
export const CORRIDOR = 4;
export const BLOCK_DEPTH = CELL * 2 + CORRIDOR;
export const GUARD_POST = 4;

/** Width for k cells per row (plus the guard post). */
export const blockWidth = (k: number): number => k * CELL + GUARD_POST;

export function carveCellBlock(ctx: SectorCtx, x0: number, y0: number, cells: number): BuildingPlan {
  const { world, rng } = ctx;
  const id = ctx.nextBuildingId++;
  const rect: Rect = { x0, y0, x1: x0 + blockWidth(cells), y1: y0 + BLOCK_DEPTH };
  const gx = rect.x1 - GUARD_POST;
  const yc0 = y0 + CELL;
  const yc1 = rect.y1 - CELL;
  const rooms: RoomPlan[] = [];
  const doors: EdgeRef[] = [];
  const room = (r: Rect, type: RoomPlan['type']): void => {
    rooms.push({ rect: r, z: 0, type });
    paintInterior(world, r, 0, ROOMS[type].floor, id);
  };
  paintInterior(world, rect, 0, FloorMat.CONCRETE, id);
  wallRect(world, rect, 0, WallMat.CONCRETE);
  wallVertical(world, gx, y0, rect.y1, 0, WallMat.CONCRETE);
  room({ x0, y0: yc0, x1: gx, y1: yc1 }, 'CELL_BLOCK');
  room({ x0: gx, y0, x1: rect.x1, y1: rect.y1 }, 'LOCKER_ROOM');
  const port = Math.floor(cells / 2);
  for (let i = 0; i < cells; i++) {
    const cx = x0 + i * CELL;
    if (i > 0) {
      wallVertical(world, cx, y0, yc0, 0, WallMat.CONCRETE);
      wallVertical(world, cx, yc1, rect.y1, 0, WallMat.CONCRETE);
    }
    for (const [fy, cy0, cy1] of [[yc0, y0, yc0], [yc1, yc1, rect.y1]] as const) {
      const r: Rect = { x0: cx, y0: cy0, x1: cx + CELL, y1: cy1 };
      if (fy === yc1 && i === port) {
        // Sally port: an open bay from the corridor to the yard door.
        room(r, 'CELL_BLOCK');
        const out: EdgeRef = { x: cx + 1, y: rect.y1, z: 0, edge: 'N' };
        setOpening(world, out, 'DOOR', WallMat.CONCRETE);
        doors.push(out);
        continue;
      }
      wallHorizontal(world, fy, cx, cx + CELL, 0, WallMat.BARS);
      const d: EdgeRef = { x: cx + 1, y: fy, z: 0, edge: 'N' };
      setOpening(world, d, 'DOOR', WallMat.METAL);
      const roll = rng.next();
      if (roll < 0.65) world.addFlags(d.x, d.y, 0, EDGE_MASKS.N.open);
      else if (roll < 0.8) world.addFlags(d.x, d.y, 0, EDGE_MASKS.N.locked);
      doors.push(d);
      room(r, 'CELL');
    }
  }
  const mid = y0 + CELL + Math.floor(CORRIDOR / 2);
  const post: EdgeRef = { x: gx, y: mid, z: 0, edge: 'W' };
  setOpening(world, post, 'DOOR', WallMat.CONCRETE);
  const front: EdgeRef = { x: x0, y: mid, z: 0, edge: 'W' };
  setOpening(world, front, 'DOOR', WallMat.CONCRETE);
  const back: EdgeRef = { x: rect.x1, y: mid, z: 0, edge: 'W' };
  setOpening(world, back, 'DOOR', WallMat.CONCRETE);
  doors.push(post, front, back);
  paintRoof(world, rect, 1, FloorMat.ROOF, id);
  const plan: BuildingPlan = { id, kind: 'CELL_BLOCK', rect, floors: 1, rooms, doors, frontDoor: front, keepOut: null };
  ctx.buildings.push(plan);
  return plan;
}
