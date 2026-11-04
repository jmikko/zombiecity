import { describe, it, expect, beforeEach } from 'vitest';
import { quietSim, run } from './helpers/sim_helpers';
import type { Simulation } from '../src/sim/sim_loop';
import type { Container } from '../src/sim/entities/inventory';
import { countOf } from '../src/sim/entities/inventory';
import { allocId } from '../src/sim/game_state';
import { ITEMS } from '../src/data/items_registry';
import { carriedWeight, carryCapacity } from '../src/sim/entities/wearables';
import { skillLevel } from '../src/sim/entities/skills_tracker';
import { itemGroup, HOTBAR_SLOTS } from '../src/sim/entities/inventory_commands';
import { sortStacks, filterStacks, primaryAction, planDrop, hotbarSlotForKey } from '../src/view/ui/inv_sort';
import { loadPrefs, savePrefs, defaultPrefs } from '../src/view/prefs';
import type { UiCommand } from '../src/sim/intent';

function crateAtPlayer(sim: Simulation, items: Container['items']): Container {
  const a = sim.state.player.actor;
  const c: Container = { id: allocId(sim.state), x: Math.floor(a.pos.x), y: Math.floor(a.pos.y), z: a.level, name: 'Crate', items, searched: true };
  sim.state.containers.push(c);
  return c;
}

const cmd = (sim: Simulation, ...commands: UiCommand[]): void => run(sim, 1, { commands });
const cap = (sim: Simulation): number => carryCapacity(sim.state.player, skillLevel(sim.state.player.skills, 'Strength'));

describe('Take all / Put all', () => {
  it('takes everything that fits under carry capacity and leaves the rest', () => {
    const sim = quietSim();
    const c = crateAtPlayer(sim, [{ itemId: 'Bandage', count: 2 }, { itemId: 'WoodenPlank', count: 200 }]);
    const plank = ITEMS.get('WoodenPlank')!.weight;
    cmd(sim, { type: 'TAKE_ALL', containerId: c.id });
    const p = sim.state.player;
    expect(countOf(p.inventory.items, 'Bandage')).toBeGreaterThanOrEqual(2);
    expect(countOf(c.items, 'Bandage')).toBe(0);
    expect(carriedWeight(p)).toBeLessThanOrEqual(cap(sim) + 1e-6);
    expect(carriedWeight(p) + plank).toBeGreaterThan(cap(sim));
    expect(countOf(c.items, 'WoodenPlank')).toBeGreaterThan(0);
    expect(countOf(c.items, 'WoodenPlank') + countOf(p.inventory.items, 'WoodenPlank')).toBe(200);
  });

  it('take all of one group only moves that group', () => {
    const sim = quietSim();
    const c = crateAtPlayer(sim, [{ itemId: 'Bandage', count: 1 }, { itemId: 'Nails', count: 3 }]);
    expect(itemGroup('Bandage')).toBe('MEDICAL');
    cmd(sim, { type: 'TAKE_ALL', containerId: c.id, group: 'MEDICAL' });
    expect(countOf(c.items, 'Bandage')).toBe(0);
    expect(countOf(c.items, 'Nails')).toBe(3);
  });

  it('put all keeps the held item and hotbar items; worn gear never moves', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.inventory.items.push({ itemId: 'BaseballBat', count: 1 }, { itemId: 'Bandage', count: 2 }, { itemId: 'Nails', count: 5 });
    p.equipped = 'BaseballBat';
    const c = crateAtPlayer(sim, []);
    cmd(sim, { type: 'SET_HOTBAR', slot: 0, itemId: 'Bandage' }, { type: 'PUT_ALL', containerId: c.id });
    expect(p.equipped).toBe('BaseballBat');
    expect(countOf(p.inventory.items, 'BaseballBat')).toBe(1);
    expect(countOf(p.inventory.items, 'Bandage')).toBe(2);
    expect(countOf(c.items, 'Nails')).toBeGreaterThanOrEqual(5);
    expect(p.inventory.items.every((s) => s.itemId === 'BaseballBat' || s.itemId === 'Bandage')).toBe(true);
    expect(Object.keys(p.worn).length).toBeGreaterThan(0);
  });

  it('put all of a group and refuses containers out of reach', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.inventory.items.push({ itemId: 'Bandage', count: 2 }, { itemId: 'Nails', count: 5 });
    const far: Container = { id: allocId(sim.state), x: 0, y: 0, z: 0, name: 'Far', items: [], searched: true };
    sim.state.containers.push(far);
    cmd(sim, { type: 'PUT_ALL', containerId: far.id });
    expect(far.items.length).toBe(0);
    const c = crateAtPlayer(sim, []);
    cmd(sim, { type: 'PUT_ALL', containerId: c.id, group: 'MEDICAL' });
    expect(countOf(c.items, 'Bandage')).toBe(2);
    expect(countOf(c.items, 'Nails')).toBe(0);
  });
});

