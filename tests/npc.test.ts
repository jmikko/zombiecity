import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { createNpc } from '../src/sim/spawn_entities';
import { quoteTrade, nearestTalkableNpc } from '../src/sim/ai/npc_trade';
import { countOf } from '../src/sim/entities/inventory';
import { inflictWound, totalBleed } from '../src/sim/entities/body_health';
import { BodyRegionId } from '../src/core/types';
import { dist } from '../src/core/vec';

describe('rare human NPCs', () => {
  it('trades high-value survival items for fair offers only', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const npc = createNpc(sim.state, { x: 5.5, y: 4.5, z: 0 }, 'FRIENDLY_TRADER');
    expect(nearestTalkableNpc(sim.state)).toBe(npc);
    give(sim, 'WoodenPlank', 10);
    run(sim, 1, { commands: [{ type: 'TALK', npcId: npc.actor.id }] });
    expect(npc.brain.mode).toBe('TRADE');
    const take = [{ itemId: 'Bandage', count: 2 }];
    const lowball = [{ itemId: 'WoodenPlank', count: 2 }];
    expect(quoteTrade(npc, lowball, take).ok).toBe(false);
    run(sim, 1, { commands: [{ type: 'TRADE', npcId: npc.actor.id, give: lowball, take }] });
    expect(countOf(sim.state.player.inventory.items, 'Bandage')).toBe(0);
    const fair = [{ itemId: 'WoodenPlank', count: 5 }];
    expect(quoteTrade(npc, fair, take).ok).toBe(true);
    run(sim, 1, { commands: [{ type: 'TRADE', npcId: npc.actor.id, give: fair, take }] });
    expect(countOf(sim.state.player.inventory.items, 'Bandage')).toBe(2);
    expect(countOf(npc.inventory.items, 'WoodenPlank')).toBe(5);
    expect(countOf(npc.inventory.items, 'Shotgun')).toBe(1);   // sells guns it does not wield
  });

  it('raiders will not trade and turn on the player', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const raider = createNpc(sim.state, { x: 9.5, y: 4.5, z: 0 }, 'HOSTILE_RAIDER');
    expect(nearestTalkableNpc(sim.state)).toBeNull();
    const startHealth = sim.state.player.body.health;
    run(sim, 60 * 8);
    expect(raider.brain.mode).toBe('HOSTILE');
    expect(sim.state.player.body.health).toBeLessThan(startHealth);
  });

  it('fights a lone zombie', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 30.5);
    const npc = createNpc(sim.state, { x: 5.5, y: 4.5, z: 0 }, 'CAUTIOUS_NEUTRAL');
    const z = addZombie(sim, 7.0, 4.5);
    run(sim, 60 * 6);
    expect(['FIGHT', 'GUARD', 'HEAL']).toContain(npc.brain.mode);
    expect(z.hp).toBeLessThan(z.maxHp);
  });

  it('flees when more than 3 zombies are within 5 tiles', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 30.5);
    const npc = createNpc(sim.state, { x: 5.5, y: 6.5, z: 0 }, 'CAUTIOUS_NEUTRAL');
    for (const [x, y] of [[8.5, 6.5], [8.5, 7.5], [8.5, 5.5], [9.5, 6.5]] as const) addZombie(sim, x, y, 0, 'SHAMBLER', true);
    const start = { ...npc.actor.pos };
    const modes: string[] = [];
    sim.bus.on('NPC_STATE', (e) => modes.push(e.mode));
    run(sim, 30);
    expect(modes[0]).toBe('FLEE');
    expect(npc.brain.mode).toBe('FLEE');
    run(sim, 90);
    expect(dist(npc.actor.pos.x, npc.actor.pos.y, start.x, start.y)).toBeGreaterThan(2);
  });

  it('bandages its own wounds when safe', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 30.5);
    const npc = createNpc(sim.state, { x: 5.5, y: 6.5, z: 0 }, 'FRIENDLY_TRADER');
    inflictWound(npc.body, BodyRegionId.LegLeft, 'LACERATION', sim.state.rng);
    expect(totalBleed(npc.body)).toBeGreaterThan(0.1);
    run(sim, 60 * 4);
    expect(totalBleed(npc.body)).toBeLessThan(0.02);
  });

  it('leaves a lootable body with its gear when killed', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 30.5);
    const raider = createNpc(sim.state, { x: 5.5, y: 6.5, z: 0 }, 'HOSTILE_RAIDER');
    raider.body.health = 0;
    run(sim, 1);
    expect(raider.actor.dead).toBe(true);
    const body = sim.state.containers.find((c) => c.name === `Body of ${raider.name}`)!;
    expect(body).toBeDefined();
    expect(countOf(body.items, 'Pistol9mm')).toBe(1);
    expect(countOf(body.items, 'Ammo9mm')).toBe(12);   // 12 carried, loaded into the gun, returned on death
  });
});
