import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/sim/sim_loop';
import { createGameState } from '../src/sim/spawn';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { buildCountyPlan } from '../src/sim/world/county/county_plan';
import { generateSector } from '../src/sim/world/county/sector_gen';
import { WorldGrid } from '../src/sim/world/chunk_manager';
import { BUILDINGS } from '../src/data/buildings_registry';
import { inRect } from '../src/sim/world/world_builder';
import { outfitAt, outfitDrops, zombieFireMult } from '../src/sim/world/outfits';
import { storyText } from '../src/sim/world/story_notes';
import { finishReading } from '../src/sim/entities/reading';
import { escalationShare, sprinterShare, isHordeNight, hordeNightHordes, updateEscalation } from '../src/sim/world/escalation';
import { currentBulletin, forecast } from '../src/sim/world/broadcasts';
import { killHumanIfDead, damageZombie } from '../src/sim/combat/damage';
import { respawnSurvivor, RESPAWN_MIN_DIST } from '../src/sim/respawn';
import { survivedSeconds } from '../src/sim/stats';
import { zombieLook } from '../src/view/anim/looks';
import { OUTFITS } from '../src/data/outfits_registry';
import { addZombie, give, run } from './helpers/sim_helpers';

const NEW_KINDS = ['HOSPITAL', 'STRIP_MALL', 'LIBRARY', 'BAR', 'GUN_STORE', 'WAREHOUSE', 'FIRE_STATION', 'MOTEL'];

const hood = (): Simulation => new Simulation(createGameState({ seed: 7, map: 'neighborhood', spawnZombies: false, spawnNpcs: false, hordes: 0 }));
const messages = (sim: Simulation): string => sim.messages.map((m) => m.text).join('\n');

describe('world content: new town buildings', () => {
  it('every county plans each new building kind into its county seat', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const plan = buildCountyPlan(seed);
      const lots = new Set(plan.sectors.filter((s) => s.townId === 0).flatMap((s) => s.lots));
      for (const k of NEW_KINDS) expect(lots.has(k as never), `seed ${seed}: ${k}`).toBe(true);
    }
  });

  it('generates them in the county seat, with guaranteed medicine, books and guns', () => {
    const plan = buildCountyPlan(2);
    const t = plan.towns[0]!;
    const w = new WorldGrid(36, 36, false);
    const opts = { density: 1, lootMult: 1, wantHome: false };
    const res = [];
    for (let dy = 0; dy < t.h; dy++) for (let dx = 0; dx < t.w; dx++) res.push(generateSector(w, plan, t.sx0 + dx, t.sy0 + dy, opts));
    const buildings = res.flatMap((r) => r.buildings);
    const containers = res.flatMap((r) => r.containers);
    for (const k of NEW_KINDS) expect(buildings.some((b) => b.kind === k), `${k} in ${buildings.map((b) => b.kind).join(',')}`).toBe(true);
    const loot = (kind: string): Map<string, number> => {
      const m = new Map<string, number>();
      for (const b of buildings.filter((it) => it.kind === kind)) {
        for (const c of containers.filter((it) => inRect(b.rect, it.x, it.y))) for (const s of c.loot) m.set(s.itemId, (m.get(s.itemId) ?? 0) + s.count);
      }
      return m;
    };
    expect(loot('HOSPITAL').get('Bandage') ?? 0).toBeGreaterThanOrEqual(6);
    expect(loot('HOSPITAL').get('SutureNeedle') ?? 0).toBeGreaterThanOrEqual(3);
    expect([...loot('LIBRARY').keys()].filter((id) => id.startsWith('Book')).length).toBeGreaterThanOrEqual(4);
    expect(loot('GUN_STORE').get('HuntingRifle') ?? 0).toBeGreaterThanOrEqual(1);
    expect(loot('GUN_STORE').get('HuntingBow') ?? 0).toBeGreaterThanOrEqual(1);
    expect(loot('FIRE_STATION').get('FireAxe') ?? 0).toBeGreaterThanOrEqual(2);
    expect(loot('FIRE_STATION').get('TurnoutCoat') ?? 0).toBeGreaterThanOrEqual(1);
    // Story items are seeded into homes.
    const story = containers.flatMap((c) => c.loot).filter((s) => ['Note', 'Diary', 'LastMessage', 'AnnotatedMap'].includes(s.itemId));
    expect(story.length).toBeGreaterThan(0);
    expect(story.every((s) => s.seed !== undefined)).toBe(true);
    expect(BUILDINGS.HOSPITAL.floors).toBe(2);
  });
});

