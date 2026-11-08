import type { EdgeRef, Vec2 } from '../core/types';
import { FLOOR_HEIGHT_PX } from '../core/iso_math';
import type { WorldGrid } from '../sim/world/chunk_manager';
import { interactiveEdgeKind } from '../sim/entities/context_actions';
import { isLowWall as isLowMaterial } from '../data/materials';
import { isLowWall, type Cutaway } from './cutaway';
import { rotateEdge, type ViewAngle } from './view_rotation';

/** Drawn heights (world px above the floor) of what a click can land on. */
const RAIL_PX = 30;
const STUB_PX = 14;
/** How close (tiles) a lifted ground point must come to an edge line to touch its face. */
const TOUCH = 0.035;

/** How tall the edge is drawn right now: full wall, cut-down stub, or a low fence / railing. */
export function drawnEdgeHeight(world: WorldGrid, cut: Cutaway, angle: ViewAngle, ref: EdgeRef): number {
  const { x, y, z, edge } = ref;
  if (isLowMaterial(world.get(edge === 'N' ? 'northId' : 'westId', x, y, z))) return RAIL_PX;
  const re = rotateEdge(x, y, edge, angle);
  const nx = edge === 'W' ? x - 1 : x;
  const ny = edge === 'N' ? y - 1 : y;
  const self = re.faceX === x && re.faceY === y;
  if (isLowWall(world, cut, re.u, re.v, z, re.edge, re.faceX, re.faceY, self ? nx : x, self ? ny : y)) return STUB_PX;
  return FLOOR_HEIGHT_PX;
}

/**
 * The door / window / low fence whose drawn face covers the cursor pixel. The cursor's
 * floor point alone misses the upper part of a door: that pixel projects onto floor
 * behind it. `ground(lift)` is the floor point under the pixel `lift` world px below the
 * cursor, i.e. where a face standing `lift` px tall under the cursor has its base. Scanning
 * from the tallest lift down finds the face nearest the camera first, as it is drawn.
 */
export function pickEdgeOnScreen(
  world: WorldGrid, cut: Cutaway, angle: ViewAngle, z: number, ground: (lift: number) => Vec2,
): EdgeRef | null {
  for (let lift = FLOOR_HEIGHT_PX; lift >= 0; lift--) {
    const p = ground(lift);
    const ry = Math.round(p.y);
    const rx = Math.round(p.x);
    const refs: EdgeRef[] = [];
    if (Math.abs(p.y - ry) <= TOUCH) refs.push({ x: Math.floor(p.x), y: ry, z, edge: 'N' });
    if (Math.abs(p.x - rx) <= TOUCH) refs.push({ x: rx, y: Math.floor(p.y), z, edge: 'W' });
    for (const ref of refs) {
      if (interactiveEdgeKind(world, ref) && lift <= drawnEdgeHeight(world, cut, angle, ref)) return ref;
    }
  }
  return null;
}

/** A floor point the sim's edge lookup resolves to `ref`: its midpoint, nudged onto the camera side. */
export function pointOnEdge(ref: EdgeRef, angle: ViewAngle): Vec2 {
  const re = rotateEdge(ref.x, ref.y, ref.edge, angle);
  const mx = ref.edge === 'N' ? ref.x + 0.5 : ref.x;
  const my = ref.edge === 'N' ? ref.y : ref.y + 0.5;
  const dx = ref.edge === 'W' ? (re.faceX === ref.x ? 0.1 : -0.1) : 0;
  const dy = ref.edge === 'N' ? (re.faceY === ref.y ? 0.1 : -0.1) : 0;
  return { x: mx + dx, y: my + dy };
}
