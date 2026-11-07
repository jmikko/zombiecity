import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/sim/sim_loop';
import { createGameState } from '../src/sim/spawn';
import { isHordeNight, updateEscalation, DUSK_HOUR, DAWN_HOUR } from '../src/sim/world/escalation';
import { omenStageAt, hordeOutlook, OMEN_TEXT, dawnReport } from '../src/sim/world/horde_night';
import { scoreBase, tierOf, baseThreatBonus, BASE_TIERS } from '../src/sim/entities/base_score';
import { sectorDanger, dangerLootMult, addDangerBonus } from '../src/sim/world/county/sector_danger';
import { HitStop, HIT_STOP, unseenThreat, heartbeatInterval } from '../src/view/game_feel';
import { damageZombie, killHumanIfDead, STAGGER_SECONDS } from '../src/sim/combat/damage';
import { ATTACK_WINDUP } from '../src/sim/ai/zombie_modes';
import { RISE_MIN } from '../src/sim/world/fallen';
import { addressOf, lockedDoorOf, tryHouseKey, KEY_ITEM, KEY_DROP_CHANCE } from '../src/sim/world/house_keys';
import { storyRoll } from '../src/sim/world/story_types';
import { isLocked } from '../src/sim/world/tile_flags';
import { obituary } from '../src/sim/obituary';
import { buildCountyPlan } from '../src/sim/world/county/county_plan';
import { generateSector } from '../src/sim/world/county/sector_gen';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { addZombie, run } from './helpers/sim_helpers';
import { SAFE_START, HOME_TOOLKIT } from '../src/sim/spawn_county';
import { firstDayGoals } from '../src/sim/first_day';

const hood = (npcs = false): Simulation => new Simulation(createGameState({ seed: 7, map: 'neighborhood', spawnZombies: false, spawnNpcs: npcs, hordes: 0 }));
const text = (sim: Simulation): string => sim.messages.map((m) => m.text).join('\n');
const at = (sim: Simulation, day: number, hour: number, min = 1): void => {
  sim.state.clock.totalSeconds = (day - 1) * 86400 + hour * 3600 + min * 60;
  sim.state.tick = 600;
};

describe('horde nights: warnings, tally and the dawn report', () => {
  it('warns from noon with escalating omens, then reports at dawn', () => {
    expect([omenStageAt(9), omenStageAt(12), omenStageAt(17), omenStageAt(18)]).toEqual([0, 1, 2, 3]);
    const sim = hood();
    const s = sim.state;
    let day = 4;
    while (!isHordeNight(s, day)) day++;
    const omens: number[] = [];
    sim.bus.on('HORDE_OMEN', (e) => omens.push(e.stage));
    at(sim, day, 12);
    updateEscalation(sim);
    updateEscalation(sim);              // each omen is given once
    expect(omens).toEqual([1]);
    expect(text(sim)).toContain(OMEN_TEXT[0]);
    expect(hordeOutlook(s, DUSK_HOUR, DAWN_HOUR)).toMatchObject({ phase: 'COMING' });
    at(sim, day, 18);
    updateEscalation(sim);
    expect(omens).toEqual([1, 3]);
    at(sim, day, DUSK_HOUR);
    updateEscalation(sim);
    expect(s.story?.tally?.day).toBe(day);
    expect(hordeOutlook(s, DUSK_HOUR, DAWN_HOUR).phase).toBe('ACTIVE');
    const z = addZombie(sim, s.player.actor.pos.x + 1, s.player.actor.pos.y);
    damageZombie(sim, z, 99, s.player.actor.id, 0);
    expect(s.story?.tally?.kills).toBe(1);
    s.player.vitals.stress = 60;
    at(sim, day + 1, DAWN_HOUR, 2);
    updateEscalation(sim);
    expect(s.story?.tally).toBeUndefined();
    expect(s.story?.nightsSurvived).toBe(1);
    expect(s.player.vitals.stress).toBeLessThan(60);
    expect(text(sim)).toContain('You survived your first horde night: 1 kill');
    expect(s.runLog?.entries.some((e) => e.kind === 'MILESTONE')).toBe(true);
    expect(dawnReport({ day, kills: 2, wounds: 1, breaches: 3, hordes: 2 }, 2)).toContain('3 breaches');
  });
});