describe('Hotbar', () => {
  it('stores an item in one slot only, clears and ignores bad slots', () => {
    const sim = quietSim();
    const p = sim.state.player;
    cmd(sim, { type: 'SET_HOTBAR', slot: 2, itemId: 'Bandage' }, { type: 'SET_HOTBAR', slot: 5, itemId: 'Bandage' });
    expect(p.hotbar?.length).toBe(HOTBAR_SLOTS);
    expect(p.hotbar?.[2]).toBeNull();
    expect(p.hotbar?.[5]).toBe('Bandage');
    cmd(sim, { type: 'SET_HOTBAR', slot: 9, itemId: 'Nails' }, { type: 'SET_HOTBAR', slot: 1, itemId: 'NoSuchItem' });
    expect(p.hotbar?.includes('Nails')).toBe(false);
    cmd(sim, { type: 'SET_HOTBAR', slot: 5, itemId: null });
    expect(p.hotbar?.[5]).toBeNull();
  });

  it('maps number keys to slots', () => {
    expect(hotbarSlotForKey('Digit1')).toBe(0);
    expect(hotbarSlotForKey('Numpad9')).toBe(8);
    expect(hotbarSlotForKey('Digit0')).toBe(-1);
    expect(hotbarSlotForKey('KeyA')).toBe(-1);
  });
});

