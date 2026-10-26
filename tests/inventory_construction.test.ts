import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { addItem, removeItem, countOf, currentWeight, encumbranceSpeedMult, createInventory, maxCarryWeight, loadSpeedMult } from '../src/sim/entities/inventory';
import { barricadeHp, edgeBlocksMovement, edgeBlocksVision, MAX_BARRICADE_HP, setEdgeStructure } from '../src/sim/world/tile_flags';
import { damageEdge, plankCount } from '../src/sim/world/construction';
import type { SoundEvent } from '../src/sim/events';

describe('inventory', () => {
  it('stacks, removes atomically and tracks weight', () => {
    const inv = createInventory();
    addItem(inv.items, 'Nails', 5);
    addItem(inv.items, 'Nails', 3);
    addItem(inv.items, 'Hammer', 2);
    expect(countOf(inv.items, 'Nails')).toBe(8);
    expect(inv.items.filter((s) => s.itemId === 'Hammer').length).toBe(2);   // tools don't stack
    expect(removeItem(inv.items, 'Nails', 9)).toBe(false);
    expect(countOf(inv.items, 'Nails')).toBe(8);
    expect(currentWeight(inv)).toBeCloseTo(2.08);
  });

  it('slows the carrier when over capacity', () => {
    const inv = createInventory();
    addItem(inv.items, 'WoodenPlank', 15);
    expect(encumbranceSpeedMult(inv)).toBe(1);
    addItem(inv.items, 'WoodenPlank', 5);
    expect(encumbranceSpeedMult(inv)).toBeLessThan(1);
    expect(maxCarryWeight(inv, 4)).toBe(21);
  });

  it('keeps slowing past half speed and stops the carrier at 2× capacity', () => {
    expect(loadSpeedMult(1.5)).toBeCloseTo(0.5);
    expect(loadSpeedMult(1.8)).toBeCloseTo(0.2);
    expect(loadSpeedMult(2)).toBe(0);
    expect(loadSpeedMult(60)).toBe(0);
  });

  it('a hugely overloaded player cannot walk or sprint', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 25.5);
    give(sim, 'WoodenPlank', 1000);
    const start = { ...sim.state.player.actor.pos };
    run(sim, 60, { moveX: 1, sprint: true });
    expect(sim.state.player.actor.stance).not.toBe('SPRINT');
    expect(sim.state.player.actor.pos.x).toBeCloseTo(start.x, 5);
    expect(sim.state.player.actor.pos.y).toBeCloseTo(start.y, 5);
  });
});

describe('scavenging (E)', () => {
  it('takes 2.0 s, emits quiet rummaging (radius 4), then allows looting', () => {
    const sim = quietSim();
    placePlayer(sim, 16.45, 17.5);                       // next to the dresser at (17,17)
    const sounds: SoundEvent[] = [];
    sim.bus.on('SOUND_EMITTED', (s) => sounds.push(s));
    let opened = -1;
    sim.bus.on('CONTAINER_SEARCHED', (e) => { opened = e.containerId; });
    run(sim, 1, { interact: true, aimAt: { x: 20, y: 17.5 } });
    expect(sim.state.player.action?.kind).toBe('LOOT');
    run(sim, 100, { aimAt: { x: 20, y: 17.5 } });
    expect(opened).toBe(-1);
    run(sim, 25, { aimAt: { x: 20, y: 17.5 } });
    expect(opened).toBeGreaterThan(0);
    expect(sounds.filter((s) => s.sourceType === 'RUMMAGE').every((s) => s.radius === 4)).toBe(true);
    expect(sounds.some((s) => s.sourceType === 'RUMMAGE')).toBe(true);
    const c = sim.state.containers.find((it) => it.id === opened)!;
    expect(c.searched).toBe(true);
    run(sim, 1, { commands: [
      { type: 'TAKE', containerId: c.id, itemId: 'Hammer', count: 1 },
      { type: 'TAKE', containerId: c.id, itemId: 'Nails', count: 8 },
      { type: 'TAKE', containerId: c.id, itemId: 'WoodenPlank', count: 4 },
    ] });
    const inv = sim.state.player.inventory.items;
    expect(countOf(inv, 'Hammer')).toBe(1);
    expect(countOf(inv, 'Nails')).toBe(8);
    expect(countOf(inv, 'WoodenPlank')).toBe(4);
    expect(c.items.length).toBe(0);
  });

  it('moving cancels the scavenging timer', () => {
    const sim = quietSim();
    placePlayer(sim, 16.45, 17.5);
    run(sim, 1, { interact: true, aimAt: { x: 20, y: 17.5 } });
    run(sim, 30, { moveX: -1 });
    expect(sim.state.player.action).toBeNull();
  });
});