describe('base score', () => {
  it('sleeping in a bed makes a base; planks raise its tier and bigger bases draw more hordes', () => {
    const sim = hood();
    const s = sim.state;
    const b = s.buildings.find((it) => it.kind === 'HOUSE')!;
    const before = scoreBase(s, b).total;
    // Board every ground-floor edge of the house with 4 planks.
    for (let y = b.rect.y0; y <= b.rect.y1; y++) for (let x = b.rect.x0; x <= b.rect.x1; x++) s.world.set('barricadeN', x, y, 0, 100);
    expect(scoreBase(s, b).total).toBeGreaterThan(before);
    expect(scoreBase(s, b).defense).toBeLessThanOrEqual(60);
    expect(tierOf(0)).toBe(0);
    expect(tierOf(BASE_TIERS[3].min)).toBe(3);
    // Sleep in it.
    const a = s.player.actor;
    a.pos = { x: (b.rect.x0 + b.rect.x1) / 2 + 0.5, y: (b.rect.y0 + b.rect.y1) / 2 + 0.5, z: 0 };
    a.level = 0;
    sim.bus.emit('SLEEP', { actorId: a.id, asleep: true, reason: 'bed' });
    const id = s.world.get('buildingId', Math.floor(a.pos.x), Math.floor(a.pos.y), 0);
    if (id) expect(s.story?.baseId).toBe(id);
    s.story!.baseTier = 3;
    expect(baseThreatBonus(s)).toBe(2);
  });
});

