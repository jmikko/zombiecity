import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { contextActions, hotkeyActions, type ContextAction } from '../src/sim/entities/context_actions';
import { isEdgeOpen } from '../src/sim/world/tile_flags';
import { hashState } from '../src/sim/save_load';
import { createVehicle } from '../src/sim/entities/vehicle';
import type { Simulation } from '../src/sim/sim_loop';
import type { PlayerIntent } from '../src/sim/intent';

const byId = (list: ContextAction[], id: string): ContextAction => {
  const a = list.find((it) => it.id === id);
  if (!a) throw new Error(`no action ${id} in ${list.map((it) => it.id).join(',')}`);
  return a;
};

/** Run a context action the way the view does: face its point and press its key / send its command. */
function perform(sim: Simulation, a: ContextAction): void {
  const intent: Partial<PlayerIntent> = { aimAt: a.face };
  if (a.run.kind === 'KEY') intent[a.run.key === 'grab' ? 'grab' : a.run.key] = true;
  if (a.run.kind === 'COMMAND') intent.commands = [a.run.command];
  run(sim, 1, intent);
}

describe('context actions: doors and windows', () => {
  it('offers open / barricade / lock on the front door with why-not reasons', () => {
    const sim = quietSim();
    placePlayer(sim, 14.5, 19.0);
    sim.state.player.actor.facing = { x: 0, y: 1 };              // looking away from the door
    const list = contextActions(sim.state, { x: 14.5, y: 18.05, z: 0 });
    const open = byId(list, 'interact');
    expect(open.enabled).toBe(true);
    expect(open.label).toMatch(/Open door/);
    expect(open.key).toBe('interact');
    expect(byId(list, 'barricade').reason).toMatch(/Hammer/);
    expect(byId(list, 'lock').reason).toMatch(/inside/);
    expect(sim.state.player.actor.facing).toEqual({ x: 0, y: 1 }); // probing restores the facing
    perform(sim, open);
    expect(isEdgeOpen(sim.state.world, 14, 18, 0, 'N')).toBe(true);
  });

  it('barricading is enabled once the tools are carried, and starts on that door', () => {
    const sim = quietSim();
    placePlayer(sim, 14.5, 19.0);
    give(sim, 'Hammer'); give(sim, 'Nails', 2); give(sim, 'WoodenPlank', 1);
    const b = byId(contextActions(sim.state, { x: 14.5, y: 18.05, z: 0 }), 'barricade');
    expect(b.enabled).toBe(true);
    expect(b.label).toBe('Barricade (0/4)');
    perform(sim, b);
    expect(sim.state.player.action?.kind).toBe('BARRICADE');
  });

  it('says the target is too far instead of walking there', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 25.5);
    const open = byId(contextActions(sim.state, { x: 14.5, y: 18.05, z: 0 }), 'interact');
    expect(open.enabled).toBe(false);
    expect(open.reason).toMatch(/too far/);
    expect(hotkeyActions(contextActions(sim.state, { x: 14.5, y: 18.05, z: 0 }))).toEqual([]);
  });
});

describe('context actions: furniture, corpses, vehicles, garden', () => {
  it('searches and lifts the dresser', () => {
    const sim = quietSim();
    placePlayer(sim, 16.45, 17.5);
    const list = contextActions(sim.state, { x: 17.5, y: 17.5, z: 0 });
    const search = byId(list, 'interact');
    expect(search.enabled).toBe(true);
    expect(search.label).toMatch(/Search/);
    expect(byId(list, 'lift').enabled).toBe(true);
    const keys = hotkeyActions(list).map((a) => a.key);
    expect(keys).toEqual(['interact', 'grab']);
    perform(sim, search);
    expect(sim.state.player.action?.kind).toBe('LOOT');
  });

  it('buries a corpse with a shovel (F does the same) and needs a lighter to burn it', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    const z = addZombie(sim, 6.3, 5.5);
    z.actor.dead = true;
    give(sim, 'Shovel');
    const list = contextActions(sim.state, { x: 6.3, y: 5.5, z: 0 });
    const bury = byId(list, 'bury');
    expect(bury.enabled).toBe(true);
    expect(bury.key).toBe('interact');
    expect(byId(list, 'burn').reason).toMatch(/Lighter/);
    perform(sim, bury);
    expect(sim.state.zombies.includes(z)).toBe(false);
  });

  it('a locked car can be inspected but not boarded; hotwiring explains what it needs', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 3.5);
    createVehicle(sim.state, 'SEDAN', { x: 5.5, y: 5.5, z: 0 }, false, 0.5);   // no key: locked
    const list = contextActions(sim.state, { x: 5.5, y: 5.5, z: 0 });
    expect(byId(list, 'board').reason).toMatch(/locked/);
    expect(byId(list, 'inspect').enabled).toBe(true);
    expect(byId(list, 'hotwire').reason).toMatch(/Mechanics/);
    expect(byId(list, 'refuel').reason).toMatch(/Gasoline/);
  });

  it('tills grass on the exact clicked tile with a trowel', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    expect(contextActions(sim.state, { x: 6.5, y: 5.5, z: 0 }).some((a) => a.id === 'till')).toBe(false);
    give(sim, 'Trowel');
    const till = byId(contextActions(sim.state, { x: 6.5, y: 5.5, z: 0 }), 'till');
    expect(till.enabled).toBe(true);
    perform(sim, till);
    expect(sim.state.player.action).toMatchObject({ kind: 'BUILD', itemId: 'Trowel', tile: { x: 6, y: 5, z: 0 } });
  });

  it('disables everything while busy and returns nothing while asleep', () => {
    const sim = quietSim();
    placePlayer(sim, 16.45, 17.5);
    perform(sim, byId(contextActions(sim.state, { x: 17.5, y: 17.5, z: 0 }), 'interact'));
    expect(contextActions(sim.state, { x: 17.5, y: 17.5, z: 0 }).every((a) => !a.enabled)).toBe(true);
    sim.state.player.sleeping = true;
    expect(contextActions(sim.state, { x: 17.5, y: 17.5, z: 0 })).toEqual([]);
  });

  it('probing never changes the game state', () => {
    const sim = quietSim();
    placePlayer(sim, 14.5, 19.0);
    const before = hashState(sim.state);
    for (let y = 15; y < 22; y++) for (let x = 10; x < 19; x++) contextActions(sim.state, { x: x + 0.5, y: y + 0.1, z: 0 });
    expect(hashState(sim.state)).toBe(before);
  });
});
