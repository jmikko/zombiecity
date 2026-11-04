import { describe, it, expect } from 'vitest';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { quietSim, run, placePlayer, give } from './helpers/sim_helpers';
import { countOf } from '../src/sim/entities/inventory';
import type { NpcState } from '../src/sim/game_state';
import { factionById, type FactionState } from '../src/sim/ai/factions';
import { inTerritory, spawnFactionMember, factionAt } from '../src/sim/ai/faction_bases';
import { canTrade, quoteTrade } from '../src/sim/ai/npc_trade';
import { restockFactionTraders, stancePriceFactor } from '../src/sim/ai/faction_trade';
import { factionJobAction, jobComplete, CLEAR_KILLS } from '../src/sim/ai/faction_jobs';
import { scoutForSiege, SIEGE_GROUP, SIEGE_DELAY } from '../src/sim/ai/raider_siege';
import { createVehicle, enterVehicle, toggleSiren } from '../src/sim/entities/vehicle';
import { headlightsActive, isSputtering } from '../src/sim/entities/vehicle_extras';
import { TOW_STRAP_LENGTH } from '../src/sim/entities/vehicle_tow';
import { VEHICLES } from '../src/data/vehicles_registry';
import { countyPlan, SECTOR_SIZE } from '../src/sim/world/county/county_plan';
import { sputterGain } from '../src/view/audio/sputter';
import { chunkKey } from '../src/sim/ai/zombie_memory';

const townSim = (seed = 42): Simulation =>
  new Simulation(createGameState({ seed, map: 'neighborhood', spawnZombies: false, hordes: 0 }));

const fac = (sim: Simulation, id: string): FactionState => factionById(sim.state, id) as FactionState;
const members = (sim: Simulation, id: string): NpcState[] => sim.state.npcs.filter((n) => n.factionId === id && !n.actor.dead);

function standBy(sim: Simulation, n: NpcState): void {
  placePlayer(sim, n.actor.pos.x + 1, n.actor.pos.y, n.actor.level);
  if (!canTrade(sim.state, n)) placePlayer(sim, n.actor.pos.x, n.actor.pos.y, n.actor.level);
}

