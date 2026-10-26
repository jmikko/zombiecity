import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, give, addZombie } from './helpers/sim_helpers';
import { createNpc } from '../src/sim/spawn_entities';
import { weaponWoundsHuman } from '../src/sim/combat/damage';
import { igniteArea, updateHazards } from '../src/sim/entities/throwables';
import { createVehicle } from '../src/sim/entities/vehicle';
import { ITEMS } from '../src/data/items_registry';
import type { NpcArchetype } from '../src/sim/game_state';
import { furnitureDef } from '../src/data/furniture_registry';

/** Average body hits (no headshots, no bleeding) it takes a weapon to kill a survivor. */
function hitsToKill(weaponId: string, archetype: NpcArchetype = 'CAUTIOUS_NEUTRAL', trials = 40): number {
  const w = ITEMS.get(weaponId)!.weapon!;
  let total = 0;
  for (let t = 0; t < trials; t++) {
    const sim = quietSim({ seed: 500 + t });
    placePlayer(sim, 4.5, 4.5);
    const npc = createNpc(sim.state, { x: 6.5, y: 4.5, z: 0 }, archetype);
    let n = 0;
    while (!npc.actor.dead && n < 100) {
      n++;
      weaponWoundsHuman(sim, sim.state.player, npc, w.kind, w.damage);
    }
    total += n;
  }
  return total / trials;
}

describe('weapons against people', () => {
  it('ranks weapons by power and kills in a few hits', () => {
    const nail = hitsToKill('NailGun');
    const pistol = hitsToKill('Pistol9mm');
    const magnum = hitsToKill('MagnumRevolver');
    expect(nail).toBeLessThanOrEqual(4.8);
    expect(pistol).toBeLessThanOrEqual(3.2);
    expect(magnum).toBeLessThanOrEqual(2);
    expect(magnum).toBeLessThan(pistol);
    expect(pistol).toBeLessThan(nail);
    expect(hitsToKill('FireAxe')).toBeLessThanOrEqual(3.5);
    expect(hitsToKill('BaseballBat')).toBeLessThanOrEqual(5);
    // Armour still helps, but does not make raiders bullet sponges.
    expect(hitsToKill('NailGun', 'HOSTILE_RAIDER')).toBeLessThanOrEqual(6);
  });

  it('a 9mm headshot kills outright', () => {
    const sim = quietSim();
    const npc = createNpc(sim.state, { x: 6.5, y: 4.5, z: 0 }, 'CAUTIOUS_NEUTRAL');
    weaponWoundsHuman(sim, sim.state.player, npc, 'FIREARM', ITEMS.get('Pistol9mm')!.weapon!.damage, true);
    expect(npc.actor.dead).toBe(true);
  });

  it('the player drops a survivor with a nail gun in a couple of seconds', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 3.5);
    const npc = createNpc(sim.state, { x: 6.5, y: 3.5, z: 0 }, 'CAUTIOUS_NEUTRAL');
    give(sim, 'NailGun');
    sim.state.player.equipped = 'NailGun';
    sim.state.player.loadedAmmo = 30;
    run(sim, 60 * 3, () => ({ aim: true, attack: true, aimAt: { x: npc.actor.pos.x, y: npc.actor.pos.y } }));
    expect(npc.actor.dead).toBe(true);
    expect(sim.state.player.loadedAmmo).toBeGreaterThanOrEqual(30 - 12);
  });
});

