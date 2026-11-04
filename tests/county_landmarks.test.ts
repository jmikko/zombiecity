import { describe, it, expect } from 'vitest';
import { buildCountyPlan, sectorAt, SIDE_VEC, SIDES, SECTOR_SIZE, type CountyPlan } from '../src/sim/world/county/county_plan';
import { generateSector } from '../src/sim/world/county/sector_gen';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { findPath, HUMAN_PATH } from '../src/sim/ai/pathfinder';
import { edgeBlocksMovement, edgeBlocksVision, edgeStructure, tileWalkable } from '../src/sim/world/tile_flags';
import { furnitureByKey } from '../src/data/furniture_registry';
import { WallMat } from '../src/data/materials';
import { isVaultableEdge } from '../src/sim/entities/vault';

/** Sectors reachable from the interstate along county road links. */
function roadReachable(plan: CountyPlan): Set<number> {
  const seen = new Set<number>();
  const queue = plan.sectors.filter((s) => s.highway);
  for (const s of queue) seen.add(s.sx + s.sy * plan.size);
  while (queue.length > 0) {
    const s = queue.pop()!;
    for (const side of SIDES) {
      const [dx, dy] = SIDE_VEC[side];
      const n = sectorAt(plan, s.sx + dx, s.sy + dy);
      const linked = s.roads[side] || (s.highway && n?.highway && (side === 'E' || side === 'W'));
      if (!n || !linked || seen.has(n.sx + n.sy * plan.size)) continue;
      seen.add(n.sx + n.sy * plan.size);
      queue.push(n);
    }
  }
  return seen;
}

const OPTS = { density: 1, lootMult: 1, wantHome: false };

function genAt(plan: CountyPlan, sx: number, sy: number): { w: WorldGrid; res: ReturnType<typeof generateSector> } {
  const w = new WorldGrid(36, 36, false);
  return { w, res: generateSector(w, plan, sx, sy, OPTS) };
}

const within = (r: { x0: number; y0: number; x1: number; y1: number }, x: number, y: number): boolean => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;

