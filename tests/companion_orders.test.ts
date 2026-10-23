import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer, addZombie } from './helpers/sim_helpers';
import { orderCompanion } from '../src/sim/ai/npc_companion';
import { updateCompanion, hasCarryCompanion, COMPANION_CARRY_BONUS } from '../src/sim/ai/companion_orders';
import { addItem, countOf } from '../src/sim/entities/inventory';
import { createNpc } from '../src/sim/spawn_entities';
import { carryCapacity } from '../src/sim/entities/wearables';
import { updateNpcs } from '../src/sim/ai/npc_brain';

describe('Survivors 2.0: Companion Orders & Morale', () => {
  function setupCompanion() {
    const sim = quietSim();
    placePlayer(sim, 5, 5);
    const npc = createNpc(sim.state, { x: 5.5, y: 5, z: 0 }, 'CAUTIOUS_NEUTRAL');
    npc.companion = true;
    npc.order = 'FOLLOW';
    npc.morale = 80;
    return { sim, p: sim.state.player, npc };
  }

  it('orders companion to GUARD_AREA and keeps position within guard radius', () => {
    const { sim, npc } = setupCompanion();
    orderCompanion(sim, npc.actor.id, 'GUARD_AREA', { x: 10, y: 10, z: 0 });

    expect(npc.order).toBe('GUARD_AREA');
    expect(npc.guardPoint).toEqual({ x: 10, y: 10, z: 0 });

    // Place npc outside guard radius (distance > 6)
    npc.actor.pos = { x: 20, y: 10, z: 0 };
    updateNpcs(sim, 1 / 60);

    // Goal set toward guardPoint
    expect(npc.brain.goal).toEqual({ x: 10, y: 10, z: 0 });
  });

  it('CARRY order provides +15 carry capacity bonus to player', () => {
    const { sim, p, npc } = setupCompanion();
    const baseCap = carryCapacity(p, 0);

    orderCompanion(sim, npc.actor.id, 'CARRY');
    expect(npc.order).toBe('CARRY');
    expect(hasCarryCompanion(sim.state)).toBe(true);

    p.carryBonus = COMPANION_CARRY_BONUS;
    expect(carryCapacity(p, 0)).toBe(baseCap + 15);
  });

  it('WATCH order wakes sleeping player when zombies approach within 12 tiles', () => {
    const { sim, p, npc } = setupCompanion();
    orderCompanion(sim, npc.actor.id, 'WATCH');
    expect(npc.order).toBe('WATCH');

    // Put player to sleep
    p.sleeping = true;

    // Spawn zombie outside 12 tiles -> player keeps sleeping
    const farZ = addZombie(sim, 25, 5, 0, 'SHAMBLER');
    updateCompanion(sim, npc, 1 / 60, 60);
    expect(p.sleeping).toBe(true);

    // Move zombie within 8 tiles
    farZ.actor.pos = { x: 10, y: 5, z: 0 };
    updateCompanion(sim, npc, 1 / 60, 60);
    // Companion wakes player!
    expect(p.sleeping).toBe(false);
  });

  it('LOOT_BUILDING transfers companion inventory into target crate', () => {
    const { sim, npc } = setupCompanion();
    const crate = {
      id: 99,
      x: 6,
      y: 5,
      z: 0,
      name: 'Storage Crate',
      items: [],
      searched: true,
    };
    sim.state.containers.push(crate);

    addItem(npc.inventory.items, 'CannedBeans', 2);
    orderCompanion(sim, npc.actor.id, 'LOOT_BUILDING', undefined, 99);

    updateCompanion(sim, npc, 1 / 60, 60);
    expect(countOf(npc.inventory.items, 'CannedBeans')).toBe(0);
    expect(countOf(crate.items, 'CannedBeans')).toBe(2);
  });

  it('companion leaves when morale drops below 20 due to hunger and wounds', () => {
    const { sim, npc } = setupCompanion();
    npc.morale = 25;
    npc.vitals.hunger = 80;
    npc.vitals.thirst = 80;

    // Advance game seconds so morale drops below 20
    updateCompanion(sim, npc, 1 / 60, 7200);

    expect(npc.morale).toBeLessThan(20);
    expect(npc.companion).toBe(false);
  });
});
