import { describe, it, expect } from 'vitest';
import { quietSim } from './helpers/sim_helpers';
import { addMapNote, removeMapNote, isBuildingLooted, checkBuildingLooted } from '../src/sim/world/map_notes';
import { emitSound } from '../src/sim/context';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION } from '../src/sim/game_state';

describe('Game Feel & UX: Map Notes & Noise History', () => {
  it('adds, retrieves and removes custom map notes', () => {
    const sim = quietSim();
    const note = addMapNote(sim.state, {
      x: 14,
      y: 18,
      text: 'Safehouse Base',
      icon: 'HOUSE',
      color: '#44bb44',
    });

    expect(note.id).toBeDefined();
    expect(sim.state.mapNotes).toContainEqual(note);

    const removed = removeMapNote(sim.state, note.id);
    expect(removed).toBe(true);
    expect(sim.state.mapNotes.length).toBe(0);
  });

  it('records loud noises in noise history (radius >= 30) up to 10 records', () => {
    const sim = quietSim();

    // Quiet footstep noise (< 30) not recorded in history
    emitSound(sim, { x: 10, y: 10, z: 0 }, 'WALK_STEP', -1);
    expect(sim.state.noiseHistory.length).toBe(0);

    // Loud alarms / gunshots recorded
    emitSound(sim, { x: 10, y: 10, z: 0 }, 'GUNSHOT_9MM', -1);
    expect(sim.state.noiseHistory.length).toBe(1);
    expect(sim.state.noiseHistory[0]!.type).toBe('GUNSHOT_9MM');
    expect(sim.state.noiseHistory[0]!.radius).toBe(80);

    // Emit 15 more loud sounds
    for (let i = 0; i < 15; i++) {
      emitSound(sim, { x: i, y: i, z: 0 }, 'ALARM', -1, 40);
    }
    // Capped at 10
    expect(sim.state.noiseHistory.length).toBe(10);
  });

  it('marks buildings as looted once all internal containers are searched', () => {
    const sim = quietSim();
    const b = {
      id: 10,
      kind: 'HOUSE' as const,
      rect: { x0: 50, y0: 50, x1: 58, y1: 58 },
      floors: 1,
    };
    sim.state.buildings.push(b);

    const c1 = { id: 101, x: 52, y: 52, z: 0, name: 'Cupboard', items: [], searched: false };
    const c2 = { id: 102, x: 55, y: 55, z: 0, name: 'Fridge', items: [], searched: false };
    sim.state.containers.push(c1, c2);

    expect(isBuildingLooted(sim.state, 10)).toBe(false);

    // Search one
    c1.searched = true;
    checkBuildingLooted(sim.state, 10);
    expect(isBuildingLooted(sim.state, 10)).toBe(false);

    // Search second
    c2.searched = true;
    checkBuildingLooted(sim.state, 10);
    expect(isBuildingLooted(sim.state, 10)).toBe(true);
  });

  it('migrates v12 save to v13 with map notes and noise history initialized', () => {
    const sim = quietSim();
    const json = serializeGameState(sim.state);
    const parsed = JSON.parse(json);
    parsed.version = 12;
    delete parsed.mapNotes;
    delete parsed.noiseHistory;
    delete parsed.lootedBuildings;

    const loaded = deserializeGameState(JSON.stringify(parsed));
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.mapNotes).toEqual([]);
    expect(loaded.noiseHistory).toEqual([]);
    expect(loaded.lootedBuildings).toEqual([]);
  });
});
