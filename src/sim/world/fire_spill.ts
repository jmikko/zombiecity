import type { GameState } from '../game_state';
import type { WorldGrid } from './chunk_manager';
import { edgeBetween, edgeBlocksMovement, edgeStructure } from './tile_flags';
import { edgePassage, igniteTile } from './fire_spread';

/** Where a thrown fire bomb's burning fuel goes: it pools on the ground and splashes the walls it hits. */

const NEIGHBOURS: readonly [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** Tiles a spill around (cx, cy) reaches: the 3×3 patch, but never through a wall, closed door or boards. */
export function spillTiles(w: WorldGrid, cx: number, cy: number, z: number): [number, number][] {
  const open = (ax: number, ay: number, bx: number, by: number): boolean => {
    const r = edgeBetween(ax, ay, bx, by, z)!;
    return !edgeBlocksMovement(w, r.x, r.y, z, r.edge);
  };
  const out: [number, number][] = [];
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const reach = dx === 0 && dy === 0 ? true
        : dx === 0 || dy === 0 ? open(cx, cy, x, y)
          : (open(cx, cy, x, cy) && open(x, cy, x, y)) || (open(cx, cy, cx, y) && open(cx, y, x, y));
      if (reach) out.push([x, y]);
    }
  }
  return out;
}

/** Burning fuel splashed on a wooden wall, door, window or boards sets it alight: the room behind catches. */
export function catchWalls(s: GameState, tiles: readonly [number, number][], z: number): void {
  const w = s.world;
  const splashed = new Set(tiles.map(([x, y]) => `${x},${y}`));
  for (const [x, y] of tiles) {
    for (const [dx, dy] of NEIGHBOURS) {
      const nx = x + dx;
      const ny = y + dy;
      if (splashed.has(`${nx},${ny}`)) continue;
      const ref = edgeBetween(x, y, nx, ny, z)!;
      if (edgeStructure(w, ref.x, ref.y, z, ref.edge) === 'NONE' && w.get(ref.edge === 'N' ? 'barricadeN' : 'barricadeW', ref.x, ref.y, z) <= 0) continue;
      if (edgePassage(w, ref) > 0) igniteTile(s, nx, ny, z);
    }
  }
}