describe('fire against people and vehicles', () => {
  it('a survivor caught in fire keeps burning after stepping out', () => {
    const sim = quietSim();
    const npc = createNpc(sim.state, { x: 6.5, y: 4.5, z: 0 }, 'CAUTIOUS_NEUTRAL');
    igniteArea(sim, 6, 4, 0);
    updateHazards(sim, 1);
    const afterFire = npc.body.health;
    expect(npc.burnTimer).toBeGreaterThan(0);
    sim.state.fires = [];
    for (let i = 0; i < 6 * 60; i++) updateHazards(sim, 1 / 60);
    expect(npc.body.health).toBeLessThan(afterFire - 15);
    expect(npc.burnTimer).toBe(0);
  });

  it('a thermite grenade nearly kills a survivor it lands on; a Molotov hurts badly', () => {
    const exposure = (item: string): number => {
      const sim = quietSim();
      placePlayer(sim, 2.5, 4.5);
      const npc = createNpc(sim.state, { x: 7.5, y: 4.5, z: 0 }, 'CAUTIOUS_NEUTRAL');
      give(sim, item);
      sim.state.player.equipped = item;
      run(sim, 1, { aim: true, attack: true, aimAt: { x: 7.5, y: 4.5 } });
      // One second in the flames, then the survivor is pulled out.
      for (let i = 0; i < 60; i++) updateHazards(sim, 1 / 60);
      npc.actor.pos = { x: 2.5, y: 8.5, z: 0 };
      for (let i = 0; i < 20 * 60; i++) updateHazards(sim, 1 / 60);
      return 100 - npc.body.health;
    };
    expect(exposure('Molotov')).toBeGreaterThan(20);
    expect(exposure('ThermiteGrenade')).toBeGreaterThan(70);
  });

  it('thermite under a car wrecks it; a Molotov only chars it', () => {
    const burn = (heat: number) => {
      const sim = quietSim();
      const v = createVehicle(sim.state, 'SEDAN', { x: 5.5, y: 5.5, z: 0 }, true, 1.0);
      igniteArea(sim, 5, 5, 0, heat);
      for (let i = 0; i < 25 * 60; i++) updateHazards(sim, 1 / 60);
      return v;
    };
    const molotov = burn(1);
    expect(molotov.parts.body.condition).toBeLessThan(90);
    expect(molotov.parts.body.condition).toBeGreaterThan(0);
    const thermite = burn(ITEMS.get('ThermiteGrenade')!.throwable!.heat!);
    expect(thermite.parts.engine.condition).toBe(0);
    expect(thermite.parts.body.condition).toBe(0);
    expect(thermite.fuel).toBe(0);
  });

  it('a thermite grenade thrown onto a survivor kills them', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 4.5);
    const npc = createNpc(sim.state, { x: 8.5, y: 4.5, z: 0 }, 'CAUTIOUS_NEUTRAL');
    give(sim, 'ThermiteGrenade');
    sim.state.player.equipped = 'ThermiteGrenade';
    run(sim, 1, { aim: true, attack: true, aimAt: { x: 8.5, y: 4.5 } });
    run(sim, 10 * 60);
    expect(npc.actor.dead).toBe(true);
  });

  it('thermite thrown onto a parked car prop guts it and burns the trunk; a Molotov only chars it', () => {
    const throwAtCar = (item: string, seconds: number) => {
      const sim = quietSim();
      placePlayer(sim, 14.5, 25.5);
      expect(furnitureDef(sim.state.world.get('furnitureId', 20, 25, 0))?.key).toBe('CAR');
      sim.state.containers.push({ id: 9999, x: 20, y: 25, z: 0, name: 'Car Trunk', items: [{ itemId: 'Bandage', count: 1 }], searched: false });
      give(sim, item);
      sim.state.player.equipped = item;
      run(sim, 1, { aim: true, attack: true, aimAt: { x: 20.5, y: 25.5 } });
      expect(sim.state.fires.some((f) => f.x === 20 && f.y === 25)).toBe(true);
      run(sim, seconds * 60);
      return sim;
    };
    const thermite = throwAtCar('ThermiteGrenade', 8);
    expect(furnitureDef(thermite.state.world.get('furnitureId', 20, 25, 0))?.key).toBe('BURNT_CAR');
    expect(thermite.state.containers.some((c) => c.x === 20 && c.y === 25)).toBe(false);
    const molotov = throwAtCar('Molotov', 12);
    expect(furnitureDef(molotov.state.world.get('furnitureId', 20, 25, 0))?.key).toBe('CAR');
    expect(molotov.state.furnitureHp['20,25,0']).toBeLessThan(80);
  });

  it('fire chars living and dead bodies, thermite faster; untouched bodies stay clean', () => {
    const sim = quietSim();
    const walker = addZombie(sim, 6.5, 4.5);
    const corpse = addZombie(sim, 7.5, 4.5);
    corpse.actor.dead = true;
    const bystander = addZombie(sim, 14.5, 4.5);
    igniteArea(sim, 7, 4, 0);
    for (let i = 0; i < 3 * 60; i++) updateHazards(sim, 1 / 60);
    expect(corpse.scorch).toBeGreaterThan(0.4);
    expect(walker.scorch).toBeGreaterThan(0.4);
    expect(bystander.scorch ?? 0).toBe(0);
    for (let i = 0; i < 6 * 60; i++) updateHazards(sim, 1 / 60);
    expect(corpse.scorch).toBe(1);

    const hot = quietSim();
    const npc = createNpc(hot.state, { x: 6.5, y: 4.5, z: 0 }, 'CAUTIOUS_NEUTRAL');
    igniteArea(hot, 6, 4, 0, ITEMS.get('ThermiteGrenade')!.throwable!.heat!);
    for (let i = 0; i < 60; i++) updateHazards(hot, 1 / 60);
    expect(npc.scorch).toBeGreaterThan(0.6);
  });
});

