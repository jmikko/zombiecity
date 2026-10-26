import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, give } from './helpers/sim_helpers';
import { placeTargetAt, placementProblem, placeWhatForItem, type PlaceWhat, type PlaceAt } from '../src/sim/entities/placement';
import { furnitureByKey, furnitureDef } from '../src/data/furniture_registry';
import { edgeStructure } from '../src/sim/world/tile_flags';
import { XP_THRESHOLDS } from '../src/data/skills_registry';

const place = (sim: ReturnType<typeof quietSim>, what: PlaceWhat, at: PlaceAt): void =>
  run(sim, 1, { commands: [{ type: 'PLACE', what, at }] });

describe('click-to-place', () => {
  it('snaps edge structures to the nearest tile edge, everything else to the tile', () => {
    const wall: PlaceWhat = { kind: 'STRUCTURE', id: 'WOOD_WALL' };
    expect(placeTargetAt(wall, 5.5, 5.9, 0)).toEqual({ x: 5, y: 6, z: 0, edge: 'N' });
    expect(placeTargetAt(wall, 5.1, 5.5, 0)).toEqual({ x: 5, y: 5, z: 0, edge: 'W' });
    expect(placeTargetAt(wall, 5.95, 5.5, 0)).toEqual({ x: 6, y: 5, z: 0, edge: 'W' });
    expect(placeTargetAt({ kind: 'GENERATOR' }, 5.9, 5.9, 0)).toEqual({ x: 5, y: 5, z: 0 });
  });

  it('maps placeable inventory items to placement kinds', () => {
    expect(placeWhatForItem('SolarPanel')).toEqual({ kind: 'SOLAR' });
    expect(placeWhatForItem('TrapBear')).toEqual({ kind: 'TRAP', itemId: 'TrapBear' });
    expect(placeWhatForItem('SeedsPotato')).toEqual({ kind: 'SOW', seed: 'Potato' });
    expect(placeWhatForItem('Bandage')).toBeNull();
  });

  it('places on the clicked tile whatever the player faces, and refuses tiles out of reach', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    sim.state.player.actor.facing = { x: -1, y: 0 };            // facing away from the target
    give(sim, 'Generator', 2);
    expect(placementProblem(sim.state, sim.state.player, { kind: 'GENERATOR' }, { x: 8, y: 4, z: 0 })).toBe('too far away');
    place(sim, { kind: 'GENERATOR' }, { x: 8, y: 4, z: 0 });
    expect(sim.state.env.generators).toHaveLength(0);
    place(sim, { kind: 'GENERATOR' }, { x: 6, y: 5, z: 0 });
    expect(furnitureDef(sim.state.world.get('furnitureId', 6, 5, 0))?.key).toBe('GENERATOR');
    expect(placementProblem(sim.state, sim.state.player, { kind: 'GENERATOR' }, { x: 6, y: 5, z: 0 })).toBe('no free floor there');
  });

  it('sets traps, crates, wire and carried furniture down on the clicked tile', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const p = sim.state.player;
    give(sim, 'TrapSpikes');
    place(sim, { kind: 'TRAP', itemId: 'TrapSpikes' }, { x: 3, y: 5, z: 0 });
    expect(p.action?.tile).toEqual({ x: 3, y: 5, z: 0 });
    run(sim, 4 * 60);
    expect(sim.state.traps.some((t) => t.x === 3 && t.y === 5)).toBe(true);

    give(sim, 'CopperWire');
    place(sim, { kind: 'WIRE' }, { x: 5, y: 3, z: 0 });
    expect(sim.state.wireNodes).toContainEqual({ x: 5, y: 3, z: 0, isSolar: false });

    p.carrying = { furnitureId: furnitureByKey('TABLE').id, container: null };
    place(sim, { kind: 'FURNITURE' }, { x: 6, y: 4, z: 0 });
    expect(p.carrying).toBeNull();
    expect(furnitureDef(sim.state.world.get('furnitureId', 6, 4, 0))?.key).toBe('TABLE');
  });

  it('builds tile and edge structures where clicked', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const p = sim.state.player;
    p.skills.xp.Carpentry = XP_THRESHOLDS[2]!;
    give(sim, 'Hammer');
    give(sim, 'WoodenPlank', 20);
    give(sim, 'Nails', 20);
    place(sim, { kind: 'STRUCTURE', id: 'WOOD_WALL' }, { x: 5, y: 5, z: 0, edge: 'N' });
    expect(p.action?.kind).toBe('BUILD');
    run(sim, 20 * 60);
    expect(edgeStructure(sim.state.world, 5, 5, 0, 'N')).toBe('WALL');
    place(sim, { kind: 'STRUCTURE', id: 'WORKBENCH' }, { x: 3, y: 4, z: 0 });
    run(sim, 20 * 60);
    expect(furnitureDef(sim.state.world.get('furnitureId', 3, 4, 0))?.key).toBe('WORKBENCH');
  });
});
