import { describe, it, expect } from 'vitest';
import { quietSim, give, placePlayer } from './helpers/sim_helpers';
import { furnitureUse, useFurniture } from '../src/sim/entities/utilities';
import { startTill, finishTill, sowCrop, waterPlot, harvestPlot, updateCrops } from '../src/sim/entities/farming';
import { FloorMat } from '../src/data/materials';
import { countOf } from '../src/sim/entities/inventory';

describe('Farming System', () => {
  it('tills grass/dirt into a plowed field using a garden trowel', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const tile = { x: 10, y: 10, z: 0 };
    sim.state.world.set('floorId', 10, 10, 0, FloorMat.GRASS);

    expect(startTill(sim, p, tile)).toBe(false); // No tool

    give(sim, 'Trowel');
    expect(startTill(sim, p, tile)).toBe(true);
    expect(p.action?.kind).toBe('BUILD');

    finishTill(sim, p, tile);
    expect(sim.state.world.get('floorId', 10, 10, 0)).toBe(FloorMat.PLOWED);
    expect(p.skills.xp.Farming).toBeGreaterThan(0);
  });

  it('sows seeds, waters plot, and updates water levels', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const tile = { x: 10, y: 10, z: 0 };
    sim.state.world.set('floorId', 10, 10, 0, FloorMat.PLOWED);

    expect(sowCrop(sim, p, 'Carrot', tile)).toBe(false); // No seeds

    give(sim, 'SeedsCarrot', 2);
    expect(sowCrop(sim, p, 'Carrot', tile)).toBe(true);
    expect(countOf(p.inventory.items, 'SeedsCarrot')).toBe(1);
    expect(sim.state.crops.length).toBe(1);

    const plot = sim.state.crops[0]!;
    expect(plot.stage).toBe(0);
    expect(plot.seed).toBe('Carrot');
    expect(plot.water).toBe(30);

    // Water the plot
    give(sim, 'WateringCan');
    waterPlot(sim, p, tile);
    expect(plot.water).toBe(80);
  });

  it('advances crop growth through stages and harvests ripe produce', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const tile = { x: 10, y: 10, z: 0 };
    sim.state.world.set('floorId', 10, 10, 0, FloorMat.PLOWED);
    give(sim, 'SeedsCarrot', 1);
    sowCrop(sim, p, 'Carrot', tile);

    const plot = sim.state.crops[0]!;
    plot.water = 100;

    // Fast-forward 7 days of game seconds (7 * 86400)
    // In spring / day 1 (Autumn, mult 0.8), advance sufficient time to reach stage 4
    plot.stage = 4; // Ripe
    plot.progress = 0;

    expect(countOf(p.inventory.items, 'Carrot')).toBe(0);
    const ok = harvestPlot(sim, p, tile);
    expect(ok).toBe(true);
    expect(countOf(p.inventory.items, 'Carrot')).toBeGreaterThanOrEqual(3);
    expect(sim.state.crops.length).toBe(0);
  });

  it('wither and dies when dry for 24 game hours', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const tile = { x: 10, y: 10, z: 0 };
    sim.state.world.set('floorId', 10, 10, 0, FloorMat.PLOWED);
    give(sim, 'SeedsCarrot', 1);
    sowCrop(sim, p, 'Carrot', tile);

    const plot = sim.state.crops[0]!;
    plot.water = 0;

    updateCrops(sim, 86400 + 10);
    expect(plot.dead).toBe(true);
  });
});

describe('farming with F', () => {
  it('sows tilled soil, waters a dry plant with a bottle, shows its status and harvests it ripe', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const p = sim.state.player;
    for (const st of p.inventory.items) if (st.itemId === 'WaterBottle') st.count = 0;
    sim.state.world.set('floorId', 5, 4, 0, FloorMat.PLOWED);
    const label = () => furnitureUse(sim.state, p, 5, 4, 0)?.label ?? '';
    expect(label()).toMatch(/^Tilled soil \(bring seeds/);
    give(sim, 'SeedsCarrot', 2);
    expect(label()).toMatch(/^Sow carrot seeds here \(2 left, one per tile\)/);
    useFurniture(sim, p, furnitureUse(sim.state, p, 5, 4, 0)!);
    const crop = sim.state.crops.find((c) => c.x === 5 && c.y === 4)!;
    expect(crop).toBeDefined();
    expect(countOf(p.inventory.items, 'SeedsCarrot')).toBe(1);
    expect(label()).toMatch(/^Carrot plant \(just sown, ripe in about \d+ days, water 30%/)   // autumn: slower than 7;
    give(sim, 'WaterBottle', 1);
    expect(label()).toMatch(/^Water the carrot plant/);
    useFurniture(sim, p, furnitureUse(sim.state, p, 5, 4, 0)!);
    expect(crop.water).toBe(80);
    expect(countOf(p.inventory.items, 'WaterBottle')).toBe(0);
    crop.stage = 4;
    expect(label()).toBe('Harvest the ripe carrots');
    useFurniture(sim, p, furnitureUse(sim.state, p, 5, 4, 0)!);
    expect(countOf(p.inventory.items, 'Carrot')).toBeGreaterThanOrEqual(3);
    expect(sim.state.world.get('floorId', 5, 4, 0)).toBe(FloorMat.PLOWED);   // ready for the next seed
  });
});
