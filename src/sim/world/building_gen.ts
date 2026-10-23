import type { EdgeRef } from '../../core/types';
import type { Rng } from '../../core/rng';
import type { WorldGrid } from './chunk_manager';
import { BUILDINGS, ROOMS, type BuildingKind, type RoomType } from '../../data/buildings_registry';
import { FloorMat, WallMat } from '../../data/materials';
import { carveStairRun, type Dir4 } from './stairs';
import {
  paintInterior, paintRoof, wallRect, wallVertical, wallHorizontal, setOpening, perimeterEdges,
  rectArea, rectW, rectH, type Rect,
} from './world_builder';
import { edgeStructure } from './tile_flags';

/** Building shells: exterior walls, BSP room subdivision, doors, windows, stairs, roof. */

export interface RoomPlan { rect: Rect; z: number; type: RoomType; }

export interface BuildingPlan {
  id: number;
  kind: BuildingKind;
  rect: Rect;
  floors: number;
  rooms: RoomPlan[];
  doors: EdgeRef[];
  frontDoor: EdgeRef;
  keepOut: Rect | null;     // stair zone: no walls, no furniture
}

const MIN_ROOM = 3;

interface Split { a: Rect; b: Rect; door: EdgeRef; vertical: boolean; at: number; from: number; to: number; }

function crossesKeepOut(vertical: boolean, at: number, from: number, to: number, k: Rect | null): boolean {
  if (!k) return false;
  if (vertical) return at > k.x0 && at < k.x1 && from < k.y1 && k.y0 < to;
  return at > k.y0 && at < k.y1 && from < k.x1 && k.x0 < to;
}

function trySplit(rng: Rng, r: Rect, z: number, keepOut: Rect | null): Split | null {
  const preferVertical = rectW(r) >= rectH(r);
  for (const vertical of preferVertical ? [true, false] : [false, true]) {
    const lo = (vertical ? r.x0 : r.y0) + MIN_ROOM;
    const hi = (vertical ? r.x1 : r.y1) - MIN_ROOM;
    const from = vertical ? r.y0 : r.x0;
    const to = vertical ? r.y1 : r.x1;
    const options: number[] = [];
    for (let s = lo; s <= hi; s++) if (!crossesKeepOut(vertical, s, from, to, keepOut)) options.push(s);
    if (options.length === 0) continue;
    // Bias toward the middle third for pleasant proportions.
    const mid = options.filter((s) => Math.abs(s - (lo + hi) / 2) <= Math.max(1, (hi - lo) / 3));
    const at = rng.pick(mid.length > 0 ? mid : options);
    const doorSlots: number[] = [];
    for (let t = from; t < to; t++) {
      const tileX = vertical ? at : t;
      const tileY = vertical ? t : at;
      const inKeep = keepOut && tileX >= keepOut.x0 - 1 && tileX < keepOut.x1 + 1 && tileY >= keepOut.y0 - 1 && tileY < keepOut.y1 + 1;
      if (!inKeep) doorSlots.push(t);
    }
    if (doorSlots.length === 0) continue;
    const dt = rng.pick(doorSlots);
    const door: EdgeRef = vertical ? { x: at, y: dt, z, edge: 'W' } : { x: dt, y: at, z, edge: 'N' };
    const a = vertical ? { ...r, x1: at } : { ...r, y1: at };
    const b = vertical ? { ...r, x0: at } : { ...r, y0: at };
    return { a, b, door, vertical, at, from, to };
  }
  return null;
}

/** Binary space partition of one storey into `count` rooms, connected by doors. */
function subdivide(world: WorldGrid, rng: Rng, rect: Rect, z: number, count: number, keepOut: Rect | null, doors: EdgeRef[]): Rect[] {
  let rects = [rect];
  while (rects.length < count) {
    const order = [...rects].sort((p, q) => rectArea(q) - rectArea(p));
    let done = false;
    for (const r of order) {
      const s = trySplit(rng, r, z, keepOut);
      if (!s) continue;
      if (s.vertical) wallVertical(world, s.at, s.from, s.to, z, WallMat.PLASTER);
      else wallHorizontal(world, s.at, s.from, s.to, z, WallMat.PLASTER);
      setOpening(world, s.door, 'DOOR', WallMat.PLASTER);
      doors.push(s.door);
      rects = rects.filter((it) => it !== r).concat([s.a, s.b]);
      done = true;
      break;
    }
    if (!done) break;
  }
  return rects.sort((p, q) => rectArea(q) - rectArea(p));
}

