import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer, addZombie } from './helpers/sim_helpers';
import { igniteArea, updateHazards } from '../src/sim/entities/throwables';
import { burnOut, edgePassage, exteriorWalls, fuelOf, igniteTile } from '../src/sim/world/fire_spread';
import { createVehicle } from '../src/sim/entities/vehicle';
import { FloorMat, WallMat } from '../src/data/materials';
import { burntVariant, furnitureByKey } from '../src/data/furniture_registry';
import { placeFurniture } from '../src/sim/world/world_builder';
import { TileFlags } from '../src/core/types';
import { setEdgeStructure } from '../src/sim/world/tile_flags';
import { deserializeGameState, hashState, serializeGameState } from '../src/sim/save_load';
import { findRunAt } from '../src/sim/world/stairs';
import { burnStairRun } from '../src/sim/world/fire_collapse';
import type { Simulation } from '../src/sim/sim_loop';

/** Advance hazards in 1/60 s steps until nothing burns (or `maxSeconds` pass). */
function burn(sim: Simulation, maxSeconds: number): void {
  for (let i = 0; i < maxSeconds * 60 && sim.state.fires.length > 0; i++) updateHazards(sim, 1 / 60);
}

function furnitureIn(sim: Simulation, key: string, x0: number, y0: number, x1: number, y1: number): number {
  const id = furnitureByKey(key).id;
  let n = 0;
  for (let z = 0; z < 3; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (sim.state.world.get('furnitureId', x, y, z) === id) n++;
  return n;
}

function count(sim: Simulation, mat: number, x0: number, y0: number, x1: number, y1: number, z = 0): number {
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (sim.state.world.get('floorId', x, y, z) === mat) n++;
  return n;
}

describe('spreading fire', () => {
  it('a grass fire spreads past the Molotov patch and leaves scorched ground', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 2.5);
    igniteArea(sim, 5, 5, 0);
    burn(sim, 600);
    expect(sim.state.fires.length).toBe(0);
    expect(count(sim, FloorMat.SCORCHED, 0, 0, 32, 22)).toBeGreaterThan(9);
    // Roads and sidewalks don't burn.
    expect(count(sim, FloorMat.SCORCHED, 0, 22, 32, 29)).toBe(0);
  });

  it('a fire in the house burns it down: ash floors, walls gone, upper storey and roof collapsed', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 25.5);
    const w = sim.state.world;
    placeFurniture(w, 15, 13, 0, furnitureByKey('SINK').id);
    igniteArea(sim, 12, 16, 0);
    burn(sim, 1200);
    expect(count(sim, FloorMat.ASH, 10, 10, 18, 18)).toBeGreaterThan(40);
    expect(w.has(15, 16, 0, TileFlags.INTERIOR_TILE)).toBe(false);
    expect(w.has(12, 18, 0, TileFlags.WALL_NORTH)).toBe(false);          // siding south wall
    let upper = 0;
    let roof = 0;
    for (let y = 10; y < 18; y++) {
      for (let x = 10; x < 18; x++) {
        if (w.has(x, y, 1, TileFlags.SOLID_FLOOR)) upper++;
        if (w.has(x, y, 2, TileFlags.ROOF)) roof++;
      }
    }
    expect(upper).toBeLessThan(12);
    expect(roof).toBe(0);
    // The wooden stairs burn too: no steps up to a floor that is gone, no stairwell walls left in the air.
    for (let y = 11; y < 14; y++) {
      expect(w.has(11, y, 0, TileFlags.STAIRS_UP)).toBe(false);
      expect(w.has(11, y, 1, TileFlags.STAIRS_DOWN)).toBe(false);
      expect(w.get('floorId', 11, y, 0)).toBe(FloorMat.ASH);
    }
    expect(findRunAt(w, 11, 12, 0)).toBe(-1);
    expect(w.has(11, 14, 1, TileFlags.SOLID_FLOOR)).toBe(false);       // the landing fell in
    // Kitchen fixtures burn with the house.
    for (const k of ['SINK', 'STOVE', 'FRIDGE']) expect(furnitureIn(sim, k, 10, 10, 18, 18)).toBe(0);
    // A reload keeps the burnt run out of the stair index.
    expect(findRunAt(deserializeGameState(serializeGameState(sim.state)).world, 11, 12, 0)).toBe(-1);
  });

  it('someone on burning stairs ends up at the bottom, not stuck in the air', () => {
    const sim = quietSim();
    const w = sim.state.world;
    placePlayer(sim, 11.5, 12.5);
    const a = sim.state.player.actor;
    const i = findRunAt(w, 11, 12, 0);
    a.stairRun = i;
    a.pos.z = 0.5;
    burnStairRun(sim, i);
    expect(a.stairRun).toBe(-1);
    expect(a.level).toBe(0);
    expect(a.pos.z).toBe(0);
    expect(w.has(11, 12, 0, TileFlags.SOLID_FLOOR)).toBe(true);
  });

  it('never leaves an upper floor hanging over ground that has burnt out', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 25.5);
    const w = sim.state.world;
    igniteArea(sim, 12, 16, 0);
    for (let i = 0; i < 1200 * 60 && sim.state.fires.length > 0; i++) {
      updateHazards(sim, 1 / 60);
      if (i % 60 !== 0) continue;
      for (let y = 10; y < 18; y++) {
        for (let x = 10; x < 18; x++) {
          const burnt = w.get('floorId', x, y, 0) === FloorMat.ASH;
          if (burnt) expect(w.has(x, y, 1, TileFlags.SOLID_FLOOR) || w.has(x, y, 2, TileFlags.ROOF)).toBe(false);
        }
      }
    }
  });

  it('a Molotov against a wooden wall sets the wall and the room behind it alight', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 25.5);
    igniteArea(sim, 12, 18, 0);                                         // just outside the siding south wall
    const inside = sim.state.fires.find((f) => f.x === 12 && f.y === 17 && f.z === 0);
    expect(inside).toBeDefined();
    expect(inside!.remaining).toBeGreaterThan(20);                      // the room burns, not just the spill
    expect(exteriorWalls(sim.state.world, 12, 17, 0).some((e) => e.edge === 'N' && e.y === 18)).toBe(true);
    // The spill itself stops at the wall: nothing two tiles in.
    expect(sim.state.fires.some((f) => f.y < 17)).toBe(false);
  });

  it('a Molotov against brick only burns outside', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 25.5);
    for (let x = 10; x < 18; x++) setEdgeStructure(sim.state.world, { x, y: 18, z: 0, edge: 'N' }, 'WALL', WallMat.BRICK);
    igniteArea(sim, 12, 18, 0);
    expect(sim.state.fires.some((f) => f.y < 18)).toBe(false);
  });

  it('brick and concrete stop the flames; wooden walls slow them', () => {
    const sim = quietSim();
    const w = sim.state.world;
    const ref = { x: 5, y: 5, z: 0, edge: 'N' as const };
    expect(edgePassage(w, ref)).toBe(1);
    setEdgeStructure(w, ref, 'WALL', WallMat.BRICK);
    expect(edgePassage(w, ref)).toBe(0);
    setEdgeStructure(w, ref, 'WALL', WallMat.SIDING);
    expect(edgePassage(w, ref)).toBeGreaterThan(0);
    expect(edgePassage(w, ref)).toBeLessThan(1);
    expect(fuelOf(w, 24, 25, 0)).toBeNull();                              // asphalt
  });

  it('trees burn to charred snags and parked cars to wrecks', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 20.5);
    const w = sim.state.world;
    igniteTile(sim.state, 4, 8, 0);
    igniteTile(sim.state, 20, 25, 0);
    burn(sim, 600);
    expect(w.get('furnitureId', 4, 8, 0)).toBe(furnitureByKey('BURNT_TREE').id);
    expect(w.get('floorId', 4, 8, 0)).toBe(FloorMat.SCORCHED);
    expect(w.get('furnitureId', 20, 25, 0)).toBe(furnitureByKey('BURNT_CAR').id);
  });

  it('a burnt-out car keeps its model: a van burns into a van wreck', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 20.5);
    const w = sim.state.world;
    placeFurniture(w, 24, 25, 0, furnitureByKey('VAN').id);
    igniteTile(sim.state, 24, 25, 0);
    burn(sim, 600);
    expect(w.get('furnitureId', 24, 25, 0)).toBe(burntVariant('VAN').id);
    expect(furnitureByKey('BURNT_VAN').burntOf).toBe('VAN');
    expect(fuelOf(w, 24, 25, 0)).toBeNull();
  });

  it('a vehicle that catches fire burns on until it is a gutted wreck', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 20.5);
    const v = createVehicle(sim.state, 'SEDAN', { x: 24.5, y: 25.5, z: 0 }, true, 1.0);
    igniteArea(sim, 24, 25, 0);
    burn(sim, 300);
    expect(v.parts.body.condition).toBe(0);
    expect(v.fuel).toBe(0);
  });

  it('whoever stands on an upper floor that burns through falls a storey', () => {
    const sim = quietSim();
    const z = addZombie(sim, 12.5, 16.5, 1);
    burnOut(sim, 12, 16, 1);
    expect(sim.state.world.has(12, 16, 1, TileFlags.SOLID_FLOOR)).toBe(false);
    expect(z.actor.level).toBe(0);
  });

  it('is deterministic', () => {
    const run = (): string => {
      const sim = quietSim();
      placePlayer(sim, 3.5, 25.5);
      igniteArea(sim, 12, 16, 0);
      for (let i = 0; i < 90 * 60; i++) updateHazards(sim, 1 / 60);
      return hashState(sim.state);
    };
    expect(run()).toBe(run());
  });
});
