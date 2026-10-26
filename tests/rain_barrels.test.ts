import { describe, it, expect } from 'vitest';
import { createGameState } from '../src/sim/spawn';
import { addBarrel, barrelCatchesRain, barrelWater, BARREL_CAPACITY, tileKey } from '../src/sim/world/environment';
import { furnitureUse } from '../src/sim/entities/utilities';
import { furnitureByKey } from '../src/data/furniture_registry';
import { TUTORIAL_RAIN_BARREL } from '../src/sim/world/tutorial_map';

function tutorialState() {
  return createGameState({ seed: 42, map: 'tutorial', spawnZombies: false, spawnNpcs: false, hordes: 0 });
}

describe('rain barrels collect rain only where it can reach them', () => {
  it('open sky and top floors under a roof catch rain; floors under another storey do not', () => {
    const w = tutorialState().world;
    expect(barrelCatchesRain(w, 5, 5, 0)).toBe(true);                       // open yard
    const b = TUTORIAL_RAIN_BARREL;
    expect(barrelCatchesRain(w, b.x, b.y, b.z)).toBe(true);                 // shelter top floor: roof gutters
    expect(barrelCatchesRain(w, 24, 14, 0)).toBe(false);                    // shelter ground floor: storey above
  });

  it('a dry barrel keeps its water but never fills; an exposed one fills with rain up to capacity', () => {
    const s = tutorialState();
    addBarrel(s, 5, 5, 0, 0);
    addBarrel(s, 24, 14, 0, 2);
    s.env.weather.rainTotal += 10_000;
    expect(barrelWater(s.env, tileKey(5, 5, 0))).toBe(BARREL_CAPACITY);
    expect(barrelWater(s.env, tileKey(24, 14, 0))).toBe(2);
  });

  it('tells the player when no rain reaches a barrel', () => {
    const s = tutorialState();
    s.world.set('furnitureId', 24, 14, 0, furnitureByKey('RAIN_BARREL').id);
    addBarrel(s, 24, 14, 0, 0);
    expect(furnitureUse(s, s.player, 24, 14, 0)?.label).toContain('no rain reaches it');
    const b = TUTORIAL_RAIN_BARREL;
    expect(furnitureUse(s, s.player, b.x, b.y, b.z)?.label).not.toContain('no rain');
  });
});
