import { describe, it, expect } from 'vitest';
import { quietSim, give } from './helpers/sim_helpers';
import { BodyRegionId } from '../src/core/types';
import {
  freshnessInfo, conditionFraction, compareToWorn, regionCoverage, itemNotes, effectiveDefence,
} from '../src/sim/entities/item_info';
import { wearWeapon } from '../src/sim/entities/item_condition';

const H = 3600;

describe('item info for the UI', () => {
  it('counts down freshness through each spoilage stage', () => {
    const bread = { itemId: 'Bread', count: 1, bornAt: 0 };   // fresh 48 h, rots at 120 h
    expect(freshnessInfo(bread, 10 * H)).toEqual({ state: 'FRESH', hoursLeft: 38 });
    expect(freshnessInfo(bread, 60 * H)).toEqual({ state: 'STALE', hoursLeft: 60 });
    expect(freshnessInfo(bread, 130 * H)).toEqual({ state: 'ROTTEN', hoursLeft: null });
    expect(freshnessInfo({ itemId: 'Crackers', count: 1 }, 500 * H)).toBeNull();
  });

  it('reports condition for weapons and protective clothing, not bags', () => {
    expect(conditionFraction({ itemId: 'BaseballBat', count: 1, condition: 9 })).toBeCloseTo(0.2);
    expect(conditionFraction({ itemId: 'LeatherJacket', count: 1, condition: 40 })).toBeCloseTo(0.5);
    expect(conditionFraction({ itemId: 'HikingBag', count: 1 })).toBeNull();
    expect(conditionFraction({ itemId: 'Apple', count: 1 })).toBeNull();
    // Worn-down gear protects less, matching the protection roll.
    const fresh = effectiveDefence({ itemId: 'LeatherJacket', count: 1 });
    const worn = effectiveDefence({ itemId: 'LeatherJacket', count: 1, condition: 0 });
    expect(worn?.bite).toBeCloseTo((fresh?.bite ?? 0) * 0.5);
  });

  it('compares found gear with what is worn in that slot', () => {
    const p = quietSim().state.player;   // Hoodie / Jeans / Sneakers
    expect(compareToWorn(p, { itemId: 'LeatherJacket', count: 1 })).toBe('BETTER');
    expect(compareToWorn(p, { itemId: 'Hoodie', count: 1 })).toBe('SAME');
    expect(compareToWorn(p, { itemId: 'Hoodie', count: 1, condition: 5 })).toBe('WORSE');
    expect(compareToWorn(p, { itemId: 'LeatherGloves', count: 1 })).toBe('EMPTY_SLOT');
    expect(compareToWorn(p, { itemId: 'Apple', count: 1 })).toBeNull();
  });

  it('lists the worn pieces that cover a body region', () => {
    const p = quietSim().state.player;
    expect(regionCoverage(p, BodyRegionId.ArmLeft).map((c) => c.stack.itemId)).toEqual(['Hoodie']);
    expect(regionCoverage(p, BodyRegionId.HandLeft)).toEqual([]);
  });

  it('explains can openers, raw food, throwables and repairs', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.inventory.items = p.inventory.items.filter((s) => !['CanOpener', 'KitchenKnife', 'Machete', 'Screwdriver'].includes(s.itemId));
    const soup = { itemId: 'CannedSoup', count: 1 };
    expect(itemNotes(p, soup)[0]).toEqual({ text: 'needs a can opener', tone: 'bad' });
    give(sim, 'KitchenKnife');
    expect(itemNotes(p, soup)[0]?.tone).toBe('warn');
    give(sim, 'CanOpener');
    expect(itemNotes(p, soup)).toEqual([]);
    expect(itemNotes(p, { itemId: 'RawMeat', count: 1, bornAt: 0 })[0]?.text).toContain('cook');
    expect(itemNotes(p, { itemId: 'Firecrackers', count: 1 })[0]?.text).toContain('12 tiles');
    expect(itemNotes(p, { itemId: 'DuctTape', count: 1 })[0]?.text).toContain('+40%');
    expect(itemNotes(p, { itemId: 'BaseballBat', count: 1, condition: 3 }).at(-1)?.text).toBe('about to break');
  });

  it('warns once when the held weapon drops to a quarter condition', () => {
    const sim = quietSim();
    const p = sim.state.player;
    give(sim, 'BaseballBat');   // max 45 → warning when crossing 11.25
    p.equipped = 'BaseballBat';
    const bat = p.inventory.items.find((s) => s.itemId === 'BaseballBat');
    if (bat) bat.condition = 13;
    const ctx = { state: sim.state, bus: sim.bus };
    const texts: string[] = [];
    sim.bus.on('MESSAGE', (m) => texts.push(m.text));
    for (let i = 0; i < 3; i++) wearWeapon(ctx, p);
    expect(texts.filter((t) => t.includes('badly worn'))).toHaveLength(1);
  });
});