describe('faction territories and camps', () => {
  it('plans a base per faction deterministically and staffs the camps', () => {
    const a = townSim();
    const b = townSim();
    for (const id of ['raiders', 'militia', 'commune']) {
      expect(fac(a, id).base).toBeTruthy();
      expect(fac(a, id).base).toEqual(fac(b, id).base);
    }
    run(a, 61);
    expect(members(a, 'commune').some((n) => n.archetype === 'FRIENDLY_TRADER')).toBe(true);
    expect(members(a, 'militia').length).toBeGreaterThanOrEqual(3);
    expect(members(a, 'raiders').every((n) => n.hostile)).toBe(true);
    expect(members(a, 'commune').every((n) => !n.hostile)).toBe(true);
    // Members stand inside their own territory.
    for (const n of members(a, 'militia')) expect(inTerritory(fac(a, 'militia'), n.actor.pos.x, n.actor.pos.y)).toBe(true);
  });

  it('no-NPC games never staff camps; test maps have no bases', () => {
    const s = createGameState({ seed: 42, map: 'neighborhood', spawnNpcs: false, spawnZombies: false, hordes: 0 });
    const sim = new Simulation(s);
    run(sim, 61);
    expect(sim.state.npcs.length).toBe(0);
    const q = quietSim();
    run(q, 61);
    expect(q.state.factions.every((f) => f.base === null)).toBe(true);
  });

  it('county bases sit in the trailer park, a farm and a truck stop / farm sector', () => {
    const s = createGameState({ seed: 7, map: 'county', spawnNpcs: false, spawnZombies: false, hordes: 0 });
    const plan = countyPlan(7);
    const kindAt = (f: FactionState): string => {
      const b = f.base as NonNullable<FactionState['base']>;
      return plan.sectors[Math.floor(b.x0 / SECTOR_SIZE) + Math.floor(b.y0 / SECTOR_SIZE) * plan.size]!.kind;
    };
    const f = (id: string): FactionState => s.factions.find((it) => it.id === id)!;
    expect(['TRAILER_PARK', 'INDUSTRIAL']).toContain(kindAt(f('raiders')));
    expect(['FARM', 'FIELDS']).toContain(kindAt(f('commune')));
    expect(['TRUCK_STOP', 'FARM', 'FIELDS']).toContain(kindAt(f('militia')));
  });

  it('entering a territory discovers it; attacking members costs stance and turns them', () => {
    const sim = townSim();
    run(sim, 61);
    const c = fac(sim, 'commune');
    expect(c.discovered).toBeFalsy();
    placePlayer(sim, c.base!.x, c.base!.y + 0.01);
    run(sim, 60);
    expect(c.discovered).toBe(true);
    expect(factionAt(sim.state, c.base!.x, c.base!.y)).toBe(c);
    const guard = members(sim, 'commune').find((n) => n.archetype === 'CAUTIOUS_NEUTRAL')!;
    const before = c.stance;
    sim.bus.emit('MELEE_HIT', { attackerId: sim.state.player.actor.id, targetId: guard.actor.id, weaponKind: 'BLUNT', damage: 0.1, killed: false });
    expect(c.stance).toBe(before - 30);
    expect(guard.hostile).toBe(true);
  });

  it('faction hostility follows stance', () => {
    const sim = townSim();
    run(sim, 61);
    fac(sim, 'militia').stance = -50;
    run(sim, 60);
    expect(members(sim, 'militia').every((n) => n.hostile)).toBe(true);
    fac(sim, 'militia').stance = 10;
    run(sim, 60);
    expect(members(sim, 'militia').every((n) => !n.hostile)).toBe(true);
  });
});

describe('faction traders', () => {
  it('prices react to stance and wary factions refuse to trade', () => {
    const sim = townSim();
    run(sim, 61);
    const trader = members(sim, 'commune').find((n) => n.archetype === 'FRIENDLY_TRADER')!;
    const take = [{ itemId: trader.inventory.items[0]!.itemId, count: 1 }];
    expect(quoteTrade(trader, [], take, 100).required).toBeLessThan(quoteTrade(trader, [], take, 0).required);
    expect(stancePriceFactor(-20)).toBeGreaterThan(1);
    standBy(sim, trader);
    expect(canTrade(sim.state, trader)).toBe(true);
    fac(sim, 'commune').stance = -10;
    expect(canTrade(sim.state, trader)).toBe(false);
  });

  it('restocks part of the faction supply every 2 game days', () => {
    const sim = townSim();
    run(sim, 61);
    const f = fac(sim, 'commune');
    const trader = members(sim, 'commune').find((n) => n.archetype === 'FRIENDLY_TRADER')!;
    trader.inventory.items = [];
    restockFactionTraders(sim);
    expect(trader.inventory.items.length).toBe(0);   // not due yet
    sim.state.clock.totalSeconds = f.restockAt!;
    restockFactionTraders(sim);
    expect(countOf(trader.inventory.items, 'Bread')).toBe(2);   // half of the 4-loaf target
    expect(f.restockAt).toBe(sim.state.clock.totalSeconds + 2 * 86400);
  });
});

