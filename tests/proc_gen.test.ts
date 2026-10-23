import { describe, it, expect } from 'vitest';
import { generateNeighborhood } from '../src/sim/world/proc_gen';
import { crossingCost, isNode, HUMAN_PATH } from '../src/sim/ai/pathfinder';
import { runLanding, runTop, runEntry, type StairRun } from '../src/sim/world/stairs';
import { edgeStructure } from '../src/sim/world/tile_flags';
import { TileFlags } from '../src/core/types';
import { createGameState } from '../src/sim/spawn';
import { hashState } from '../src/sim/save_load';
import type { WorldGrid } from '../src/sim/world/chunk_manager';
import { countOf } from '../src/sim/entities/inventory';

/** Flood fill over walkable nodes (doors openable, stairs linked). */
function reachable(world: WorldGrid, sx: number, sy: number, sz: number): Set<number> {
  const seen = new Set<number>([world.index(sx, sy, sz)]);
  const queue: [number, number, number][] = [[sx, sy, sz]];
  const push = (x: number, y: number, z: number): void => {
    const i = world.index(x, y, z);
    if (!seen.has(i)) { seen.add(i); queue.push([x, y, z]); }
  };
  while (queue.length) {
    const [x, y, z] = queue.pop()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (isNode(world, x + dx, y + dy, z) && crossingCost(world, x, y, x + dx, y + dy, z, { ...HUMAN_PATH, canPickLocks: true }) !== Infinity) push(x + dx, y + dy, z);
    }
    for (const r of world.stairs as StairRun[]) {
      const top = runTop(r);
      const land = runLanding(r);
      if (r.z === z && top.x === x && top.y === y) push(land.x, land.y, land.z);
      if (land.z === z && land.x === x && land.y === y) push(top.x, top.y, r.z);
    }
  }
  return seen;
}

