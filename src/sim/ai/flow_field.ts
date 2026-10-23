import type { Vec2, Vec3 } from '../../core/types';
import type { WorldGrid } from '../world/chunk_manager';
import { edgeBlocksMovement, tileWalkable } from '../world/tile_flags';

export interface FlowField {
  originX: number;
  originY: number;
  width: number;
  height: number;
  targetX: number;
  targetY: number;
  level: number;
  vectors: Float32Array; // 2 floats (dx, dy) per tile
  distances: Uint16Array;
}

const DIRS = [
  { dx: 0, dy: -1, edge: 'N' as const, oppEdge: 'N' as const }, // North
  { dx: 0, dy: 1, edge: 'N' as const, oppEdge: 'N' as const },  // South (North edge of y+1)
  { dx: -1, dy: 0, edge: 'W' as const, oppEdge: 'W' as const }, // West
  { dx: 1, dy: 0, edge: 'W' as const, oppEdge: 'W' as const },  // East (West edge of x+1)
];

/** Check if movement is passable between (x,y) and (nx,ny) on level z */
function canStep(world: WorldGrid, x: number, y: number, nx: number, ny: number, z: number): boolean {
  if (!tileWalkable(world, nx, ny, z)) return false;
  const dx = nx - x;
  const dy = ny - y;
  if (dx === 1 && edgeBlocksMovement(world, x + 1, y, z, 'W')) return false;
  if (dx === -1 && edgeBlocksMovement(world, x, y, z, 'W')) return false;
  if (dy === 1 && edgeBlocksMovement(world, x, y + 1, z, 'N')) return false;
  if (dy === -1 && edgeBlocksMovement(world, x, y, z, 'N')) return false;
  return true;
}

/** Compute an edge-aware BFS flow field around a target. */
export function buildFlowField(
  world: WorldGrid,
  target: Vec3,
  radius = 48,
): FlowField {
  const tx = Math.floor(target.x);
  const ty = Math.floor(target.y);
  const z = Math.round(target.z);

  const originX = Math.max(0, tx - radius);
  const originY = Math.max(0, ty - radius);
  const width = Math.min(world.width - originX, radius * 2);
  const height = Math.min(world.height - originY, radius * 2);

  const totalTiles = width * height;
  const distances = new Uint16Array(totalTiles);
  distances.fill(65535);

  const vectors = new Float32Array(totalTiles * 2);

  const targetLocalX = tx - originX;
  const targetLocalY = ty - originY;

  if (targetLocalX < 0 || targetLocalX >= width || targetLocalY < 0 || targetLocalY >= height) {
    return { originX, originY, width, height, targetX: tx, targetY: ty, level: z, vectors, distances };
  }

  // BFS from target
  const queue: number[] = [tx, ty];
  const targetIdx = targetLocalY * width + targetLocalX;
  distances[targetIdx] = 0;

  let head = 0;
  while (head < queue.length) {
    const cx = queue[head++]!;
    const cy = queue[head++]!;
    const lx = cx - originX;
    const ly = cy - originY;
    const curDist = distances[ly * width + lx]!;

    for (const d of DIRS) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      const nlx = nx - originX;
      const nly = ny - originY;

      if (nlx < 0 || nlx >= width || nly < 0 || nly >= height) continue;
      const nIdx = nly * width + nlx;

      if (distances[nIdx]! <= curDist + 1) continue;

      // Note: stepping from (cx, cy) to (nx, ny) must be valid
      if (!canStep(world, cx, cy, nx, ny, z)) continue;

      distances[nIdx] = curDist + 1;
      queue.push(nx, ny);
    }
  }

  // Generate vectors pointing to lowest neighbor
  for (let ly = 0; ly < height; ly++) {
    for (let lx = 0; lx < width; lx++) {
      const idx = ly * width + lx;
      const curDist = distances[idx]!;
      if (curDist === 65535 || curDist === 0) continue;

      const wx = originX + lx;
      const wy = originY + ly;

      let bestDist = curDist;
      let bdx = 0;
      let bdy = 0;

      for (const d of DIRS) {
        const nlx = lx + d.dx;
        const nly = ly + d.dy;
        if (nlx < 0 || nlx >= width || nly < 0 || nly >= height) continue;

        const nDist = distances[nly * width + nlx]!;
        if (nDist < bestDist && canStep(world, wx, wy, wx + d.dx, wy + d.dy, z)) {
          bestDist = nDist;
          bdx = d.dx;
          bdy = d.dy;
        }
      }

      const len = Math.hypot(bdx, bdy);
      if (len > 0) {
        vectors[idx * 2] = bdx / len;
        vectors[idx * 2 + 1] = bdy / len;
      }
    }
  }

  return {
    originX,
    originY,
    width,
    height,
    targetX: tx,
    targetY: ty,
    level: z,
    vectors,
    distances,
  };
}

export function sampleFlowField(
  flow: FlowField,
  x: number,
  y: number,
  z: number,
): Vec2 | null {
  if (Math.round(z) !== flow.level) return null;
  const lx = Math.floor(x) - flow.originX;
  const ly = Math.floor(y) - flow.originY;
  if (lx < 0 || lx >= flow.width || ly < 0 || ly >= flow.height) return null;

  const idx = ly * flow.width + lx;
  const dx = flow.vectors[idx * 2]!;
  const dy = flow.vectors[idx * 2 + 1]!;
  if (dx === 0 && dy === 0) return null;
  return { x: dx, y: dy };
}

let cachedHordeFlow: FlowField | null = null;
let cachedTargetPos: { x: number; y: number; z: number } | null = null;
let cachedHordeTime = -1;

export function getCachedHordeFlowField(
  world: WorldGrid,
  target: Vec3,
  nowSeconds: number,
  radius = 48,
): FlowField {
  const tx = Math.floor(target.x);
  const ty = Math.floor(target.y);
  const tz = Math.round(target.z);

  if (
    cachedHordeFlow &&
    cachedTargetPos &&
    cachedTargetPos.x === tx &&
    cachedTargetPos.y === ty &&
    cachedTargetPos.z === tz &&
    nowSeconds - cachedHordeTime < 1.0
  ) {
    return cachedHordeFlow;
  }

  const flow = buildFlowField(world, target, radius);
  cachedHordeFlow = flow;
  cachedTargetPos = { x: tx, y: ty, z: tz };
  cachedHordeTime = nowSeconds;
  return flow;
}

export function resetHordeFlowCache(): void {
  cachedHordeFlow = null;
  cachedTargetPos = null;
  cachedHordeTime = -1;
}

export function sampleCachedHordeFlow(x: number, y: number, z: number): Vec2 | null {
  if (!cachedHordeFlow) return null;
  return sampleFlowField(cachedHordeFlow, x, y, z);
}