describe('world content: notes and annotated maps', () => {
  it('assembles deterministic note text that points at a real building', () => {
    const sim = hood();
    const p = sim.state.player.actor.pos;
    const a = storyText(sim.state, 'NOTE', 1234, p.x, p.y);
    expect(storyText(sim.state, 'NOTE', 1234, p.x, p.y)).toBe(a);
    const names = sim.state.buildings.map((b) => BUILDINGS[b.kind as keyof typeof BUILDINGS].name.toLowerCase());
    expect(names.some((n) => a.includes(n))).toBe(true);
    expect(storyText(sim.state, 'NOTE', 99, p.x, p.y)).not.toBe(a);
  });

  it('reading a note logs it; reading an annotated map pins and fills a real stash', () => {
    const sim = hood();
    const p = sim.state.player;
    p.inventory.items.push({ itemId: 'Diary', count: 1, seed: 5 });
    finishReading(sim, p, 'Diary');
    expect(sim.state.story?.log.some((e) => e.kind === 'NOTE' && e.text.includes('diary'))).toBe(true);
    expect(p.inventory.items.some((s) => s.itemId === 'Diary')).toBe(true);
    p.inventory.items.push({ itemId: 'AnnotatedMap', count: 1, seed: 3 });
    finishReading(sim, p, 'AnnotatedMap');
    const stash = sim.state.containers.find((c) => c.name === 'Hidden Stash');
    expect(stash).toBeDefined();
    expect(stash!.items.length).toBeGreaterThan(0);
    expect(sim.state.mapNotes.some((n) => n.x === stash!.x && n.y === stash!.y && n.icon === 'LOOT')).toBe(true);
    expect(p.inventory.items.some((s) => s.itemId === 'AnnotatedMap')).toBe(false);
    const json = serializeGameState(sim.state);
    expect(serializeGameState(deserializeGameState(json))).toBe(json);
  });
});

describe('world content: zombie outfits', () => {
  it('dresses the dead by where they turned and drops role items', () => {
    const sim = hood();
    const clinic = sim.state.buildings.find((b) => b.kind === 'CLINIC')!;
    const outfits: (string | undefined)[] = [];
    for (let y = clinic.rect.y0; y < clinic.rect.y1; y++) for (let x = clinic.rect.x0; x < clinic.rect.x1; x++) outfits.push(outfitAt(sim.state, x + 0.5, y + 0.5));
    const medical = outfits.filter((o) => o === 'DOCTOR' || o === 'NURSE').length;
    expect(medical / outfits.length).toBeGreaterThan(0.5);
    expect(zombieLook(1, 'SHAMBLER', 0x9aa37e, 'NURSE').shirt).not.toBe(zombieLook(1, 'SHAMBLER', 0x9aa37e).shirt);
    const z = addZombie(sim, 40, 40);
    z.outfit = 'FIREFIGHTER';
    expect(zombieFireMult(z)).toBeLessThan(1);
    // Some soldier always drops: find one, kill it, loot its pockets.
    let soldier = addZombie(sim, 41, 40);
    soldier.outfit = 'SOLDIER';
    for (let i = 0; i < 40 && outfitDrops(sim.state, soldier).length === 0; i++) { soldier = addZombie(sim, 41, 40); soldier.outfit = 'SOLDIER'; }
    const want = outfitDrops(sim.state, soldier);
    expect(want.length).toBeGreaterThan(0);
    damageZombie(sim, soldier, 99, -1, 0);
    const pockets = sim.state.containers.find((c) => c.name === "Soldier's pockets");
    expect(pockets?.items).toEqual(want);
    expect(Object.keys(OUTFITS).length).toBeGreaterThanOrEqual(10);
  });
});

describe('world content: early broadcasts', () => {
  it('days 1–3 air bulletins that pin real places, then only the emergency tone and a forecast', () => {
    const sim = hood();
    const s = sim.state;
    s.clock.totalSeconds = 13 * 3600;
    expect(currentBulletin(s)?.id).toBe('d1b');
    sim.bus.emit('RADIO_LISTEN', { actorId: s.player.actor.id });
    expect(messages(sim)).toContain('relief station');
    expect(messages(sim)).toContain('Forecast');
    expect(s.story?.heard).toContain('d1b');
    expect(s.mapNotes.some((n) => n.text.startsWith('Relief station'))).toBe(true);
    const relief = (): number => s.mapNotes.filter((n) => n.text.startsWith('Relief station')).length;
    sim.bus.emit('RADIO_LISTEN', { actorId: s.player.actor.id });
    expect(relief()).toBe(1);
    s.clock.totalSeconds = 3 * 86400 + 10 * 3600;
    expect(currentBulletin(s)).toBeNull();
    sim.bus.emit('RADIO_LISTEN', { actorId: s.player.actor.id });
    expect(sim.messages[sim.messages.length - 1]!.text).toContain('Emergency Alert');
    s.env.living = true;
    expect(forecast(s)).toMatch(/lows of -?\d+ °C/);
  });
});

