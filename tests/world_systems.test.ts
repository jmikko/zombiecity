import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { findInteractable, interact } from '../src/sim/entities/interactions';
import { createVehicle } from '../src/sim/entities/vehicle';
import { createNpc } from '../src/sim/spawn_entities';
import { setCompanionOrder } from '../src/sim/ai/companion_orders';
import { countOf } from '../src/sim/entities/inventory';
import { createTutorial, setTutorialStep } from '../src/sim/tutorial';
import { STEP_DEFS } from '../src/sim/tutorial_steps';
import { DEFENSE_TOTAL, DEFENSE_WAVES } from '../src/sim/tutorial_defense';

describe('corpses: F buries or burns', () => {
  it('names the corpse and what F will do, then buries it and completes the tutorial page', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const z = addZombie(sim, 5.3, 4.5);
    z.actor.dead = true;
    sim.state.tutorial = createTutorial();
    setTutorialStep(sim.state.tutorial, 'CORPSE_SANITATION');
    expect(findInteractable(sim.state, sim.state.player)?.label).toMatch(/^A fresh corpse: bury it with a Shovel/);
    give(sim, 'Lighter');
    expect(findInteractable(sim.state, sim.state.player)?.label).toBe('Burn the fresh corpse (lighter)');
    give(sim, 'Shovel');
    expect(findInteractable(sim.state, sim.state.player)?.label).toBe('Bury the fresh corpse (shovel)');
    interact(sim, sim.state.player);
    expect(sim.state.zombies.includes(z)).toBe(false);
    expect(sim.state.tutorial.progress).toBeGreaterThanOrEqual(1);
  });
});

describe('vehicles: F opens the vehicle panel', () => {
  it('shows the panel of a locked car without opening its trunk', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 6.5);
    const v = createVehicle(sim.state, 'SEDAN', { x: 5.5, y: 5.5, z: 0 }, false, 0.5)   // false: needs a key;
    for (const st of sim.state.player.inventory.items) if (st.itemId === 'CarKey') st.count = 0;
    const opened: number[] = [];
    const inspected: number[] = [];
    sim.bus.on('CONTAINER_SEARCHED', (e) => opened.push(e.containerId));
    sim.bus.on('VEHICLE_INSPECT', (e) => inspected.push(e.vehicleId));
    run(sim, 1, { interact: true });
    expect(opened).toEqual([]);
    expect(inspected).toEqual([v.id]);
    give(sim, 'CarKey');
    run(sim, 1, { interact: true });
    expect(opened).toEqual([v.trunkContainerId]);
  });
});

describe('companions', () => {
  it('eat and drink from their own pack when hungry or thirsty', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const n = createNpc(sim.state, { x: 5.5, y: 4.5, z: 0 }, 'CAUTIOUS_NEUTRAL');
    n.companion = true;
    n.inventory.items = [{ itemId: 'WaterBottle', count: 1 }, { itemId: 'Chips', count: 1 }];
    n.vitals.hunger = 70;
    n.vitals.thirst = 70;
    run(sim, 2);
    expect(n.vitals.hunger).toBeLessThan(70);
    expect(n.vitals.thirst).toBeLessThan(70);
    expect(countOf(n.inventory.items, 'WaterBottle')).toBe(0);
  });

  it('guard where the player stands, and refuse to stash without a crate', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const n = createNpc(sim.state, { x: 8.5, y: 4.5, z: 0 }, 'CAUTIOUS_NEUTRAL');
    n.companion = true;
    setCompanionOrder(sim, n, 'GUARD_AREA');
    expect(n.guardPoint).toEqual({ x: 4.5, y: 4.5, z: 0 });
    sim.state.containers = [];
    setCompanionOrder(sim, n, 'LOOT_BUILDING');
    expect(n.order).toBe('GUARD_AREA');
    sim.state.containers.push({ id: 777, x: 6, y: 6, z: 0, name: 'Crate', items: [], searched: true });
    setCompanionOrder(sim, n, 'LOOT_BUILDING');
    expect(n.order).toBe('LOOT_BUILDING');
    expect(n.targetCrateId).toBe(777);
  });
});

describe('radio and tutorial guides', () => {
  it('reports static instead of silence outside the campaign', () => {
    const sim = quietSim();
    let seen = 0;
    sim.bus.on('MESSAGE', () => seen++);
    for (let i = 0; i < 6; i++) sim.bus.emit('RADIO_LISTEN', { actorId: sim.state.player.actor.id });
    expect(seen).toBeGreaterThanOrEqual(6);
  });

  it('the vehicle, sanitation, survivor and map pages each have a full guide', () => {
    for (const step of ['VEHICLES', 'WILDERNESS', 'CORPSE_SANITATION', 'SURVIVORS', 'MAP_RADIO'] as const) {
      const g = STEP_DEFS[step].guide;
      expect(g, step).toBeDefined();
      expect(g!.build.length + g!.use.length, step).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('tutorial final test: night defense', () => {
  it('sends three waves that hunt the player and completes only when all are down', () => {
    expect(STEP_DEFS.SURVIVE.target).toBe(DEFENSE_TOTAL);
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const t = createTutorial();
    sim.state.tutorial = t;
    setTutorialStep(t, 'SURVIVE');
    const leftover = addZombie(sim, 6.5, 6.5);
    leftover.actor.dead = true;                                  // old corpses must not count as a win
    run(sim, 60);
    expect(t.step).toBe('SURVIVE');
    run(sim, 5 * 60);
    const attackers = () => sim.state.zombies.filter((z) => !z.actor.dead && z !== leftover);
    expect(attackers().length).toBe(DEFENSE_WAVES[0]!.types.length);
    expect(attackers().every((z) => z.ai.mode === 'PURSUE' && z.ai.targetId === sim.state.player.actor.id)).toBe(true);
    for (const z of attackers()) z.actor.dead = true;
    run(sim, 1);
    expect(t.progress).toBe(3);
    expect(t.step).toBe('SURVIVE');                              // more waves to come
    for (const w of DEFENSE_WAVES.slice(1)) {
      run(sim, (w.at - t.defense!.clock + 0.5) * 60);
      for (const z of attackers()) z.actor.dead = true;
    }
    run(sim, 2);
    expect(t.step).toBe('COMPLETED');
  });
});
