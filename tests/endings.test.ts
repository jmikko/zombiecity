import { describe, it, expect } from 'vitest';
import { createGameState } from '../src/sim/spawn';
import { Simulation } from '../src/sim/sim_loop';
import { give } from './helpers/sim_helpers';
import {
  escapeByBoat,
  deliverCommuneSupply,
  joinCommune,
  checkHoldOutEnding,
  campaignObjective,
} from '../src/sim/campaign';
import { countOf } from '../src/sim/entities/inventory';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION } from '../src/sim/game_state';

describe('campaign endings', () => {
  function createSim(): Simulation {
    return new Simulation(createGameState({
      seed: 55,
      map: 'county',
      mode: 'CAMPAIGN',
      difficulty: 'SURVIVOR',
      spawnNpcs: false,
      hordes: 0,
    }));
  }

  it('escapes by boat when player has engine parts and 20 gasoline', () => {
    const sim = createSim();

    // Fail without items
    expect(escapeByBoat(sim)).toBe(false);
    expect(sim.state.gameOver).toBeNull();

    // Partial items
    give(sim, 'EngineParts', 1);
    give(sim, 'Gasoline', 10);
    expect(escapeByBoat(sim)).toBe(false);

    // Complete items
    give(sim, 'Gasoline', 10);
    expect(countOf(sim.state.player.inventory.items, 'Gasoline')).toBe(20);

    expect(escapeByBoat(sim)).toBe(true);
    expect(sim.state.gameOver).toBe('Escaped by Boat');
    expect(sim.state.campaign!.step).toBe('WON');
    expect(sim.state.campaign!.endingAchieved).toBe('BOAT');
    expect(countOf(sim.state.player.inventory.items, 'Gasoline')).toBe(0);
    expect(countOf(sim.state.player.inventory.items, 'EngineParts')).toBe(0);

    const obj = campaignObjective(sim.state);
    expect(obj?.title).toBe('Escaped by Boat');
  });

  it('joins the commune after delivering 3 supplies and reaching stance >= 80', () => {
    const sim = createSim();

    // Initial stance is 25
    const commune = sim.state.factions.find((f) => f.id === 'commune')!;
    expect(commune.stance).toBe(25);

    // Fail to join before requirements met
    expect(joinCommune(sim)).toBe(false);

    // Give food supplies and deliver
    give(sim, 'CannedBeans', 3);
    expect(deliverCommuneSupply(sim)).toBe(true);
    expect(sim.state.campaign!.communeSuppliesDelivered).toBe(1);
    expect(commune.stance).toBe(40);

    expect(deliverCommuneSupply(sim)).toBe(true);
    expect(sim.state.campaign!.communeSuppliesDelivered).toBe(2);
    expect(commune.stance).toBe(55);

    // Boost stance to 85 to simulate prior trading/gifting
    commune.stance = 85;

    // Deliver 3rd supply drop -> triggers joinCommune
    expect(deliverCommuneSupply(sim)).toBe(true);
    expect(sim.state.campaign!.communeSuppliesDelivered).toBe(3);
    expect(sim.state.campaign!.step).toBe('WON');
    expect(sim.state.campaign!.endingAchieved).toBe('COMMUNE');
    expect(sim.state.gameOver).toBe('Joined the Commune');

    const obj = campaignObjective(sim.state);
    expect(obj?.title).toBe('Joined the Commune');
  });

  it('triggers hold out ending on day 30', () => {
    const sim = createSim();

    // Day 10 -> not yet
    sim.state.clock.totalSeconds = 10 * 86400;
    expect(checkHoldOutEnding(sim)).toBe(false);
    expect(sim.state.gameOver).toBeNull();

    // Day 30 -> hold out achieved
    sim.state.clock.totalSeconds = 30 * 86400;
    expect(checkHoldOutEnding(sim)).toBe(true);
    expect(sim.state.campaign!.step).toBe('WON');
    expect(sim.state.campaign!.endingAchieved).toBe('HOLD_OUT');
    expect(sim.state.gameOver).toBe('Survived 30 Days');

    const obj = campaignObjective(sim.state);
    expect(obj?.title).toBe('Survived 30 Days');
  });

  it('migrates v13 saves cleanly to v14', () => {
    const sim = createSim();
    const json = serializeGameState(sim.state);
    const parsed = JSON.parse(json);
    parsed.version = 13;
    delete parsed.campaign.boatRepaired;
    delete parsed.campaign.communeSuppliesDelivered;
    delete parsed.campaign.endingAchieved;

    const loaded = deserializeGameState(JSON.stringify(parsed));
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.version).toBe(14);
    expect(loaded.campaign!.boatRepaired).toBe(false);
    expect(loaded.campaign!.communeSuppliesDelivered).toBe(0);
    expect(loaded.campaign!.endingAchieved).toBeNull();
  });
});