describe('world content: escalation', () => {
  it('turns new spawns into sprinters from day 5, honouring the sandbox ratio', () => {
    const s = hood().state;
    expect(escalationShare(1)).toBe(0);
    expect(escalationShare(10)).toBeGreaterThan(0.2);
    s.clock.totalSeconds = 9 * 86400;
    expect(sprinterShare(s)).toBeGreaterThan(0.2);
    s.settings.custom = { sprinterRatio: 0 };
    expect(sprinterShare(s)).toBe(0);
  });

  it('horde nights grow more frequent and summon hordes at dusk onto the player', () => {
    const s = hood().state;
    let early = 0;
    let late = 0;
    for (let seed = 1; seed <= 60; seed++) {
      s.seed = seed;
      for (let d = 4; d < 9; d++) if (isHordeNight(s, d)) early++;
      for (let d = 14; d < 19; d++) if (isHordeNight(s, d)) late++;
    }
    expect(late).toBeGreaterThan(early);
    const sim = hood();
    const st = sim.state;
    let day = 4;
    while (!isHordeNight(st, day)) day++;
    st.clock.totalSeconds = (day - 1) * 86400 + 19 * 3600 + 60;
    st.tick = 600;
    const before = st.director.hordes.length;
    updateEscalation(sim);
    expect(st.director.hordes.length).toBe(before + hordeNightHordes(day));
    expect(st.story?.hordeNightDay).toBe(day);
    const p = st.player.actor.pos;
    expect(st.director.hordes.slice(before).every((h) => h.target && Math.hypot(h.target.x - p.x, h.target.y - p.y) < 1)).toBe(true);
    expect(messages(sim)).toContain('horde night');
  });
});

describe('world content: death, reanimation and a new survivor', () => {
  it('an infected player rises in their gear; a new survivor continues the same world', () => {
    const sim = hood();
    const s = sim.state;
    const p = s.player;
    give(sim, 'Bandage', 3);
    const death = { ...p.actor.pos };
    p.body.zombieInfected = true;
    p.body.health = 0;
    killHumanIfDead(sim, p, 'Succumbed to the infection');
    expect(s.gameOver).toBeTruthy();
    const risen = s.zombies.find((z) => z.outfit === 'SURVIVOR')!;
    expect(risen).toBeDefined();
    expect(risen.carried?.some((i) => i.itemId === 'Bandage')).toBe(true);
    expect(risen.carried?.some((i) => i.itemId === 'Hoodie')).toBe(true);
    expect(risen.ai.mode).toBe('PRONE');
    const zombiesBefore = s.zombies.length;
    const fresh = respawnSurvivor(s)!;
    expect(fresh).not.toBeNull();
    expect(s.player).toBe(fresh);
    expect(s.gameOver).toBeNull();
    expect(Math.hypot(fresh.actor.pos.x - death.x, fresh.actor.pos.y - death.y)).toBeGreaterThanOrEqual(RESPAWN_MIN_DIST - 2);
    expect(s.buildings.some((b) => b.kind === 'HOUSE' && inRect(b.rect, fresh.actor.pos.x, fresh.actor.pos.y))).toBe(true);
    expect(s.zombies.length).toBe(zombiesBefore);
    expect(survivedSeconds(s)).toBe(0);
    run(sim, 180);
    expect(risen.ai.mode).not.toBe('PRONE');
    damageZombie(sim, risen, 99, -1, 0);
    const remains = s.containers.find((c) => c.name === 'Remains of a survivor');
    expect(remains?.items.some((i) => i.itemId === 'Bandage')).toBe(true);
    const json = serializeGameState(s);
    expect(serializeGameState(deserializeGameState(json))).toBe(json);
  });

  it('a clean death leaves a lootable body; respawn needs a dead player', () => {
    const sim = hood();
    const s = sim.state;
    expect(respawnSurvivor(s)).toBeNull();
    s.player.body.health = 0;
    killHumanIfDead(sim, s.player, 'Bled out');
    expect(s.zombies.some((z) => z.outfit === 'SURVIVOR')).toBe(false);
    expect(s.containers.some((c) => c.name === 'Body of a fallen survivor' && c.items.some((i) => i.itemId === 'Flashlight'))).toBe(true);
  });
});
