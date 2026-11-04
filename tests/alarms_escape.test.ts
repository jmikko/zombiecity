import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import type { Simulation } from '../src/sim/sim_loop';
import type { SoundEvent, SoundType } from '../src/sim/events';
import type { EdgeRef } from '../src/core/types';
import { smashWindow, toggleOpening } from '../src/sim/world/construction';
import { buildingHasAlarm, carHasAlarm, ENTRY_DELAY, CAR_ALARM_TIME, triggerBuildingAlarm, alarmChance } from '../src/sim/entities/alarms';
import { createVehicle, isVehicleUnlocked } from '../src/sim/entities/vehicle';
import { TIE_TIME, ROPE_DOWN_TIME, ROPE_UP_TIME, LADDER_TIME } from '../src/sim/entities/climbing';
import { SMEAR_TIME, GUTS_DURATION } from '../src/sim/entities/guts';
import { zombieCanSee, zombieSightRange } from '../src/sim/ai/perception';
import { findInteractable } from '../src/sim/entities/interactions';
import { serializeGameState, deserializeGameState, hashState } from '../src/sim/save_load';
import { countOf } from '../src/sim/entities/inventory';
import { TEST_HOUSE_ID } from '../src/sim/world/test_map';

const HOUSE_WINDOW: EdgeRef = { x: 11, y: 18, z: 0, edge: 'N' };
const UPPER_WINDOW: EdgeRef = { x: 12, y: 18, z: 1, edge: 'N' };

/** A quiet test-map sim whose house does (or does not) have a burglar alarm. */
function houseSim(alarmed: boolean): Simulation {
  const sim = quietSim();
  for (let seed = 1; seed < 2000; seed++) {
    sim.state.seed = seed;
    if (buildingHasAlarm(sim.state, TEST_HOUSE_ID) === alarmed) return sim;
  }
  throw new Error('no seed found');
}

function listen(sim: Simulation, type: SoundType): SoundEvent[] {
  const out: SoundEvent[] = [];
  sim.bus.on('SOUND_EMITTED', (s) => { if (s.sourceType === type) out.push(s); });
  return out;
}

function breakWindow(sim: Simulation, ref: EdgeRef): void {
  smashWindow(sim.state.world, ref);
  sim.bus.emit('EDGE_BROKEN', { edge: ref, kind: 'WINDOW' });
}

describe('burglar alarms', () => {
  it('shops are alarmed far more often than homes', () => {
    expect(alarmChance('GROCERY')).toBeGreaterThan(alarmChance('HOUSE'));
    expect(alarmChance('HOUSE')).toBeGreaterThan(0.09);
    expect(alarmChance('HOUSE')).toBeLessThan(0.16);
  });

  it('a broken window beeps through the entry delay, then the siren pulls the whole area — once', () => {
    const sim = houseSim(true);
    const beeps = listen(sim, 'ALARM_BEEP');
    const sirens = listen(sim, 'BURGLAR_ALARM');
    breakWindow(sim, HOUSE_WINDOW);
    expect(sim.state.escape?.alarms.length).toBe(1);
    run(sim, (ENTRY_DELAY - 1) * 60);
    expect(beeps.length).toBeGreaterThan(3);
    expect(sirens.length).toBe(0);
    run(sim, 10 * 60);
    expect(sirens.length).toBeGreaterThan(2);
    expect(sirens[0]?.radius).toBe(45);
    // The same house never rings twice.
    breakWindow(sim, { x: 16, y: 18, z: 0, edge: 'N' });
    expect(sim.state.escape?.alarms.length).toBe(1);
  });

  it('unalarmed or unpowered buildings stay silent', () => {
    expect(triggerBuildingAlarm(houseSim(false), HOUSE_WINDOW)).toBe(false);
    const sim = houseSim(true);
    sim.state.env.powerOffAt = 0; // the grid is down
    expect(triggerBuildingAlarm(sim, HOUSE_WINDOW)).toBe(false);
  });

  it('a screwdriver at the panel by the front door disarms it', () => {
    const sim = houseSim(true);
    const sirens = listen(sim, 'BURGLAR_ALARM');
    breakWindow(sim, HOUSE_WINDOW);
    const al = sim.state.escape!.alarms[0]!;
    expect([Math.floor(al.x), Math.floor(al.y), al.z]).toEqual([14, 17, 0]); // inside the front door
    placePlayer(sim, 14.5, 17.4, 0);
    expect(findInteractable(sim.state, sim.state.player)?.escape?.type).toBe('DISARM_ALARM');
    give(sim, 'Screwdriver');
    sim.state.player.skills.xp.Mechanics = 4800;
    for (let i = 0; i < 12 && sim.state.escape!.alarms.length > 0; i++) {
      run(sim, 1, { commands: [{ type: 'DISARM_ALARM' }] });
      run(sim, 3 * 60 + 2);
    }
    expect(sim.state.escape!.alarms.length).toBe(0);
    const heard = sirens.length;
    run(sim, 20 * 60);
    expect(sirens.length).toBe(heard);
  });
});