describe('Sorting, filtering and primary actions', () => {
  const items = [{ itemId: 'WoodenPlank', count: 3 }, { itemId: 'Bandage', count: 1 }, { itemId: 'Nails', count: 10 }];

  it('sorts by name, weight and value, and keeps original order for none', () => {
    const names = sortStacks(items, 'name', 0).map((s) => ITEMS.get(s.itemId)!.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const w = sortStacks(items, 'weight', 0).map((s) => ITEMS.get(s.itemId)!.weight * s.count);
    expect(w).toEqual([...w].sort((a, b) => b - a));
    const v = sortStacks(items, 'value', 0).map((s) => ITEMS.get(s.itemId)!.value * s.count);
    expect(v).toEqual([...v].sort((a, b) => b - a));
    expect(sortStacks(items, 'none', 0)).toEqual(items);
  });

  it('freshness puts the soonest-to-rot food first and non-perishables last', () => {
    const perishable = [...ITEMS.values()].filter((d) => d.perishable).slice(0, 1)[0]!;
    const list = [{ itemId: 'Nails', count: 1 }, { itemId: perishable.id, count: 1, bornAt: 0 }, { itemId: perishable.id, count: 1, bornAt: 3600 }];
    const sorted = sortStacks(list, 'freshness', 7200);
    expect(sorted[0]!.bornAt).toBe(0);
    expect(sorted[2]!.itemId).toBe('Nails');
  });

  it('filters by name or group, case-insensitively', () => {
    expect(filterStacks(items, 'band').map((s) => s.itemId)).toEqual(['Bandage']);
    expect(filterStacks(items, 'MEDICAL').map((s) => s.itemId)).toEqual(['Bandage']);
    expect(filterStacks(items, '  ').length).toBe(3);
  });

  it('chooses equip / wear / use as the double-click action', () => {
    const sim = quietSim();
    const p = sim.state.player;
    expect(primaryAction(p, 'BaseballBat')).toEqual({ action: 'equip', item: 'BaseballBat' });
    p.equipped = 'BaseballBat';
    expect(primaryAction(p, 'BaseballBat')).toEqual({ action: 'equip', item: '' });
    const wearable = [...ITEMS.values()].find((d) => d.wear)!;
    expect(primaryAction(p, wearable.id)?.action).toBe('wear');
    const food = [...ITEMS.values()].find((d) => d.food && !d.weapon)!;
    expect(primaryAction(p, food.id)?.action).toBe('use');
    expect(primaryAction(p, 'Nails')).toBeNull();
  });
});

describe('Drag-and-drop plans', () => {
  it('maps drags between lists to commands', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const item = { itemId: 'Bandage', count: 2 };
    expect(planDrop(p, { from: 'inv', ...item }, { zone: 'cont' }, 7).cmds).toEqual([{ type: 'PUT', containerId: 7, itemId: 'Bandage', count: 2 }]);
    expect(planDrop(p, { from: 'inv', ...item }, { zone: 'cont' }, null).cmds).toEqual([]);
    expect(planDrop(p, { from: 'inv', ...item }, { zone: 'ground' }, null).cmds[0]?.type).toBe('DROP');
    expect(planDrop(p, { from: 'cont', ...item }, { zone: 'inv' }, 7).cmds[0]).toEqual({ type: 'TAKE', containerId: 7, itemId: 'Bandage', count: 2 });
    expect(planDrop(p, { from: 'inv', ...item }, { zone: 'hotbar', slot: '3' }, null).cmds).toEqual([{ type: 'SET_HOTBAR', slot: 3, itemId: 'Bandage' }]);
    expect(planDrop(p, { from: 'inv', ...item }, { zone: 'worn' }, null).cmds).toEqual([]);
    const wearable = [...ITEMS.values()].find((d) => d.wear)!;
    expect(planDrop(p, { from: 'cont', itemId: wearable.id, count: 1 }, { zone: 'worn' }, 7).cmds.map((c) => c.type)).toEqual(['TAKE', 'WEAR']);
    expect(planDrop(p, { from: 'worn', itemId: wearable.id, count: 1, slot: wearable.wear!.slot }, { zone: 'cont' }, 7).cmds.map((c) => c.type)).toEqual(['UNWEAR', 'PUT']);
    expect(planDrop(p, { from: 'inv', ...item }, { zone: 'offer' }, null)).toEqual({ cmds: [], give: 2 });
    expect(planDrop(p, { from: 'want', ...item }, { zone: 'npc' }, null)).toEqual({ cmds: [], take: -2 });
    expect(planDrop(p, { from: 'inv', ...item }, { zone: 'inv' }, 7).cmds).toEqual([]);
  });

  it('swaps hotbar slots in an order the sim applies correctly', () => {
    const sim = quietSim();
    const p = sim.state.player;
    cmd(sim, { type: 'SET_HOTBAR', slot: 0, itemId: 'Bandage' }, { type: 'SET_HOTBAR', slot: 1, itemId: 'Nails' });
    const plan = planDrop(p, { from: 'hotbar', itemId: 'Bandage', count: 1, slot: '0' }, { zone: 'hotbar', slot: '1' }, null);
    cmd(sim, ...plan.cmds);
    expect(p.hotbar?.slice(0, 2)).toEqual(['Nails', 'Bandage']);
    cmd(sim, ...planDrop(p, { from: 'hotbar', itemId: 'Nails', count: 1, slot: '0' }, { zone: 'inv' }, null).cmds);
    expect(p.hotbar?.[0]).toBeNull();
  });
});

describe('Inventory sort preference', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } },
      writable: true, configurable: true,
    });
  });

  it('round-trips a valid sort key and drops unknown ones', () => {
    const p = defaultPrefs();
    p.invSort = 'weight';
    savePrefs(p);
    expect(loadPrefs().invSort).toBe('weight');
    store.set('zombiecity.prefs.v4', JSON.stringify({ ...defaultPrefs(), invSort: 'bogus' }));
    expect(loadPrefs().invSort).toBeUndefined();
    store.set('zombiecity.prefs.v3', JSON.stringify({ master: 0.5 }));
    store.delete('zombiecity.prefs.v4');
    expect(loadPrefs().invSort).toBeUndefined();
  });
});
