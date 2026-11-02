import { FloorMat } from '../src/data/materials';
import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { landingPoint } from '../src/sim/entities/throwables';
import { damageZombie } from '../src/sim/combat/damage';
import { zombieCanSee } from '../src/sim/ai/perception';
import { createNpc } from '../src/sim/spawn_entities';
import { createClock } from '../src/core/clock';
import { countOf } from '../src/sim/entities/inventory';
import { generateNeighborhood } from '../src/sim/world/proc_gen';
import { furnitureByKey } from '../src/data/furniture_registry';
import { SAVE_VERSION } from '../src/sim/game_state';
import { TileFlags } from '../src/core/types';
import { createGameState } from '../src/sim/spawn';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { dist } from '../src/core/vec';
import type { SoundEvent } from '../src/sim/events';

describe('distractions and fire', () => {
  it('firecrackers land, wait, then pop loudly enough (35) to pull hordes', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    give(sim, 'Firecrackers', 2);
    sim.state.player.equipped = 'Firecrackers';
    const sounds: SoundEvent[] = [];
    sim.bus.on('SOUND_EMITTED', (s) => sounds.push(s));
    run(sim, 1, { aim: true, attack: true, aimAt: { x: 4.5, y: 30 } });
    expect(sim.state.noiseMakers.length).toBe(1);
    expect(sim.state.noiseMakers[0]!.y).toBeLessThanOrEqual(4.5 + 12 + 1e-6);   // range-clamped
    run(sim, 60);
    expect(sounds.some((s) => s.sourceType === 'FIRECRACKER')).toBe(false);
    run(sim, 120);
    expect(sounds.filter((s) => s.sourceType === 'FIRECRACKER' && s.radius >= 30).length).toBeGreaterThan(3);
    expect(countOf(sim.state.player.inventory.items, 'Firecrackers')).toBe(1);
  });

  it('throws stop at walls', () => {
    const sim = quietSim();
    const land = landingPoint(sim, 12.5, 20.5, 12.5, 12.5, 0);     // into the house's south wall (no window at x=12)
    expect(land.y).toBeGreaterThan(18);
  });

  it('a Molotov sets an area ablaze and burns zombies to death', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 3.5);
    give(sim, 'Molotov');
    sim.state.player.equipped = 'Molotov';
    const z = addZombie(sim, 8.5, 3.5);
    run(sim, 1, { aim: true, attack: true, aimAt: { x: 8.5, y: 3.5 } });
    expect(sim.state.fires.length).toBe(9);
    run(sim, 8 * 60);
    expect(z.actor.dead).toBe(true);
    // The grass catches and burns on, but leaves the patch where it was lit scorched.
    run(sim, 6 * 60);
    expect(sim.state.world.get('floorId', 8, 3, 0)).toBe(FloorMat.SCORCHED);
  });

  it('crafts a Molotov from bottle + gasoline + rag', () => {
    const sim = quietSim();
    give(sim, 'EmptyBottle');
    give(sim, 'Gasoline');
    give(sim, 'RippedSheet');
    run(sim, 1, { commands: [{ type: 'CRAFT', recipe: 'MOLOTOV' }] });
    expect(countOf(sim.state.player.inventory.items, 'Molotov')).toBe(1);
  });
});

describe('new zombie types', () => {
  it('riot armour halves blunt damage', () => {
    const sim = quietSim();
    const riot = addZombie(sim, 5.5, 5.5, 0, 'RIOT');
    damageZombie(sim, riot, 1, -1, 0, 'BLUNT');
    expect(riot.maxHp - riot.hp).toBeCloseTo(0.5);
  });

  it('bloaters burst: nearby survivors without a visor get sick and may be infected', () => {
    let infected = 0;
    for (let i = 0; i < 60; i++) {
      const sim = quietSim({ seed: 100 + i });
      placePlayer(sim, 5.5, 5.5);
      sim.state.player.worn = {};
      const b = addZombie(sim, 6.2, 5.5, 0, 'BLOATER');
      damageZombie(sim, b, 99, -1, 0);
      expect(sim.state.player.vitals.sickness).toBeGreaterThan(0);
      if (sim.state.player.body.zombieInfected) infected++;
    }
    expect(infected).toBeGreaterThan(8);
    expect(infected).toBeLessThan(35);
    const safe = quietSim();
    placePlayer(safe, 5.5, 5.5);
    safe.state.player.worn = { HEAD: { itemId: 'RiotHelmet', count: 1 } };
    for (let i = 0; i < 20; i++) damageZombie(safe, addZombie(safe, 6.2, 5.5, 0, 'BLOATER'), 99, -1, 0);
    expect(safe.state.player.body.zombieInfected).toBe(false);
  });

  it('stalkers spot a flashlight from behind at long range', () => {
    const sim = quietSim();
    sim.state.clock = createClock(1, 0, 0);
    placePlayer(sim, 4.5, 4.5);
    const st = addZombie(sim, 4.5, 20.5, 0, 'STALKER');
    st.actor.facing = { x: 0, y: 1 };                     // looking away
    const sh = addZombie(sim, 5.5, 20.5, 0, 'SHAMBLER');
    sh.actor.facing = { x: 0, y: 1 };
    st.ai.mode = 'WANDER';
    sh.ai.mode = 'WANDER';
    expect(zombieCanSee(sim.state, st, sim.state.player)).toBe(false);
    sim.state.player.flashlightOn = true;
    expect(zombieCanSee(sim.state, st, sim.state.player)).toBe(true);
    expect(zombieCanSee(sim.state, sh, sim.state.player)).toBe(false);
  });
});