describe('faction jobs', () => {
  it('cycles deliver → clear → find, each paying stance and items', () => {
    const sim = townSim();
    run(sim, 61);
    const f = fac(sim, 'commune');
    const trader = members(sim, 'commune').find((n) => n.archetype === 'FRIENDLY_TRADER')!;
    standBy(sim, trader);
    const id = trader.actor.id;
    // Deliver food.
    expect(factionJobAction(sim, id)).toBe(true);
    expect(f.job?.kind).toBe('DELIVER');
    const need = f.job!.count!;
    expect(factionJobAction(sim, id)).toBe(false);   // nothing to hand over yet
    sim.state.player.inventory.items = [];
    give(sim, 'CannedBeans', need);
    const stance = f.stance;
    expect(factionJobAction(sim, id)).toBe(true);
    expect(countOf(sim.state.player.inventory.items, 'CannedBeans')).toBe(0);
    expect(countOf(sim.state.player.inventory.items, 'Bread')).toBe(2);
    expect(f.stance).toBe(Math.min(100, stance + 12));
    // Clear the nest.
    factionJobAction(sim, id);
    expect(f.job?.kind).toBe('CLEAR');
    const j = f.job!;
    const nest = sim.state.zombies.filter((z) => Math.hypot(z.actor.pos.x - j.x!, z.actor.pos.y - j.y!) < 6);
    expect(nest.length).toBeGreaterThanOrEqual(CLEAR_KILLS);
    for (const z of nest.slice(0, CLEAR_KILLS)) {
      z.actor.dead = true;
      sim.bus.emit('ZOMBIE_KILLED', { zombieId: z.actor.id, killerId: sim.state.player.actor.id });
    }
    expect(jobComplete(sim.state, j)).toBe(true);
    expect(factionJobAction(sim, id)).toBe(true);
    // Find the missing member.
    factionJobAction(sim, id);
    expect(f.job?.kind).toBe('FIND');
    const missing = sim.state.npcs.find((n) => n.actor.id === f.job!.npcId)!;
    expect(missing.factionId).toBe('commune');
    placePlayer(sim, missing.actor.pos.x + 1, missing.actor.pos.y, missing.actor.level);
    run(sim, 31);
    expect(f.job?.found).toBe(true);
    standBy(sim, trader);
    expect(factionJobAction(sim, id)).toBe(true);
    expect(f.jobsDone).toBe(3);
    expect(f.job).toBeNull();
  });

  it('jobs survive a save round-trip', () => {
    const sim = townSim();
    run(sim, 61);
    const trader = members(sim, 'militia').find((n) => n.archetype === 'FRIENDLY_TRADER')!;
    standBy(sim, trader);
    factionJobAction(sim, trader.actor.id);
    const json = serializeGameState(sim.state);
    const back = deserializeGameState(json);
    expect(back.factions.find((f) => f.id === 'militia')?.job?.goods).toBe('MEDICINE');
    expect(serializeGameState(back)).toBe(json);
  });
});

describe('resting at a friendly camp', () => {
  it('lets you sleep without a bed only where you are trusted', () => {
    const sim = townSim();
    run(sim, 61);
    const p = sim.state.player;
    p.vitals.fatigue = 50;
    const m = fac(sim, 'militia');
    placePlayer(sim, m.base!.x, m.base!.y);
    run(sim, 1, { commands: [{ type: 'FACTION_REST' }] });
    expect(p.sleeping).toBe(false);   // militia: only neutral
    const c = fac(sim, 'commune');
    placePlayer(sim, c.base!.x, c.base!.y);
    run(sim, 1, { commands: [{ type: 'FACTION_REST' }] });
    expect(p.sleeping).toBe(true);
  });
});

