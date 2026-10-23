import { describe, it, expect } from 'vitest';
import { buildCountyPlan, sectorAt, SIDE_VEC, SIDES, SECTOR_SIZE, type CountyPlan } from '../src/sim/world/county/county_plan';
import { generateSector } from '../src/sim/world/county/sector_gen';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { serializeGameState, deserializeGameState, hashState } from '../src/sim/save_load';
import { findPath, HUMAN_PATH } from '../src/sim/ai/pathfinder';
import { emitSound } from '../src/sim/context';
import { tileWalkable } from '../src/sim/world/tile_flags';
import { FloorMat } from '../src/data/materials';
import { run, placePlayer } from './helpers/sim_helpers';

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

const countySim = (seed = 7): Simulation => new Simulation(createGameState({ seed, map: 'county', spawnNpcs: false, hordes: 0 }));

describe('county plan', () => {
  it('is deterministic and links every town and landmark to the interstate', () => {
    for (const seed of [1, 2, 3, 4, 5, 99]) {
      const plan = buildCountyPlan(seed);
      expect(JSON.stringify(buildCountyPlan(seed))).toBe(JSON.stringify(plan));
      expect(plan.sectors).toHaveLength(144);
      const ok = roadReachable(plan);
      for (const s of plan.sectors.filter((it) => it.townId >= 0)) expect(ok.has(s.sx + s.sy * plan.size)).toBe(true);
      for (const l of plan.landmarks) expect(ok.has(l.sx + l.sy * plan.size), `${l.name} seed ${seed}`).toBe(true);
      expect(plan.landmarks.map((l) => l.id)).toEqual(expect.arrayContaining(['village', 'radio', 'military', 'trailers']));
      // Towns never sit in the river.
      expect(plan.sectors.filter((s) => s.townId >= 0 && s.river)).toEqual([]);
    }
  });

  it('generates each sector identically regardless of generation order, with aligned roads', () => {
    const plan = buildCountyPlan(3);
    const town = plan.towns[0]!;
    const a = new WorldGrid(36, 36, false);
    const b = new WorldGrid(36, 36, false);
    const opts = { density: 1, lootMult: 1, wantHome: false };
    generateSector(a, plan, town.sx0, town.sy0, opts);
    generateSector(a, plan, town.sx0 + 1, town.sy0, opts);
    generateSector(b, plan, town.sx0 + 1, town.sy0, opts);
    generateSector(b, plan, town.sx0, town.sy0, opts);
    expect(JSON.stringify(a.toData().chunks)).toBe(JSON.stringify(b.toData().chunks));
    // The main road crosses the shared edge on both sides.
    const edgeX = (town.sx0 + 1) * SECTOR_SIZE;
    const y = town.sy0 * SECTOR_SIZE + 46;
    const paved = [FloorMat.ASPHALT, FloorMat.ROAD_LINE];
    expect(paved).toContain(a.get('floorId', edgeX - 1, y, 0));
    expect(paved).toContain(a.get('floorId', edgeX, y, 0));
  });

  it('puts every building door of a town sector next to walkable ground', () => {
    const plan = buildCountyPlan(5);
    const t = plan.towns[0]!;
    const w = new WorldGrid(36, 36, false);
    const res = generateSector(w, plan, t.sx0 + 1, t.sy0 + 1, { density: 1, lootMult: 1, wantHome: false });
    expect(res.buildings.length).toBeGreaterThan(8);
    for (const b of res.buildings) {
      const d = b.frontDoor;
      const outside = d.edge === 'N' ? (d.y === b.rect.y0 ? [d.x, d.y - 1] : [d.x, d.y]) : (d.x === b.rect.x0 ? [d.x - 1, d.y] : [d.x, d.y]);
      expect(tileWalkable(w, outside[0]!, outside[1]!, 0), `${b.kind} door`).toBe(true);
    }
  });
});

describe('county streaming', () => {
  it('starts the player at home with the surroundings generated and simulated', () => {
    const sim = countySim();
    const st = sim.state.stream!;
    expect(st.generated.length).toBeGreaterThanOrEqual(4);
    expect(st.active.length).toBe(25);
    expect(sim.state.zombies.length).toBeGreaterThan(10);
    const p = sim.state.player.actor.pos;
    expect(tileWalkable(sim.state.world, Math.floor(p.x), Math.floor(p.y), 0)).toBe(true);
    expect(sim.state.zombies.every((z) => Math.hypot(z.actor.pos.x - p.x, z.actor.pos.y - p.y) > 14)).toBe(true);
  });

  it('parks zombies and containers when the player leaves and brings them back on return', () => {
    const sim = countySim();
    const s = sim.state;
    const home = { ...s.player.actor.pos };
    const count = (): number => s.zombies.filter((z) => !z.actor.dead).length + Object.values(s.stream!.frozen).reduce((n, f) => n + f.zombies.length, 0) + s.stream!.migrants.length;
    const before = count();
    const homeZombies = s.zombies.length;
    const containers = s.containers.length;
    placePlayer(sim, home.x + 300 > s.world.width - 10 ? home.x - 300 : home.x + 300, home.y);
    run(sim, 40);
    expect(s.containers.length).not.toBe(containers);
    expect(count()).toBeGreaterThanOrEqual(before);
    placePlayer(sim, home.x, home.y);
    run(sim, 40);
    expect(Math.abs(s.zombies.length - homeZombies)).toBeLessThan(homeZombies * 0.5 + 5);
    expect(s.containers.length).toBeGreaterThan(containers * 0.5);
  });

  it('continues identically after save and load (hash-equal)', () => {
    const a = countySim(11);
    run(a, 120, { moveX: 1, moveY: 0 });
    const b = new Simulation(deserializeGameState(serializeGameState(a.state)));
    run(a, 240, (t) => ({ moveX: t % 90 < 45 ? 1 : 0, moveY: 1 }));
    run(b, 240, (t) => ({ moveX: t % 90 < 45 ? 1 : 0, moveY: 1 }));
    expect(hashState(b.state)).toBe(hashState(a.state));
  });

  it('keeps saves compact', () => {
    const sim = countySim();
    expect(serializeGameState(sim.state).length).toBeLessThan(1_500_000);
  });

  it('wakes parked zombies with loud noises and walks them toward the source', () => {
    const sim = countySim();
    const p = sim.state.player.actor.pos;
    emitSound(sim, { x: p.x, y: p.y, z: 0 }, 'META_EVENT', -1);
    expect(sim.state.stream!.migrants.length).toBeGreaterThan(0);
    const migrants = sim.state.stream!.migrants.length;
    const zombies = sim.state.zombies.length;
    run(sim, 60 * 30);
    expect(sim.state.stream!.migrants.length).toBeLessThan(migrants);
    expect(sim.state.zombies.length).toBeGreaterThan(zombies);
  });

  it('finds paths across the large world inside a bounded search window', () => {
    const sim = countySim();
    const p = sim.state.player.actor.pos;
    const w = sim.state.world;
    let goal: [number, number] | null = null;
    for (let d = 60; d < 90 && !goal; d++) if (tileWalkable(w, Math.floor(p.x) + d, Math.floor(p.y), 0)) goal = [Math.floor(p.x) + d, Math.floor(p.y)];
    expect(goal).not.toBeNull();
    const path = findPath(w, Math.floor(p.x), Math.floor(p.y), 0, goal![0], goal![1], 0, { ...HUMAN_PATH, canPickLocks: true, maxNodes: 40000 });
    expect(path).not.toBeNull();
  });
});
