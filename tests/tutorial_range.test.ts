import { describe, it, expect } from 'vitest';
import { buildTutorialMap } from '../src/sim/world/tutorial_map';
import { createGameState } from '../src/sim/spawn';
import { applyUiCommand } from '../src/sim/entities/ui_commands';
import { EventBus } from '../src/core/event_bus';
import type { SimEvents } from '../src/sim/events';
import { FloorMat } from '../src/data/materials';
import { ITEMS } from '../src/data/items_registry';
import { isVehicleUnlocked } from '../src/sim/entities/vehicle';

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
});