describe('car alarms', () => {
  it('smashing a parked car window opens it and sets off its alarm for a minute', () => {
    const sim = quietSim();
    let v = createVehicle(sim.state, 'SEDAN', { x: 6.5, y: 25.5, z: 0 });
    while (!carHasAlarm(sim.state, v)) v = createVehicle(sim.state, 'SEDAN', { x: 6.5, y: 25.5, z: 0 });
    sim.state.vehicles = [v];
    const alarm = listen(sim, 'CAR_ALARM');
    placePlayer(sim, 6.5, 24, 0);
    expect(isVehicleUnlocked(sim.state.player, v)).toBe(false);
    run(sim, 1, { commands: [{ type: 'SMASH_CAR_WINDOW', vehicleId: v.id }] });
    expect(v.windowSmashed).toBe(true);
    expect(isVehicleUnlocked(sim.state.player, v)).toBe(true);
    run(sim, 5 * 60);
    expect(alarm.length).toBeGreaterThan(1);
    expect(alarm[0]?.radius).toBe(35);
    run(sim, CAR_ALARM_TIME * 60);
    expect(sim.state.escape!.alarms.length).toBe(0);
  });
});

describe('sheet ropes and ladders', () => {
  const faceSouth = { aimAt: { x: 12.5, y: 20 } };

  it('a sheet rope from an upper window lets the player climb down and back up', () => {
    const sim = quietSim();
    const p = sim.state.player;
    toggleOpening(sim.state.world, UPPER_WINDOW);
    placePlayer(sim, 12.5, 17.5, 1);
    give(sim, 'RippedSheet', 3); give(sim, 'Nails', 2); give(sim, 'Hammer');
    run(sim, 1, { ...faceSouth, commands: [{ type: 'TIE_SHEET_ROPE' }] });
    run(sim, TIE_TIME * 60 + 2, faceSouth);
    const rope = sim.state.escape?.climbables[0];
    expect(rope).toMatchObject({ kind: 'ROPE', topZ: 1, bottomZ: 0, bottom: { x: 12, y: 18 } });
    expect(countOf(p.inventory.items, 'RippedSheet')).toBe(0);
    // Carrying furniture blocks climbing.
    p.carrying = { furnitureId: 4, container: null };
    run(sim, 1, { commands: [{ type: 'CLIMB' }] });
    expect(p.action).toBeNull();
    p.carrying = null;
    run(sim, 1, { commands: [{ type: 'CLIMB' }] });
    run(sim, ROPE_DOWN_TIME * 60 + 2);
    expect([Math.floor(p.actor.pos.x), Math.floor(p.actor.pos.y), p.actor.level]).toEqual([12, 18, 0]);
    expect(findInteractable(sim.state, p)?.label).toBe('Climb up the sheet rope');
    run(sim, 1, { interact: true });
    run(sim, ROPE_UP_TIME * 60 + 2);
    expect([Math.floor(p.actor.pos.x), Math.floor(p.actor.pos.y), p.actor.level]).toEqual([12, 17, 1]);
  });

  it('a ladder against an outside wall reaches an open window above, and can be taken back', () => {
    const sim = quietSim();
    const p = sim.state.player;
    give(sim, 'Ladder');
    placePlayer(sim, 12.5, 18.5, 0);
    const north = { aimAt: { x: 12.5, y: 16 } };
    run(sim, 1, { ...north, commands: [{ type: 'USE', itemId: 'Ladder' }] });
    expect(sim.state.escape?.climbables.length ?? 0).toBe(0); // window above is shut
    toggleOpening(sim.state.world, UPPER_WINDOW);
    run(sim, 1, { ...north, commands: [{ type: 'PLACE_LADDER' }] });
    expect(sim.state.escape?.climbables[0]).toMatchObject({ kind: 'LADDER', topZ: 1, bottomZ: 0 });
    run(sim, 1, { commands: [{ type: 'CLIMB' }] });
    run(sim, LADDER_TIME * 60 + 2);
    expect(p.actor.level).toBe(1);
    run(sim, 1, { commands: [{ type: 'TAKE_LADDER' }] });
    expect(countOf(p.inventory.items, 'Ladder')).toBe(1);
    expect(sim.state.escape?.climbables.length).toBe(0);
  });
});

