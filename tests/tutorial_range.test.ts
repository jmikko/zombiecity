import { describe, it, expect } from 'vitest';
import { buildTutorialMap, TUTORIAL_SHELTER } from '../src/sim/world/tutorial_map';
import { createGameState } from '../src/sim/spawn';
import { applyUiCommand } from '../src/sim/entities/ui_commands';
import { EventBus } from '../src/core/event_bus';
import type { SimEvents } from '../src/sim/events';
import { FloorMat } from '../src/data/materials';
import { ITEMS } from '../src/data/items_registry';
import { isVehicleUnlocked } from '../src/sim/entities/vehicle';
import { runEntry, runLanding } from '../src/sim/world/stairs';
import { inRect } from '../src/sim/world/world_builder';
import { TileFlags } from '../src/core/types';
import { quietSim, placePlayer, run as runSim } from './helpers/sim_helpers';
import { emptyIntent } from '../src/sim/intent';

describe('Tutorial & Audio Training Range', () => {
  it('builds flat grass training ground with shelter and supplies', () => {
    const res = buildTutorialMap();
    expect(res.playerSpawn).toEqual({ x: 16, y: 16, z: 0 });
    // Check ground is grass
    expect(res.world.get('floorId', 5, 5, 0)).toBe(FloorMat.GRASS);
    // Dais at center
    expect(res.world.get('floorId', 16, 16, 0)).toBe(FloorMat.SIDEWALK);
    // Has shelter building and supply crate
    expect(res.buildings.length).toBe(1);
    expect(res.buildings[0]!.kind).toBe('RESIDENTIAL_SMALL');
    expect(res.containers.length).toBe(1);
    expect(res.containers[0]!.loot.some((item) => item.itemId === 'Pistol9mm')).toBe(true);
  });

  it('contains all weapons and plenty of ammo in the tutorial supply chest', () => {
    const res = buildTutorialMap();
    expect(res.containers.length).toBe(1);
    const chest = res.containers[0]!;
    expect(chest.name).toBe('Supply Chest');

    const lootItemIds = new Set(chest.loot.map((i) => i.itemId));
    const lootMap = new Map(chest.loot.map((i) => [i.itemId, i.count]));

    for (const [id, def] of ITEMS) {
      if (def.category === 'FIREARM' || def.category === 'WEAPON') {
        expect(lootItemIds.has(id)).toBe(true);
      }
      if (def.category === 'FIREARM' && def.weapon?.ammoItem) {
        expect(lootItemIds.has(def.weapon.ammoItem)).toBe(true);
        expect(lootMap.get(def.weapon.ammoItem)!).toBeGreaterThanOrEqual(100);
      }
    }
    // Carpentry supplies are prioritized right at the top
    expect(chest.loot[0]!.itemId).toBe('Hammer');
    expect(chest.loot[1]!.itemId).toBe('Nails');
    expect(chest.loot[2]!.itemId).toBe('WoodenPlank');
  });

  it('supplies carpentry kit via GRAB_CARPENTRY_KIT command', () => {
    const sim = quietSim();
    placePlayer(sim, 16, 16);
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'Hammer')).toBe(false);

    sim.step({ ...emptyIntent(), commands: [{ type: 'GRAB_CARPENTRY_KIT' }] });
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'Hammer')).toBe(true);
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'Nails')).toBe(true);
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'WoodenPlank')).toBe(true);
  });

  it('supplies category supplies via TAKE_TUTORIAL_SUPPLIES command', () => {
    const sim = quietSim();
    placePlayer(sim, 16, 16);

    // Plumbing supplies
    sim.step({ ...emptyIntent(), commands: [{ type: 'TAKE_TUTORIAL_SUPPLIES', category: 'PLUMBING' }] });
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'PipeWrench')).toBe(true);
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'CopperWire')).toBe(true);
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'SolarPanel')).toBe(true);

    // Wilderness supplies
    sim.step({ ...emptyIntent(), commands: [{ type: 'TAKE_TUTORIAL_SUPPLIES', category: 'WILDERNESS' }] });
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'Trowel')).toBe(true);
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'SeedsPotato')).toBe(true);
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'TrapBear')).toBe(true);

    // Sanitation supplies
    sim.step({ ...emptyIntent(), commands: [{ type: 'TAKE_TUTORIAL_SUPPLIES', category: 'SANITATION' }] });
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'Shovel')).toBe(true);
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'Lighter')).toBe(true);

    // Radio supplies
    sim.step({ ...emptyIntent(), commands: [{ type: 'TAKE_TUTORIAL_SUPPLIES', category: 'RADIO' }] });
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'EmergencyRadio')).toBe(true);
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'Battery')).toBe(true);

    // Throwables supplies
    sim.step({ ...emptyIntent(), commands: [{ type: 'TAKE_TUTORIAL_SUPPLIES', category: 'THROWABLES' }] });
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'AlarmClock')).toBe(true);
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'Firecrackers')).toBe(true);
    expect(sim.state.player.inventory.items.some((i) => i.itemId === 'Molotov')).toBe(true);
    expect(sim.state.player.equipped).toBe('Molotov');
  });

  it('creates clean game state with 0 default zombies or hordes', () => {
    const state = createGameState({
      seed: 42,
      map: 'tutorial',
      mode: 'SANDBOX',
    });
    expect(state.mapKind).toBe('tutorial');
    expect(state.zombies.length).toBe(0);
    expect(state.director.hordes.length).toBe(0);
    expect(state.player.actor.pos).toEqual({ x: 16, y: 16, z: 0 });
  });

  it('parks all 5 vehicle types with full fuel and grants player all keys in tutorial', () => {
    const res = buildTutorialMap();
    expect(res.vehicleSpawns).toBeDefined();
    expect(res.vehicleSpawns!.length).toBe(5);
    const types = res.vehicleSpawns!.map((v) => v.type);
    expect(types).toContain('SEDAN');
    expect(types).toContain('POLICE_CRUISER');
    expect(types).toContain('PICKUP');
    expect(types).toContain('VAN');
    expect(types).toContain('ARMY_TRUCK');

    const state = createGameState({
      seed: 42,
      map: 'tutorial',
      mode: 'SANDBOX',
    });

    expect(state.vehicles.length).toBe(5);
    const keyCount = state.player.inventory.items.filter((i) => i.itemId === 'CarKey').length;
    expect(keyCount).toBeGreaterThanOrEqual(5);

    for (const v of state.vehicles) {
      expect(v.fuel).toBeGreaterThan(0);
      expect(isVehicleUnlocked(state.player, v)).toBe(true);
    }
  });

  it('spawns training zombies on demand and clears them via UI commands', () => {
    const state = createGameState({
      seed: 42,
      map: 'tutorial',
      mode: 'SANDBOX',
    });
    const ctx = { state, bus: new EventBus<SimEvents>() };

    // Spawn Sprinter 8 tiles north
    applyUiCommand(ctx, {
      type: 'SPAWN_TUTORIAL_ZOMBIE',
      zombieType: 'SPRINTER',
      offset: { x: -8, y: -8 },
      mode: 'DORMANT',
    });

    expect(state.zombies.length).toBe(1);
    const z1 = state.zombies[0]!;
    expect(z1.type).toBe('SPRINTER');
    expect(z1.actor.pos.x).toBe(8);
    expect(z1.actor.pos.y).toBe(8);
    expect(z1.ai.mode).toBe('DORMANT');

    // Spawn pursuing Brute 8 tiles east
    applyUiCommand(ctx, {
      type: 'SPAWN_TUTORIAL_ZOMBIE',
      zombieType: 'BRUTE',
      offset: { x: 8, y: -8 },
      mode: 'PURSUE',
    });

    expect(state.zombies.length).toBe(2);
    const z2 = state.zombies[1]!;
    expect(z2.type).toBe('BRUTE');
    expect(z2.ai.mode).toBe('PURSUE');

    // Clear all training zombies
    applyUiCommand(ctx, { type: 'CLEAR_TUTORIAL_ZOMBIES' });
    expect(state.zombies.length).toBe(0);
  });

  it('stocks the supply chest only with registered items, so taking every stack works', () => {
    const state = createGameState({ seed: 42, map: 'tutorial', mode: 'SANDBOX' });
    const ctx = { state, bus: new EventBus<SimEvents>() };
    const chest = state.containers.find((c) => c.name === 'Supply Chest')!;
    expect(chest.items.filter((s) => !ITEMS.has(s.itemId)).map((s) => s.itemId)).toEqual([]);
    chest.searched = true;
    state.player.actor.pos = { x: chest.x + 0.5, y: chest.y + 1.5, z: chest.z };
    for (const s of [...chest.items]) {
      expect(() => applyUiCommand(ctx, { type: 'TAKE', containerId: chest.id, itemId: s.itemId, count: s.count })).not.toThrow();
    }
    expect(chest.items.length).toBe(0);
  });

  it('spawns a recruitable friendly survivor near the player on demand', () => {
    const state = createGameState({ seed: 42, map: 'tutorial', mode: 'SANDBOX' });
    const ctx = { state, bus: new EventBus<SimEvents>() };
    const before = state.npcs.length;
    applyUiCommand(ctx, { type: 'SPAWN_TUTORIAL_SURVIVOR' });
    expect(state.npcs.length).toBe(before + 1);
    const npc = state.npcs[state.npcs.length - 1]!;
    expect(npc.archetype).toBe('CAUTIOUS_NEUTRAL');
    expect(npc.hostile).toBe(false);
    const p = state.player.actor.pos;
    expect(Math.hypot(npc.actor.pos.x - p.x, npc.actor.pos.y - p.y)).toBeLessThan(5);
  });

  it('provides accessible stairs in the shelter that climb to z = 1 and descend back down', () => {
    const res = buildTutorialMap();
    const world = res.world;
    const shelter = res.buildings[0]!;
    expect(shelter.floors).toBe(2);

    // Verify shelter front door faces the path from the central dais
    expect(world.has(22, 15, 0, TileFlags.DOOR_WEST)).toBe(true);

    // Verify stairs index exists in shelter
    expect(world.stairs.length).toBeGreaterThan(0);
    const run = world.stairs[0]!;
    expect(run.dir).toBe('S');
    expect(run.length).toBe(3);

    // Entry tile at z=0 is inside the shelter and passable
    const entry = runEntry(run);
    expect(inRect(TUTORIAL_SHELTER, entry.x, entry.y)).toBe(true);
    expect(world.has(entry.x, entry.y, 0, TileFlags.INTERIOR_TILE)).toBe(true);
    expect(world.has(entry.x, entry.y, 0, TileFlags.BLOCKS_MOVEMENT)).toBe(false);

    // Landing tile at z=1 is inside the shelter and passable with room to walk
    const landing = runLanding(run);
    expect(inRect(TUTORIAL_SHELTER, landing.x, landing.y)).toBe(true);
    expect(world.has(landing.x, landing.y, 1, TileFlags.INTERIOR_TILE)).toBe(true);
    expect(world.has(landing.x, landing.y, 1, TileFlags.BLOCKS_MOVEMENT)).toBe(false);

    // Test player walking up and down stairs in tutorial map
    const sim = quietSim({ map: 'tutorial' });
    placePlayer(sim, entry.x + 0.5, entry.y + 0.5, 0);
    expect(sim.state.player.actor.level).toBe(0);

    // Walk South into the stairs
    runSim(sim, 120, { moveX: 0, moveY: 1 });
    expect(sim.state.player.actor.level).toBe(1);
    expect(sim.state.player.actor.pos.z).toBe(1);
    expect(sim.state.player.actor.stairRun).toBe(-1);
    expect(sim.state.player.actor.pos.y).toBeGreaterThan(landing.y);

    // Walk North back down the stairs
    runSim(sim, 120, { moveX: 0, moveY: -1 });
    expect(sim.state.player.actor.level).toBe(0);
    expect(sim.state.player.actor.pos.z).toBe(0);
    expect(sim.state.player.actor.stairRun).toBe(-1);
    expect(sim.state.player.actor.pos.y).toBeLessThanOrEqual(entry.y + 0.5);
  });

  it('adds and removes map notes via UI commands and advances MAP_RADIO step', () => {
    const sim = quietSim({ map: 'tutorial' });
    sim.state.tutorial!.step = 'MAP_RADIO';
    expect(sim.state.mapNotes.length).toBe(0);

    // Add note via command
    sim.step({ ...emptyIntent(), commands: [{ type: 'ADD_MAP_NOTE', note: { x: 16, y: 16, text: 'Base Dais' } }] });
    expect(sim.state.mapNotes.length).toBe(1);
    expect(sim.state.mapNotes[0]!.text).toBe('Base Dais');
    expect(sim.state.mapNotes[0]!.x).toBe(16);
    expect(sim.state.tutorial!.step).toBe('SURVIVE');

    // Remove note via command
    const noteId = sim.state.mapNotes[0]!.id;
    sim.step({ ...emptyIntent(), commands: [{ type: 'REMOVE_MAP_NOTE', noteId }] });
    expect(sim.state.mapNotes.length).toBe(0);
  });
});