describe('county prison', () => {
  it('every county seed 1-8 has exactly one prison, reachable from the interstate', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const plan = buildCountyPlan(seed);
      const prisons = plan.sectors.filter((s) => s.kind === 'PRISON');
      expect(prisons, `seed ${seed}`).toHaveLength(1);
      const lm = plan.landmarks.filter((l) => l.id === 'prison');
      expect(lm).toHaveLength(1);
      const p = prisons[0]!;
      expect([lm[0]!.sx, lm[0]!.sy]).toEqual([p.sx, p.sy]);
      expect(p.river || p.highway).toBe(false);
      expect(roadReachable(plan).has(p.sx + p.sy * plan.size), `seed ${seed}`).toBe(true);
    }
  });

  it('builds walls, towers, cell blocks with bars, the armory, mess hall and infirmary', () => {
    for (const seed of [1, 4]) {
      const plan = buildCountyPlan(seed);
      const p = plan.sectors.find((s) => s.kind === 'PRISON')!;
      const { w, res } = genAt(plan, p.sx, p.sy);
      expect(res.buildings.map((b) => b.kind).sort()).toEqual(['CELL_BLOCK', 'CELL_BLOCK', 'PRISON_ADMIN', 'PRISON_SERVICES']);
      // Cells: barred fronts block movement, never sight, and can't be vaulted.
      const block = res.buildings.find((b) => b.kind === 'CELL_BLOCK')!;
      expect(block.rooms.filter((r) => r.type === 'CELL').length).toBeGreaterThanOrEqual(10);
      let bars = 0;
      for (let y = block.rect.y0; y < block.rect.y1; y++) {
        for (let x = block.rect.x0; x < block.rect.x1; x++) {
          if (edgeStructure(w, x, y, 0, 'N') !== 'WALL' || w.get('northId', x, y, 0) !== WallMat.BARS) continue;
          bars++;
          expect(edgeBlocksMovement(w, x, y, 0, 'N')).toBe(true);
          expect(edgeBlocksVision(w, x, y, 0, 'N')).toBe(false);
          expect(isVaultableEdge(w, x, y, 0, 'N')).toBe(false);
        }
      }
      expect(bars).toBeGreaterThan(20);
      const tower = furnitureByKey('GUARD_TOWER').id;
      let towers = 0;
      for (let y = p.sy * SECTOR_SIZE; y < (p.sy + 1) * SECTOR_SIZE; y++) {
        for (let x = p.sx * SECTOR_SIZE; x < (p.sx + 1) * SECTOR_SIZE; x++) if (w.get('furnitureId', x, y, 0) === tower) towers++;
      }
      expect(towers).toBeGreaterThanOrEqual(6);
      const loot = res.containers.flatMap((c) => c.loot.map((s) => s.itemId));
      for (const id of ['Shotgun', 'ShotgunShells', 'Ammo9mm', 'RiotHelmet', 'PoliceVest', 'Antibiotics']) expect(loot, id).toContain(id);
      // Dangerous: many dead inside, riot-gear guards among them.
      const inside = res.zombieSpawns.filter((z) => res.buildings.some((b) => within(b.rect, z.x, z.y)));
      expect(inside.length).toBeGreaterThanOrEqual(16);
      expect(res.zombieSpawns.some((z) => z.type === 'RIOT')).toBe(true);
    }
  });

  it('every prison building can be walked into from the access road through the gate', () => {
    for (const seed of [2, 6]) {
      const plan = buildCountyPlan(seed);
      const p = plan.sectors.find((s) => s.kind === 'PRISON')!;
      const { w, res } = genAt(plan, p.sx, p.sy);
      const side = (['N', 'E', 'S', 'W'] as const).find((s) => p.roads[s])!;
      const ox = p.sx * SECTOR_SIZE;
      const oy = p.sy * SECTOR_SIZE;
      const start: Record<string, [number, number]> = { N: [ox + 46, oy + 1], S: [ox + 46, oy + 94], W: [ox + 1, oy + 46], E: [ox + 94, oy + 46] };
      const [sx, sy] = start[side]!;
      expect(tileWalkable(w, sx, sy, 0)).toBe(true);
      for (const b of res.buildings) {
        const d = b.frontDoor;
        const inX = d.edge === 'W' && d.x === b.rect.x1 ? d.x - 1 : d.x;
        const inY = d.edge === 'N' && d.y === b.rect.y1 ? d.y - 1 : d.y;
        const path = findPath(w, sx, sy, 0, inX, inY, 0, { ...HUMAN_PATH, canPickLocks: true, maxNodes: 60000 });
        expect(path, `${b.kind} seed ${seed}`).not.toBeNull();
      }
    }
  });
});

describe('farm co-op', () => {
  it('every county seed 1-8 plans a co-op and builds it with seeds, tools, a dock pickup and silos', () => {
    const silo = furnitureByKey('SILO').id;
    const truck = furnitureByKey('TRUCK').id;
    for (let seed = 1; seed <= 8; seed++) {
      const plan = buildCountyPlan(seed);
      const coops = plan.sectors.filter((s) => s.coop);
      expect(coops.length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      const s = coops[0]!;
      expect(roadReachable(plan).has(s.sx + s.sy * plan.size)).toBe(true);
      const { w, res } = genAt(plan, s.sx, s.sy);
      const b = res.buildings.find((it) => it.kind === 'FARM_COOP');
      expect(b, `seed ${seed}`).toBeDefined();
      const loot = res.containers.filter((c) => within(b!.rect, c.x, c.y)).flatMap((c) => c.loot.map((it) => it.itemId));
      for (const id of ['SeedsCarrot', 'SeedsPotato', 'SeedsCabbage', 'SeedsTomato', 'Twine', 'WateringCan', 'Trowel', 'Shovel']) expect(loot, `${id} seed ${seed}`).toContain(id);
      let silos = 0;
      let trucks = 0;
      for (let y = b!.rect.y0 - 2; y < b!.rect.y1 + 2; y++) {
        for (let x = b!.rect.x1; x < b!.rect.x1 + 6; x++) {
          if (w.get('furnitureId', x, y, 0) === silo) silos++;
          if (w.get('furnitureId', x, y, 0) === truck) trucks++;
        }
      }
      expect(silos, `seed ${seed}`).toBe(2);
      expect(trucks, `seed ${seed}`).toBe(1);
    }
  });
});