describe('raider sieges', () => {
  function siegeSim(): { sim: Simulation; f: FactionState } {
    const sim = townSim();
    run(sim, 61);
    const p = sim.state.player.actor;
    sim.state.chunkHeat = { [chunkKey(p.pos.x, p.pos.y, 0)]: 6 };
    const f = fac(sim, 'raiders');
    expect(scoutForSiege(sim, f)).toBe(true);
    expect(f.siege?.phase).toBe('INCOMING');
    return { sim, f };
  }

  it('a war party arrives, marches on the base and falls back when half are down', () => {
    const { sim, f } = siegeSim();
    sim.state.clock.totalSeconds += SIEGE_DELAY;
    run(sim, 30);
    const sg = f.siege!;
    expect(sg.phase).toBe('ATTACK');
    const party = sim.state.npcs.filter((n) => sg.memberIds.includes(n.actor.id));
    expect(party.length).toBeGreaterThanOrEqual(3);
    expect(party.every((n) => n.groupId === SIEGE_GROUP && n.hostile)).toBe(true);
    // Keep the player out of sight so they march instead of hunting.
    sim.state.player.actor.pos.z = 0;
    const d0 = Math.min(...party.map((n) => Math.hypot(n.actor.pos.x - sg.x, n.actor.pos.y - sg.y)));
    run(sim, 300, { });
    const d1 = Math.min(...party.filter((n) => !n.actor.dead).map((n) => Math.hypot(n.actor.pos.x - sg.x, n.actor.pos.y - sg.y)));
    expect(d1).toBeLessThan(d0);
    for (const n of party.slice(0, Math.ceil(party.length / 2))) { n.actor.dead = true; n.body.health = 0; }
    run(sim, 30);
    expect(f.siege?.phase ?? 'RETREAT').toBe('RETREAT');
  });

  it('with the player away the raid ransacks the stash instead', () => {
    const { sim, f } = siegeSim();
    const sg = f.siege!;
    sim.state.containers.push({ id: 9999, x: Math.floor(sg.x), y: Math.floor(sg.y), z: sg.z, name: 'Crate', items: [{ itemId: 'CannedBeans', count: 6 }], searched: true });
    placePlayer(sim, sg.x > 48 ? 2 : 94, sg.y > 48 ? 2 : 94);
    sim.state.clock.totalSeconds += SIEGE_DELAY;
    run(sim, 30);
    expect(f.siege).toBeNull();
    expect(countOf(sim.state.containers.find((c) => c.id === 9999)!.items, 'CannedBeans')).toBe(3);
  });

  it('war-party members smash their way into a boarded-up house', () => {
    const sim = quietSim();
    placePlayer(sim, 12, 12, 1);   // upstairs, out of the raiders' sight
    const f = fac(sim, 'raiders');
    const n = spawnFactionMember(sim.state, f, 'HOSTILE_RAIDER', 'Black Skull Raider', [14, 19, 0]);
    n.groupId = SIEGE_GROUP;
    f.siege = { phase: 'ATTACK', x: 14.5, y: 15.5, z: 0, eta: 0, fromX: 14.5, fromY: 24.5, memberIds: [n.actor.id], initial: 1, looted: 0 };
    const w = sim.state.world;
    w.set('barricadeN', 14, 18, 0, 50);
    const broken: string[] = [];
    sim.bus.on('EDGE_BROKEN', (e) => broken.push(e.kind));
    run(sim, 600);
    expect(broken.length).toBeGreaterThan(0);          // smashed its way in (window or boards)
    expect(n.actor.pos.y).toBeLessThan(18);             // inside the house
    expect(Math.hypot(n.actor.pos.x - 14.5, n.actor.pos.y - 15.5)).toBeLessThan(4.5);
  });
});