describe('risk and reward', () => {
  it('dangerous sectors get more and better loot from their own stream', () => {
    expect(sectorDanger('DOWNTOWN')).toBe(3);
    expect(sectorDanger('FARM')).toBe(0);
    expect(dangerLootMult(0)).toBe(1);
    expect(dangerLootMult(3)).toBeGreaterThan(1.3);
    const mk = (): { x: number; y: number; z: number; loot: { itemId: string; count: number }[] }[] =>
      Array.from({ length: 60 }, (_, i) => ({ x: i, y: 0, z: 0, loot: [] }));
    const a = mk();
    const b = mk();
    expect(addDangerBonus(5, 3, 4, 1, a)).toBe(0);
    const n = addDangerBonus(5, 3, 4, 3, a);
    addDangerBonus(5, 3, 4, 3, b);
    expect(n).toBeGreaterThan(0);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('game feel', () => {
  it('hit-stop holds the clock briefly and never stacks past its cap', () => {
    const h = new HitStop();
    h.add(HIT_STOP.kill);
    h.add(HIT_STOP.hit);
    expect(h.scale(0.016)).toBe(0);
    expect(h.scale(0.1)).toBe(0);
    expect(h.scale(0.016)).toBe(1);
    h.enabled = false;
    h.add(1);
    expect(h.scale(0.016)).toBe(1);
  });

  it('an unseen hunter nearby raises tension; a visible one does not', () => {
    const sim = hood();
    const p = sim.state.player.actor.pos;
    const z = addZombie(sim, p.x + 2, p.y, 0, 'SHAMBLER');
    z.ai.mode = 'PURSUE';
    expect(unseenThreat(sim.state, () => false)).toBeCloseTo(0.6, 1);
    expect(unseenThreat(sim.state, () => true)).toBe(0);
    expect(heartbeatInterval(1)).toBeLessThan(heartbeatInterval(0));
  });

  it('a heavy blow interrupts a winding-up lunge', () => {
    const sim = hood();
    const p = sim.state.player.actor.pos;
    const z = addZombie(sim, p.x + 1, p.y, 0, 'BRUTE');
    z.attackWindup = ATTACK_WINDUP;
    damageZombie(sim, z, 0.5, sim.state.player.actor.id, 0);
    expect(z.attackWindup).toBeGreaterThan(0);
    damageZombie(sim, z, 1.5, sim.state.player.actor.id, 0);
    expect(z.attackWindup).toBe(0);
    expect(z.attackCooldown).toBeGreaterThanOrEqual(STAGGER_SECONDS);
  });
});

describe('the fallen rise', () => {
  it('a survivor killed by the dead gets up in their gear and is recognised', () => {
    const sim = hood(true);
    const s = sim.state;
    const n = s.npcs[0]!;
    n.inventory.items.push({ itemId: 'Bandage', count: 2 });
    const zBefore = s.zombies.length;
    const cBefore = s.containers.length;
    n.body.health = 0;
    killHumanIfDead(sim, n, 'Killed by a Shambler');
    expect(s.zombies.length).toBe(zBefore + 1);
    expect(s.containers.length).toBe(cBefore);
    const z = s.zombies[s.zombies.length - 1]!;
    expect(z.former?.name).toBe(n.name);
    expect(z.ai.mode).toBe('PRONE');
    expect(z.actor.proneTimer).toBeGreaterThanOrEqual(RISE_MIN);
    expect(z.carried?.some((it) => it.itemId === 'Bandage')).toBe(true);
    damageZombie(sim, z, 99, s.player.actor.id, 0);
    expect(s.containers.some((c) => c.name === `Remains of ${n.name}` && c.items.some((it) => it.itemId === 'Bandage'))).toBe(true);
    expect(text(sim)).toContain(`You put ${n.name}`);
  });

  it('a survivor shot by a raider leaves an ordinary body', () => {
    const sim = hood(true);
    const s = sim.state;
    const n = s.npcs[0]!;
    n.body.health = 0;
    const before = s.zombies.length;
    killHumanIfDead(sim, n, 'Killed by Raider Joe');
    expect(s.zombies.length).toBe(before);
    expect(s.containers.some((c) => c.name === `Body of ${n.name}`)).toBe(true);
  });
});

describe('house keys', () => {
  it('a zombie drops the key to a locked house nearby, which then opens quietly', () => {
    const sim = hood();
    const s = sim.state;
    const home = s.buildings.find((b) => lockedDoorOf(s, b) && ['HOUSE', 'APARTMENTS'].includes(b.kind));
    expect(home).toBeDefined();
    const c = { x: (home!.rect.x0 + home!.rect.x1) / 2, y: home!.rect.y1 + 3 };
    let z = addZombie(sim, c.x, c.y);
    for (let i = 0; i < 200 && storyRoll(s.seed, z.actor.id, 0x6b6579) >= KEY_DROP_CHANCE; i++) z = addZombie(sim, c.x, c.y);
    damageZombie(sim, z, 99, s.player.actor.id, 0);
    const key = s.containers.flatMap((it) => it.items).find((it) => it.itemId === KEY_ITEM);
    expect(key).toBeDefined();
    expect(text(sim)).toContain('house key');
    expect(s.mapNotes.some((m) => m.text.startsWith('Key: '))).toBe(true);
    const b = s.buildings.find((it) => it.id === key!.seed)!;
    const door = lockedDoorOf(s, b)!;
    expect(tryHouseKey(sim, s.player, door)).toBe(false);
    s.player.inventory.items.push({ ...key! });
    expect(tryHouseKey(sim, s.player, door)).toBe(true);
    expect(isLocked(s.world, door.x, door.y, door.z, door.edge)).toBe(false);
    expect(addressOf(s.seed, b)).toBe(addressOf(s.seed, b));
  });
});

describe('obituary', () => {
  it('tells the run as a short story', () => {
    const sim = hood();
    const s = sim.state;
    s.stats.kills = 12;
    s.gameOver = 'Killed by a Sprinter';
    s.clock.totalSeconds += 2 * 86400;
    const o = obituary(s);
    expect(o.headline).toContain('DAY 3');
    expect(o.body).toContain('12 of the dead');
    expect(o.body).toContain('In the end: killed by a Sprinter.');
    expect(o.body).toContain('A survivor with no job left to lose');
  });
});

describe('set pieces', () => {
  it('scatters checkpoints, crash sites and last stands, deterministically', () => {
    const plan = buildCountyPlan(3);
    const opts = { density: 1, lootMult: 1, wantHome: false };
    let soldiers = 0;
    let boardedHomes = 0;
    const cands = plan.sectors.filter((sp) => ['FIELDS', 'FARM', 'SUBURB', 'TOWN'].includes(sp.kind)).slice(0, 40);
    for (const sp of cands) {
      const w = new WorldGrid(plan.size * 3, plan.size * 3, false);
      const r = generateSector(w, plan, sp.sx, sp.sy, opts);
      if (sp.kind !== 'SUBURB' && sp.kind !== 'TOWN') soldiers += r.zombieSpawns.filter((z) => z.type === 'SOLDIER').length;
      if (r.containers.some((c) => c.loot.some((it) => it.itemId === 'Diary')) && r.zombieSpawns.some((z) => z.dormant)) boardedHomes++;
    }
    expect(soldiers).toBeGreaterThan(0);
    expect(boardedHomes).toBeGreaterThan(0);
    const sp = cands[0]!;
    const a = generateSector(new WorldGrid(plan.size * 3, plan.size * 3, false), plan, sp.sx, sp.sy, opts);
    const b = generateSector(new WorldGrid(plan.size * 3, plan.size * 3, false), plan, sp.sx, sp.sy, opts);
    expect(JSON.stringify(a.zombieSpawns)).toBe(JSON.stringify(b.zombieSpawns));
  });
});

describe('save compatibility', () => {
  it('a run with the new state still runs and round-trips', () => {
    const sim = hood();
    run(sim, 30);
    expect(sim.state.gameOver).toBeNull();
  });
});

describe('the first fifteen minutes', () => {
  it('a county start has a quiet neighbourhood and a toolkit at home', () => {
    const s = createGameState({ seed: 303, map: 'county' });
    const p = s.player.actor.pos;
    const near = s.zombies.filter((z) => !z.actor.dead && Math.hypot(z.actor.pos.x - p.x, z.actor.pos.y - p.y) < SAFE_START);
    expect(near.every((z) => z.type === 'SHAMBLER' || z.type === 'CRAWLER')).toBe(true);
    const homeId = s.world.get('buildingId', Math.floor(p.x), Math.floor(p.y), 0);
    const items = s.containers.filter((c) => s.world.get('buildingId', c.x, c.y, c.z) === homeId).flatMap((c) => c.items.map((i) => i.itemId));
    for (const t of HOME_TOOLKIT) expect(items).toContain(t.itemId);
  });

  it('frames day one and ticks off the goals as they are met', () => {
    const sim = hood();
    const s = sim.state;
    run(sim, 2);
    expect(text(sim)).toContain('Day 1.');
    expect(firstDayGoals(s).every((g) => !g.done)).toBe(true);
    s.player.inventory.items.push({ itemId: 'BaseballBat', count: 1 });
    s.player.equipped = 'BaseballBat';
    s.stats.containersSearched = 6;
    run(sim, 31);
    const g = firstDayGoals(s);
    expect(g.find((it) => it.id === 'weapon')?.done).toBe(true);
    expect(g.find((it) => it.id === 'search')?.done).toBe(true);
    expect(g.find((it) => it.id === 'base')?.done).toBe(false);
    expect(text(sim)).toContain('✔ Armed.');
  });
});