describe('hiding', () => {
  /** Player beside the upstairs wardrobe at (17, 15, 1), sneaking into it. */
  function hide(sim: Simulation): void {
    placePlayer(sim, 16.5, 15.5, 1);
    run(sim, 1, { sneak: true, interact: true, aimAt: { x: 18, y: 15.5 } });
  }

  it('sneak + F hides in a wardrobe; unseen zombies cannot see you; moving climbs out', () => {
    const sim = quietSim();
    const p = sim.state.player;
    placePlayer(sim, 16.5, 15.5, 1);
    run(sim, 1, { sneak: true, aimAt: { x: 18, y: 15.5 } });
    expect(findInteractable(sim.state, p)?.label).toBe('Hide in the wardrobe');
    hide(sim);
    expect(p.hiding).toBeTruthy();
    const z = addZombie(sim, 16.5, 16.5, 1);
    z.ai.mode = 'WANDER';
    z.actor.facing = { x: 1, y: -1 };
    expect(zombieCanSee(sim.state, z, p)).toBe(false);
    run(sim, 1, { moveX: -1 });
    expect(p.hiding).toBeNull();
    expect(p.actor.pos.x).toBeLessThan(16.5);
  });

  it('a zombie that watched you hide smashes the wardrobe open', () => {
    const sim = quietSim();
    const p = sim.state.player;
    hide(sim);
    const z = addZombie(sim, 16.5, 16.5, 1, 'SHAMBLER', true);
    p.hiding!.seenBy.push(z.actor.id);
    z.ai.mode = 'PURSUE';
    z.ai.targetId = p.actor.id;
    run(sim, 60 * 60, { sneak: true });
    expect(p.hiding).toBeNull();
    expect(sim.state.world.get('furnitureId', 17, 15, 1)).toBe(0);
  });
});

describe('zombie guts', () => {
  it('smearing a corpse masks sight and scent until washed off', () => {
    const sim = quietSim();
    const p = sim.state.player;
    placePlayer(sim, 5.5, 5.5, 0);
    give(sim, 'KitchenKnife'); give(sim, 'WaterBottle');
    const corpse = addZombie(sim, 6.2, 5.5, 0);
    corpse.actor.dead = true;
    const watcher = addZombie(sim, 2.5, 5.5, 0);
    const before = zombieSightRange(sim.state, watcher, p);
    run(sim, 1, { sneak: true, aimAt: { x: 7, y: 5.5 } });
    expect(findInteractable(sim.state, p)?.escape?.type).toBe('SMEAR_GUTS');
    run(sim, 1, { commands: [{ type: 'SMEAR_GUTS' }] });
    run(sim, SMEAR_TIME * 60 + 2);
    expect(corpse.gutted).toBe(true);
    expect(p.gutsTimer).toBeGreaterThan(GUTS_DURATION - 400);
    expect(p.vitals.stress).toBeGreaterThan(0);
    expect(zombieSightRange(sim.state, watcher, p)).toBeLessThan(before * 0.5);
    const trail = sim.state.scentTrail.length;
    run(sim, 120, { moveX: 1, moveY: 1 });
    expect(sim.state.scentTrail.length).toBeLessThanOrEqual(trail);
    run(sim, 1, { commands: [{ type: 'WASH_GUTS' }] });
    expect(p.gutsTimer).toBe(0);
    expect(countOf(p.inventory.items, 'EmptyBottle')).toBe(1);
  });
});

describe('escape state persistence', () => {
  it('alarms, ropes, hiding and guts survive save / load exactly', () => {
    const sim = houseSim(true);
    breakWindow(sim, HOUSE_WINDOW);
    toggleOpening(sim.state.world, UPPER_WINDOW);
    placePlayer(sim, 12.5, 17.5, 1);
    give(sim, 'RippedSheet', 3); give(sim, 'Nails', 2); give(sim, 'Hammer');
    run(sim, 1, { aimAt: { x: 12.5, y: 20 }, commands: [{ type: 'TIE_SHEET_ROPE' }] });
    run(sim, TIE_TIME * 60 + 2, { aimAt: { x: 12.5, y: 20 } });
    sim.state.player.gutsTimer = 1000;
    const copy = deserializeGameState(serializeGameState(sim.state));
    expect(hashState(copy)).toBe(hashState(sim.state));
    expect(copy.escape?.climbables.length).toBe(1);
    expect(copy.escape?.alarms.length).toBe(1);
  });
});