describe('vehicle horn, headlights, fuel feedback', () => {
  function drive(): { sim: Simulation; v: ReturnType<typeof createVehicle> } {
    const sim = quietSim();
    const v = createVehicle(sim.state, 'SEDAN', { x: 8, y: 25, z: 0 }, true, 1.0);
    placePlayer(sim, 8, 24);
    enterVehicle(sim, sim.state.player, v);
    return { sim, v };
  }

  it('the horn of a civilian car is a 40-tile lure', () => {
    const { sim, v } = drive();
    const heard: number[] = [];
    sim.bus.on('SOUND_EMITTED', (s) => { if (s.sourceType === 'ALARM') heard.push(s.radius); });
    toggleSiren(sim, v);
    expect(heard).toContain(40);
    expect(v.sirenOn).toBe(false);
  });

  it('V toggles headlights, R the engine; lights drain a parked battery', () => {
    const { sim, v } = drive();
    expect(v.engineOn).toBe(true);
    expect(headlightsActive(v)).toBe(true);   // follow the engine by default
    run(sim, 1, { toggleLight: true });
    expect(headlightsActive(v)).toBe(false);
    run(sim, 1, { toggleLight: true });
    expect(v.headlightsOn).toBe(true);
    run(sim, 1, { reload: true });
    expect(v.engineOn).toBe(false);
    expect(headlightsActive(v)).toBe(true);
    const bat = v.parts.battery.condition;
    run(sim, 3600);
    expect(v.parts.battery.condition).toBeLessThan(bat - 10);
    v.parts.battery.condition = 6;
    run(sim, 600);
    expect(headlightsActive(v)).toBe(false);
  });

  it('headlights widen the night-time view', () => {
    const { sim, v } = drive();
    sim.state.clock.totalSeconds = 86400 + 1 * 3600;   // 01:00
    v.headlightsOn = false;
    sim.refreshFov();
    const dark = sim.visible.size;
    v.headlightsOn = true;
    sim.refreshFov();
    expect(sim.visible.size).toBeGreaterThan(dark);
  });

  it('warns about low and empty fuel; sputters on the last litres', () => {
    const { sim, v } = drive();
    const cap = VEHICLES[v.type].fuelCapacity;
    v.fuel = cap * 0.04;
    run(sim, 1);
    expect(sim.messages.some((m) => m.text.startsWith('Fuel low'))).toBe(true);
    expect(isSputtering(v)).toBe(true);
    v.fuel = 0;
    run(sim, 2);
    expect(sim.messages.some((m) => m.text.includes('tank is empty'))).toBe(true);
    expect(sputterGain(0.5, 0.1)).toBe(1);
    expect(sputterGain(0.01, 0.05)).toBeLessThan(1);
    expect(sputterGain(0.01, 0.6)).toBe(1);
  });
});

describe('towing', () => {
  it('a tow strap drags a second car behind the one you drive; Z detaches it', () => {
    const sim = quietSim();
    const tower = createVehicle(sim.state, 'SEDAN', { x: 12, y: 25, z: 0 }, true, 1.0);
    const towed = createVehicle(sim.state, 'PICKUP', { x: 8, y: 25, z: 0 }, true, 0);
    towed.parts.engine.condition = 0;   // a wreck worth hauling home
    placePlayer(sim, 8, 24);
    run(sim, 1, { commands: [{ type: 'HITCH_TOW', vehicleId: towed.id }] });
    expect(sim.state.player.inventory.items.some((s) => s.itemId === 'TowStrap')).toBe(false);   // none yet
    expect(tower.towId).toBeUndefined();
    give(sim, 'TowStrap');
    run(sim, 1, { commands: [{ type: 'HITCH_TOW', vehicleId: towed.id }] });
    expect(tower.towId).toBe(towed.id);
    expect(towed.towedBy).toBe(tower.id);
    expect(countOf(sim.state.player.inventory.items, 'TowStrap')).toBe(0);
    placePlayer(sim, 12, 24);
    enterVehicle(sim, sim.state.player, tower);
    const x0 = towed.x;
    run(sim, 90, { driveThrottle: 1 });
    expect(tower.x).toBeGreaterThan(14);
    expect(towed.x).toBeGreaterThan(x0 + 1);
    const rear = tower.x - Math.cos(tower.angle) * VEHICLES[tower.type].length / 2;
    expect(Math.hypot(towed.x - rear, towed.y - tower.y)).toBeCloseTo(TOW_STRAP_LENGTH + VEHICLES[towed.type].length / 2, 0);
    run(sim, 120, { driveThrottle: -0.0 });   // coast to a stop
    run(sim, 1, { vehicle: true });
    expect(tower.towId).toBeUndefined();
    expect(sim.state.player.inVehicleId).toBe(tower.id);   // first Z only drops the tow
    expect(countOf(sim.state.player.inventory.items, 'TowStrap')).toBe(1);
  });
});