describe('hybrid procedural neighbourhood', () => {
  const map = generateNeighborhood(42);
  const w = map.world;

  it('is 96x96 (3x3 chunks) and deterministic from its seed', () => {
    expect(w.width).toBe(96);
    expect(w.chunks.length).toBe(9);
    const again = generateNeighborhood(42);
    expect(JSON.stringify(again.world.toData())).toBe(JSON.stringify(w.toData()));
    expect(JSON.stringify(generateNeighborhood(43).world.toData())).not.toBe(JSON.stringify(w.toData()));
    const a = createGameState({ seed: 42, map: 'neighborhood' });
    const b = createGameState({ seed: 42, map: 'neighborhood' });
    expect(hashState(a)).toBe(hashState(b));
  });

  it('contains houses, a clinic and a hardware store, at least 3 of them multi-storey', () => {
    const kinds = map.buildings.map((b) => b.kind);
    expect(kinds).toContain('HOUSE');
    expect(kinds).toContain('CLINIC');
    expect(kinds).toContain('HARDWARE_STORE');
    expect(kinds).toContain('GROCERY');
    expect(map.buildings.filter((b) => b.floors >= 2).length).toBeGreaterThanOrEqual(3);
    for (const b of map.buildings.filter((it) => it.floors >= 2)) {
      expect(w.has(b.rect.x0 + 3, b.rect.y1 - 2, 1, TileFlags.SOLID_FLOOR)).toBe(true);
      expect(w.has(b.rect.x0 + 3, b.rect.y1 - 2, b.floors, TileFlags.ROOF)).toBe(true);
    }
  });

  it('every walkable tile of every building (all floors) is reachable from the street', () => {
    const start = map.buildings[0]!;
    const street = reachable(w, 46, 46, 0);
    expect(street.size).toBeGreaterThan(3000);
    for (const b of map.buildings) {
      for (let z = 0; z < b.floors; z++) {
        for (let y = b.rect.y0; y < b.rect.y1; y++) {
          for (let x = b.rect.x0; x < b.rect.x1; x++) {
            if (!isNode(w, x, y, z)) continue;
            if (!street.has(w.index(x, y, z))) throw new Error(`unreachable ${b.kind} tile ${x},${y},${z} (first building ${start.kind})`);
          }
        }
      }
    }
  });

  it('keeps doorways and stair entries/landings clear of furniture', () => {
    for (let z = 0; z < 2; z++) for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
      for (const e of ['N', 'W'] as const) {
        if (edgeStructure(w, x, y, z, e) !== 'DOOR') continue;
        const other = e === 'N' ? [x, y - 1] : [x - 1, y];
        expect(w.get('furnitureId', x, y, z)).toBe(0);
        expect(w.get('furnitureId', other[0]!, other[1]!, z)).toBe(0);
      }
    }
    for (const r of w.stairs) {
      for (const t of [runEntry(r), runLanding(r)]) expect(w.has(t.x, t.y, t.z, TileFlags.BLOCKS_MOVEMENT)).toBe(false);
    }
  });

  it('places furniture flush against walls', () => {
    let furniture = 0;
    let againstWall = 0;
    for (const b of map.buildings) for (let z = 0; z < b.floors; z++) for (let y = b.rect.y0; y < b.rect.y1; y++) for (let x = b.rect.x0; x < b.rect.x1; x++) {
      if (!w.get('furnitureId', x, y, z)) continue;
      furniture++;
      const walls = w.has(x, y, z, TileFlags.WALL_NORTH | TileFlags.WALL_WEST | TileFlags.WINDOW_NORTH | TileFlags.WINDOW_WEST) ||
        w.has(x, y + 1, z, TileFlags.WALL_NORTH | TileFlags.WINDOW_NORTH) || w.has(x + 1, y, z, TileFlags.WALL_WEST | TileFlags.WINDOW_WEST);
      if (walls) againstWall++;
    }
    expect(furniture).toBeGreaterThan(80);
    expect(againstWall).toBe(furniture);
  });

  it('stocks the hardware store with tools and the clinic with medicine', () => {
    const inside = (kind: string) => map.containers.filter((c) => map.buildings.some((b) => b.kind === kind &&
      c.x >= b.rect.x0 && c.x < b.rect.x1 && c.y >= b.rect.y0 && c.y < b.rect.y1));
    const hw = inside('HARDWARE_STORE').flatMap((c) => c.loot);
    expect(countOf(hw, 'Hammer')).toBeGreaterThanOrEqual(1);
    expect(countOf(hw, 'Nails')).toBeGreaterThanOrEqual(2);
    expect(countOf(hw, 'WoodenPlank')).toBeGreaterThanOrEqual(1);
    const clinic = inside('CLINIC').flatMap((c) => c.loot);
    expect(countOf(clinic, 'Bandage')).toBeGreaterThanOrEqual(1);
    expect(countOf(clinic, 'Disinfectant')).toBeGreaterThanOrEqual(1);
    expect(countOf(clinic, 'SutureNeedle')).toBeGreaterThanOrEqual(1);
  });

  it('spawns the player indoors and zombies/NPCs on free tiles', () => {
    const p = map.playerSpawn;
    expect(w.has(Math.floor(p.x), Math.floor(p.y), 0, TileFlags.INTERIOR_TILE)).toBe(true);
    for (const s of [...map.zombieSpawns, ...map.npcSpawns]) expect(isNode(w, Math.floor(s.x), Math.floor(s.y), s.z)).toBe(true);
    expect(map.npcSpawns.length).toBeGreaterThanOrEqual(1);
    expect(map.npcSpawns[0]!.archetype).toBe('FRIENDLY_TRADER');
  });

  it('roads reach every map edge (horde entry points)', () => {
    for (const [x, y] of [[45, 0], [45, 95], [0, 45], [95, 45]] as const) expect(w.get('floorId', x, y, 0)).toBe(2);
  });

  it('stays fully connected across many seeds', () => {
    for (const seed of [1, 2, 3, 7, 99, 2024]) {
      const m = generateNeighborhood(seed);
      const street = reachable(m.world, 45, 45, 0);
      for (const b of m.buildings) for (let z = 0; z < b.floors; z++) for (let y = b.rect.y0; y < b.rect.y1; y++) for (let x = b.rect.x0; x < b.rect.x1; x++) {
        if (isNode(m.world, x, y, z) && !street.has(m.world.index(x, y, z))) throw new Error(`seed ${seed}: unreachable ${b.kind} ${x},${y},${z}`);
      }
      expect(m.buildings.filter((b) => b.floors >= 2).length).toBeGreaterThanOrEqual(3);
    }
  });
});
