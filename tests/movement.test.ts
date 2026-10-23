import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer } from './helpers/sim_helpers';
import { toggleOpening } from '../src/sim/world/construction';
import { viewLevel } from '../src/sim/entities/actor';

describe('player movement & collision', () => {
  it('W moves north-west on screen: world (-1,-1)', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    run(sim, 30, { moveX: -1, moveY: -1 });
    const p = sim.state.player.actor.pos;
    expect(p.x).toBeLessThan(5.5);
    expect(p.y).toBeLessThan(5.5);
    expect(p.x).toBeCloseTo(p.y, 6);
  });

  it('collides with a thin north wall (house south wall)', () => {
    const sim = quietSim();
    placePlayer(sim, 12.5, 19.5);              // yard, south of the wall at y = 18
    run(sim, 120, { moveX: 0, moveY: -1 });    // walk north into the wall
    const a = sim.state.player.actor;
    expect(a.pos.y).toBeGreaterThanOrEqual(18 + a.radius - 1e-6);
    expect(a.pos.y).toBeLessThan(18.4);
  });

  it('collides with a thin west wall from both sides', () => {
    const sim = quietSim();
    placePlayer(sim, 8.5, 12.5);
    run(sim, 120, { moveX: 1, moveY: 0 });
    expect(sim.state.player.actor.pos.x).toBeLessThanOrEqual(10 - 0.3 + 1e-6);
  });

  it('is blocked by a closed door and passes through it when open', () => {
    const sim = quietSim();
    placePlayer(sim, 14.5, 19.5);
    run(sim, 90, { moveX: 0, moveY: -1 });
    expect(sim.state.player.actor.pos.y).toBeGreaterThan(18);
    toggleOpening(sim.state.world, { x: 14, y: 18, z: 0, edge: 'N' });
    run(sim, 90, { moveX: 0, moveY: -1 });
    expect(sim.state.player.actor.pos.y).toBeLessThan(17.6);
  });

  it('cannot walk through furniture', () => {
    const sim = quietSim();
    placePlayer(sim, 17.5, 15.5);               // living room, bookshelf at (17, 14)
    run(sim, 90, { moveX: 0, moveY: -1 });
    expect(sim.state.player.actor.pos.y).toBeGreaterThanOrEqual(15 + 0.3 - 1e-6);
  });

  it('climbs the stairs smoothly to z = 1 and comes back down', () => {
    const sim = quietSim();
    placePlayer(sim, 11.5, 10.5);               // stair entry tile (11, 10, 0)
    const elevations: number[] = [];
    run(sim, 120, (t) => { if (t % 10 === 0) elevations.push(sim.state.player.actor.pos.z); return { moveX: 0, moveY: 1 }; });
    const a = sim.state.player.actor;
    expect(a.level).toBe(1);
    expect(a.pos.z).toBe(1);
    expect(a.stairRun).toBe(-1);
    expect(a.pos.y).toBeGreaterThan(14);
    // Smooth: several intermediate elevations strictly between floors.
    expect(elevations.filter((e) => e > 0.05 && e < 0.95).length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < elevations.length; i++) expect(elevations[i]!).toBeGreaterThanOrEqual(elevations[i - 1]! - 1e-9);
    run(sim, 150, { moveX: 0, moveY: -1 });
    expect(a.level).toBe(0);
    expect(a.pos.z).toBe(0);
    expect(viewLevel(a)).toBe(0);
  });

  it('cannot leave the stairs sideways', () => {
    const sim = quietSim();
    placePlayer(sim, 11.5, 10.5);
    run(sim, 40, { moveX: 0, moveY: 1 });
    expect(sim.state.player.actor.stairRun).toBe(0);
    run(sim, 60, { moveX: 1, moveY: 0 });
    const a = sim.state.player.actor;
    expect(Math.floor(a.pos.x)).toBe(11);
  });

  it('cannot fall into the stairwell from the upper floor sides', () => {
    const sim = quietSim();
    placePlayer(sim, 12.5, 12.5, 1);            // upper hall, east of the stairwell
    run(sim, 90, { moveX: -1, moveY: 0 });
    const a = sim.state.player.actor;
    expect(a.pos.x).toBeGreaterThanOrEqual(12 + a.radius - 1e-6);
    expect(a.level).toBe(1);
  });

  it('faces the mouse cursor on its own floor', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    run(sim, 1, { aimAt: { x: 8.5, y: 5.5 } });
    expect(sim.state.player.actor.facing.x).toBeCloseTo(1, 6);
    expect(sim.state.player.actor.facing.y).toBeCloseTo(0, 6);
  });
});