describe('carpentry & barricading (B)', () => {
  function setup() {
    const sim = quietSim();
    placePlayer(sim, 16.5, 17.4);                        // inside, facing the south window (16,18)
    give(sim, 'Hammer');
    give(sim, 'Nails', 20);
    give(sim, 'WoodenPlank', 6);
    return sim;
  }
  const S = { x: 16.5, y: 30 };

  it('adds +25 HP per plank, consumes 1 plank + 2 nails and makes hammering noise (18)', () => {
    const sim = setup();
    const sounds: SoundEvent[] = [];
    sim.bus.on('SOUND_EMITTED', (s) => sounds.push(s));
    run(sim, 1, { barricade: true, aimAt: S });
    run(sim, 120, { aimAt: S });
    const w = sim.state.world;
    expect(barricadeHp(w, 16, 18, 0, 'N')).toBe(25);
    expect(countOf(sim.state.player.inventory.items, 'WoodenPlank')).toBe(5);
    expect(countOf(sim.state.player.inventory.items, 'Nails')).toBe(18);
    expect(sounds.some((s) => s.sourceType === 'HAMMERING' && s.radius === 18)).toBe(true);
    expect(sim.state.player.skills.xp.Carpentry).toBeGreaterThan(0);
  });

  it('caps at 4 planks and blocks vision from 2 planks', () => {
    const sim = setup();
    const w = sim.state.world;
    for (let i = 0; i < 6; i++) { run(sim, 1, { barricade: true, aimAt: S }); run(sim, 120, { aimAt: S }); }
    expect(barricadeHp(w, 16, 18, 0, 'N')).toBe(MAX_BARRICADE_HP);
    expect(plankCount(w, { x: 16, y: 18, z: 0, edge: 'N' })).toBe(4);
    expect(countOf(sim.state.player.inventory.items, 'WoodenPlank')).toBe(2);
    expect(edgeBlocksVision(w, 16, 18, 0, 'N')).toBe(true);
    expect(edgeBlocksMovement(w, 16, 18, 0, 'N')).toBe(true);
  });

  it('refuses without a hammer', () => {
    const sim = quietSim();
    placePlayer(sim, 16.5, 17.4);
    give(sim, 'Nails', 4);
    give(sim, 'WoodenPlank', 1);
    run(sim, 1, { barricade: true, aimAt: S });
    expect(sim.state.player.action).toBeNull();
    expect(sim.messages.at(-1)?.text).toMatch(/Hammer/);
  });

  it('zombies have to bash through the planks before the window gives way', () => {
    const sim = setup();
    const w = sim.state.world;
    const ref = { x: 16, y: 18, z: 0, edge: 'N' as const };
    for (let i = 0; i < 2; i++) { run(sim, 1, { barricade: true, aimAt: S }); run(sim, 120, { aimAt: S }); }
    expect(damageEdge(w, ref, 30)).toBe('BARRICADE_HIT');
    expect(edgeBlocksMovement(w, 16, 18, 0, 'N')).toBe(true);
    expect(damageEdge(w, ref, 30)).toBe('BARRICADE_DESTROYED');
    expect(edgeBlocksMovement(w, 16, 18, 0, 'N')).toBe(true);              // glass still intact
    expect(damageEdge(w, ref, 10)).toBe('WINDOW_BROKEN');
    expect(edgeBlocksMovement(w, 16, 18, 0, 'N')).toBe(false);

    const sim2 = setup();
    for (let i = 0; i < 4; i++) { run(sim2, 1, { barricade: true, aimAt: S }); run(sim2, 120, { aimAt: S }); }
    // Seal every other opening so the boarded window is the only way in.
    for (const e of [[14, 18, 'N'], [11, 18, 'N'], [10, 16, 'W'], [18, 12, 'W'], [18, 16, 'W'], [12, 10, 'N'], [16, 10, 'N']] as const) {
      setEdgeStructure(sim2.state.world, { x: e[0], y: e[1], z: 0, edge: e[2] }, 'WALL');
    }
    placePlayer(sim2, 16.5, 15.5);
    const z = addZombie(sim2, 16.5, 19.5, 0, 'SHAMBLER', true);
    z.ai.mode = 'PURSUE';
    z.ai.targetId = sim2.state.player.actor.id;
    z.ai.target = { x: 16.5, y: 15.5, z: 0 };
    let bashing = 0;
    for (let i = 0; i < 60 * 20; i++) {
      z.ai.lostTimer = 0;
      run(sim2, 1, { aimAt: { x: 16.5, y: 10 } });
      if ((z.ai.mode as string) === 'BASH') bashing++;
    }
    expect(bashing).toBeGreaterThan(0);
    expect(barricadeHp(sim2.state.world, 16, 18, 0, 'N')).toBeLessThan(MAX_BARRICADE_HP);
  });
});