function frontDoorEdge(rng: Rng, r: Rect, front: Dir4, keepOut: Rect | null): EdgeRef {
  const kx = keepOut ? keepOut.x1 + 1 : r.x0 + 2;
  const ky = keepOut ? keepOut.y1 + 1 : r.y0 + 2;
  switch (front) {
    case 'S': return { x: rng.int(r.x0 + 2, r.x1 - 3), y: r.y1, z: 0, edge: 'N' };
    case 'N': return { x: rng.int(Math.min(kx, r.x1 - 3), r.x1 - 3), y: r.y0, z: 0, edge: 'N' };
    case 'W': return { x: r.x0, y: rng.int(Math.min(ky, r.y1 - 3), r.y1 - 3), z: 0, edge: 'W' };
    case 'E': return { x: r.x1, y: rng.int(r.y0 + 2, r.y1 - 3), z: 0, edge: 'W' };
  }
}

function sameEdge(a: EdgeRef, b: EdgeRef): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z && a.edge === b.edge;
}

function placeWindows(world: WorldGrid, r: Rect, z: number, wall: number, doors: EdgeRef[], keepOut: Rect | null): void {
  const p = perimeterEdges(r, z);
  const nearDoor = (e: EdgeRef): boolean => doors.some((d) => d.z === z && d.edge === e.edge &&
    Math.abs(d.x - e.x) + Math.abs(d.y - e.y) <= 1 && (d.edge === 'N' ? d.y === e.y : d.x === e.x));
  const inKeep = (e: EdgeRef): boolean => !!keepOut && e.x >= keepOut.x0 && e.x < keepOut.x1 + 1 && e.y >= keepOut.y0 && e.y < keepOut.y1;
  for (const side of [p.north, p.south, p.west, p.east]) {
    side.forEach((e, i) => {
      if (i === 0 || i === side.length - 1 || i % 3 !== 1) return;
      if (nearDoor(e) || inKeep(e) || edgeStructure(world, e.x, e.y, e.z, e.edge) !== 'WALL') return;
      setOpening(world, e, 'WINDOW', wall);
    });
  }
}

export function generateBuilding(world: WorldGrid, rng: Rng, id: number, kind: BuildingKind, rect: Rect, front: Dir4): BuildingPlan {
  const def = BUILDINGS[kind];
  const floors = def.floors;
  const keepOut: Rect | null = floors > 1 ? { x0: rect.x0, y0: rect.y0, x1: rect.x0 + 2, y1: rect.y0 + 5 } : null;
  const doors: EdgeRef[] = [];
  const rooms: RoomPlan[] = [];
  for (let z = 0; z < floors; z++) {
    paintInterior(world, rect, z, FloorMat.WOOD, id);
    wallRect(world, rect, z, def.wall);
    const program = def.rooms[z] ?? [];
    const rects = subdivide(world, rng, rect, z, program.length, keepOut, doors);
    rects.forEach((rr, i) => {
      const type = program[i] ?? program[program.length - 1] ?? 'STORAGE';
      rooms.push({ rect: rr, z, type });
      paintInterior(world, rr, z, ROOMS[type].floor, id);
    });
  }
  const frontDoor = frontDoorEdge(rng, rect, front, keepOut);
  setOpening(world, frontDoor, 'DOOR', def.wall);
  doors.push(frontDoor);
  for (let z = 0; z < floors; z++) placeWindows(world, rect, z, def.wall, doors, keepOut);
  if (keepOut) {
    carveStairRun(world, { x: rect.x0, y: rect.y0 + 3, z: 0, dir: 'N', length: 3 });
  }
  paintRoof(world, rect, floors, FloorMat.ROOF, id);
  return { id, kind, rect, floors, rooms, doors: doors.filter((d, i) => doors.findIndex((o) => sameEdge(o, d)) === i), frontDoor, keepOut };
}
