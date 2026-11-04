import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer, give } from './helpers/sim_helpers';
import { SAVE_VERSION } from '../src/sim/game_state';
import { countOf } from '../src/sim/entities/inventory';
import { triggerAirDrop } from '../src/sim/world/air_drop';
import { interceptSosBroadcast, checkSosResolution } from '../src/sim/world/radio_sos';
import { carveBunker, isUnderground } from '../src/sim/world/basement';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';

describe('Phase 25: Dynamic Meta-Events, Radio SOS Missions & Underground Bunkers', () => {
  it('triggers a military supply air-drop with loud transport noise, crate loot, and smoke map note', () => {
    const sim = quietSim();
    placePlayer(sim, 15, 15, 0);

    const result = triggerAirDrop(sim, { x: 20, y: 20 });
    expect(result.target).toEqual({ x: 20, y: 20 });

    // Crate container exists and has military tier loot
    const crate = sim.state.containers.find((c) => c.id === result.containerId);
    expect(crate).toBeDefined();
    expect(crate!.items.some((i) => i.itemId === 'SuppressedPistol')).toBe(true);
    expect(crate!.items.some((i) => i.itemId === 'Disinfectant')).toBe(true);
    expect(crate!.items.some((i) => i.itemId === 'HeartyStew')).toBe(true);

    // Map note added with orange smoke flare
    const note = sim.state.mapNotes.find((n) => n.text.includes('Air Drop'));
    expect(note).toBeDefined();
    expect(note!.icon).toBe('LOOT');

    // Nearby zombies attracted to the drop
    expect(sim.state.zombies.length).toBeGreaterThanOrEqual(4);
    for (const z of sim.state.zombies) {
      expect(z.ai.mode).toBe('INVESTIGATE_SOUND');
      expect(z.ai.target).toEqual({ x: 20, y: 20, z: 0 });
    }
  });

  it('intercepts radio SOS distress calls, spawns survivor and threats, and resolves when secured', () => {
    const sim = quietSim();
    placePlayer(sim, 10, 10, 0);

    const mission = interceptSosBroadcast(sim, { x: 12, y: 12 });
    expect(mission).toBeDefined();
    expect(sim.state.activeSos).toBe(mission);

    // Survivor spawned
    const survivor = sim.state.npcs.find((n) => n.actor.id === mission!.survivorId);
    expect(survivor).toBeDefined();

    // Map note created
    const note = sim.state.mapNotes.find((n) => n.text.includes('SOS'));
    expect(note).toBeDefined();

    // Zombies pounding outside
    expect(sim.state.zombies.length).toBeGreaterThanOrEqual(4);

    // Resolution fails while player is far or threats exist
    expect(checkSosResolution(sim)).toBe(false);

    // Walk up to survivor
    placePlayer(sim, 12, 12, 0);
    // Still fails because hostile zombies are within 6 tiles
    expect(checkSosResolution(sim)).toBe(false);

    // Eliminate the zombies
    sim.state.zombies = [];
    expect(checkSosResolution(sim)).toBe(true);
    expect(mission!.resolved).toBe(true);

    // Player receives medical reward
    expect(countOf(sim.state.player.inventory.items, 'Disinfectant')).toBeGreaterThanOrEqual(1);
    expect(countOf(sim.state.player.inventory.items, 'Ammo9mm')).toBeGreaterThanOrEqual(20);
  });

  it('carves an underground storm shelter / bunker with pitch-black darkness when unpowered', () => {
    const sim = quietSim();
    // Grid power is cut
    sim.state.env.powerOffAt = 0;

    const bunker = carveBunker(sim.state, { x: 4, y: 4 }, 24, 24, { doorAt: { x: 12, y: 4 } });
    expect(bunker).toBeDefined();
    placePlayer(sim, 16, 16, 0);

    expect(isUnderground(sim.state, 16, 16, 0)).toBe(true);
    expect(isUnderground(sim.state, 2, 2, 0)).toBe(false);

    // FOV calculation underground: ambient light is 0.0
    sim.refreshFov();
    // At pitch darkness with flashlight off, sight is minimal awareness
    const visionUnpowered = sim.visible.size;

    // Turn on flashlight
    give(sim, 'Flashlight', 1);
    sim.state.player.flashlightOn = true;
    sim.state.player.flashlightCharge = 1.0;
    sim.refreshFov();
    const visionWithLight = sim.visible.size;

    expect(visionWithLight).toBeGreaterThan(visionUnpowered);
  });

  it('serializes underground and SOS state, and migrates v18 saves to v19', () => {
    const sim = quietSim();
    carveBunker(sim.state, { x: 10, y: 10 }, 5, 5);
    interceptSosBroadcast(sim, { x: 12, y: 12 });

    const json = serializeGameState(sim.state);
    const loaded = deserializeGameState(json);
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.undergroundRegions.length).toBe(1);
    expect(loaded.activeSos).toBeDefined();

    // Test v18 migration
    const parsed = JSON.parse(json);
    parsed.version = 18;
    delete parsed.undergroundRegions;
    delete parsed.activeSos;

    const migrated = deserializeGameState(JSON.stringify(parsed));
    expect(migrated.version).toBe(SAVE_VERSION);
    expect(migrated.undergroundRegions).toEqual([]);
    expect(migrated.activeSos).toBeNull();
  });
});