describe('survivors', () => {
  it('a cautious survivor joins for a gift and then follows or holds position', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const n = createNpc(sim.state, { x: 5.5, y: 4.5, z: 0 }, 'CAUTIOUS_NEUTRAL');
    give(sim, 'Bandage', 1);
    run(sim, 1, { commands: [{ type: 'RECRUIT', npcId: n.actor.id, gift: [{ itemId: 'Bandage', count: 1 }] }] });
    expect(n.companion).toBe(false);                      // 8 value: too little
    give(sim, 'CannedBeans', 3);
    run(sim, 1, { commands: [{ type: 'RECRUIT', npcId: n.actor.id, gift: [{ itemId: 'CannedBeans', count: 3 }, { itemId: 'Bandage', count: 1 }] }] });
    expect(n.companion).toBe(true);
    run(sim, 6 * 60, { moveX: 1, moveY: 1 });              // walk away diagonally
    expect(dist(n.actor.pos.x, n.actor.pos.y, sim.state.player.actor.pos.x, sim.state.player.actor.pos.y)).toBeLessThan(5);
    run(sim, 1, { commands: [{ type: 'ORDER', npcId: n.actor.id, order: 'STAY' }] });
    const held = { ...n.actor.pos };
    run(sim, 4 * 60, { moveX: -1, moveY: 0 });
    expect(dist(n.actor.pos.x, n.actor.pos.y, held.x, held.y)).toBeLessThan(2.5);
  });

  it('raider gangs share sightings', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const a = createNpc(sim.state, { x: 10.5, y: 4.5, z: 0 }, 'HOSTILE_RAIDER');
    const b = createNpc(sim.state, { x: 26.5, y: 2.5, z: 0 }, 'HOSTILE_RAIDER');
    a.groupId = b.groupId = 7;
    b.actor.facing = { x: 1, y: 0 };
    run(sim, 10);
    expect(a.brain.mode).toBe('HOSTILE');
    expect(b.alert ?? b.brain.mode === 'HOSTILE').toBeTruthy();
  });
});

describe('new buildings', () => {
  it('generates a police station, gas station (with pumps), school, church (with a bell) and a raider gang', () => {
    const m = generateNeighborhood(42);
    const kinds = m.buildings.map((b) => b.kind);
    for (const k of ['POLICE_STATION', 'GAS_STATION', 'SCHOOL', 'CHURCH']) expect(kinds).toContain(k);
    const count = (key: string): number => {
      let n = 0;
      for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) for (let z = 0; z < 2; z++) if (m.world.get('furnitureId', x, y, z) === furnitureByKey(key).id) n++;
      return n;
    };
    expect(count('PUMP')).toBeGreaterThanOrEqual(1);
    expect(count('BELL')).toBe(1);
    expect(count('GUN_LOCKER')).toBeGreaterThanOrEqual(2);
    let locked = 0;
    for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) if (m.world.has(x, y, 0, TileFlags.LOCKED_NORTH | TileFlags.LOCKED_WEST)) locked++;
    expect(locked).toBeGreaterThan(0);
    const gang = m.npcSpawns.filter((n) => n.archetype === 'HOSTILE_RAIDER');
    expect(gang.length).toBeGreaterThanOrEqual(2);
    expect(gang.every((n) => n.groupId === 1)).toBe(true);
    expect(m.zombieSpawns.filter((z) => z.type === 'RIOT').length).toBeGreaterThanOrEqual(1);
  });

  it('old (v2) saves migrate', () => {
    const s = createGameState({ seed: 3, map: 'test', hordes: 0 });
    const json = JSON.parse(serializeGameState(s));
    json.version = 2;
    delete json.noiseMakers;
    delete json.fires;
    for (const h of [json.player, ...json.npcs]) { delete h.worn; delete h.vitals.sickness; }
    for (const z of json.zombies) delete z.burnTimer;
    const back = deserializeGameState(JSON.stringify(json));
    expect(back.version).toBe(SAVE_VERSION);
    expect(back.player.worn).toEqual({});
    expect(back.fires).toEqual([]);
  });
});
