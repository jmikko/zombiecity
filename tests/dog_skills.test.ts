import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { Simulation } from '../src/sim/sim_loop';
import type { Simulation as Sim } from '../src/sim/sim_loop';
import { spawnAnimal, type AnimalState } from '../src/sim/entities/animals';
import { updateOwnedDog, interactDog, dogInteractable } from '../src/sim/entities/dog_companion';
import { orderDog, findTrackTarget, LEAD_MAX, SOFT_BARK_RADIUS, TRACK_TIMEOUT } from '../src/sim/entities/dog_orders';
import { FETCH_XP } from '../src/sim/entities/dog_hunt';
import { PET_COOLDOWN, DOG_LOSS_UNHAPPY } from '../src/sim/entities/dog_mood';
import { companionNearby, unhappinessRate } from '../src/sim/entities/body_condition_update';
import { ensureCondition } from '../src/sim/entities/body_condition';
import { applyUiCommand } from '../src/sim/entities/ui_commands';
import { contextActions } from '../src/sim/entities/context_actions';
import { canButcher } from '../src/sim/entities/animals';
import { serializeGameState, deserializeGameState, hashState } from '../src/sim/save_load';
import type { SoundEvent } from '../src/sim/events';
import { dist } from '../src/core/vec';

function ownDog(sim: Sim, x = 4.5, y = 3.5): AnimalState {
  const dog = spawnAnimal(sim.state, 'FERAL_DOG', { x, y, z: 0 });
  dog.owned = true;
  dog.morale = 80;
  dog.fedAt = sim.state.clock.totalSeconds;
  return dog;
}

function messages(sim: Sim): string[] {
  const out: string[] = [];
  sim.bus.on('MESSAGE', (m) => out.push(m.text));
  return out;
}

const d2 = (a: AnimalState, x: number, y: number): number => dist(a.actor.pos.x, a.actor.pos.y, x, y);

describe('the dog as company', () => {
  it('a nearby living dog gives the companion mood bonus; a far or dead one does not', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 3.5);
    const p = sim.state.player;
    const before = unhappinessRate(sim, p);
    expect(companionNearby(sim, p)).toBe(false);
    const dog = ownDog(sim);
    expect(companionNearby(sim, p)).toBe(true);
    expect(unhappinessRate(sim, p)).toBeCloseTo(before - 1.9);
    dog.actor.pos = { x: 25, y: 25, z: 0 };
    expect(companionNearby(sim, p)).toBe(false);
    dog.actor.pos = { x: 4.5, y: 3.5, z: 0 };
    dog.dead = true;
    expect(companionNearby(sim, p)).toBe(false);
  });

  it('petting (Sneak + F or the menu) relieves stress and unhappiness, with a cooldown', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 3.5);
    const p = sim.state.player;
    const dog = ownDog(sim);
    const c = ensureCondition(p, sim.state.clock.totalSeconds);
    c.unhappiness = 40;
    p.vitals.stress = 50;
    p.actor.stance = 'SNEAK';
    expect(dogInteractable(sim.state, p)?.label).toBe('Pet your dog');
    interactDog(sim, p, dog.id);
    expect(c.unhappiness).toBeLessThan(40);
    expect(p.vitals.stress).toBeLessThan(50);
    const u = c.unhappiness;
    applyUiCommand(sim, { type: 'DOG_ORDER', order: 'PET' });          // too soon
    expect(c.unhappiness).toBe(u);
    const menu = contextActions(sim.state, { x: dog.actor.pos.x, y: dog.actor.pos.y, z: 0 });
    expect(menu.find((a) => a.id === 'dog-pet')?.reason).toMatch(/enough fuss/);
    sim.state.clock.totalSeconds += PET_COOLDOWN + 1;
    dog.fedAt = sim.state.clock.totalSeconds;
    applyUiCommand(sim, { type: 'DOG_ORDER', order: 'PET' });
    expect(c.unhappiness).toBeLessThan(u);
  });

  it('cannot be petted while hungry or with the dead close by', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 3.5);
    const dog = ownDog(sim);
    const z = addZombie(sim, 8, 3.5);
    z.ai.mode = 'WANDER';
    const menu = contextActions(sim.state, { x: dog.actor.pos.x, y: dog.actor.pos.y, z: 0 });
    expect(menu.find((a) => a.id === 'dog-pet')?.reason).toMatch(/dead/);
    z.actor.dead = true;
    dog.fedAt = sim.state.clock.totalSeconds - 86400 / 2;
    const m2 = contextActions(sim.state, { x: dog.actor.pos.x, y: dog.actor.pos.y, z: 0 });
    expect(m2.find((a) => a.id === 'dog-pet')?.reason).toMatch(/hungry/);
  });

  it('losing your dog hurts like losing a companion', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 3.5);
    const dog = ownDog(sim, 4.2, 3.5);
    dog.health = 1;
    const z = addZombie(sim, 4.6, 3.5);
    z.ai.mode = 'WANDER';
    updateOwnedDog(sim, dog);
    expect(dog.dead).toBe(true);
    expect(ensureCondition(sim.state.player, 0).unhappiness).toBeGreaterThanOrEqual(DOG_LOSS_UNHAPPY);
  });
});

describe('tracking', () => {
  it('picks the wounded animal first, then the nearest game, then zombies', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 3.5);
    const dog = ownDog(sim, 3.5, 3.5);
    const z1 = addZombie(sim, 26, 6);
    addZombie(sim, 27, 6); addZombie(sim, 26, 7);
    expect(findTrackTarget(sim.state, dog)).toMatchObject({ kind: 'ZOMBIE', id: z1.actor.id });
    const deer = spawnAnimal(sim.state, 'DEER', { x: 28.5, y: 2.5, z: 0 });
    const rabbit = spawnAnimal(sim.state, 'RABBIT', { x: 22.5, y: 4.5, z: 0 });
    expect(findTrackTarget(sim.state, dog)?.id).toBe(rabbit.id);
    deer.health -= 5;
    deer.hitByPlayer = sim.state.tick;
    expect(findTrackTarget(sim.state, dog)).toMatchObject({ id: deer.id, label: 'the wounded white-tailed deer' });
  });

  it('leads ahead (at most ~12 tiles), barks softly and stops when you reach the target', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 3.5);
    const dog = ownDog(sim, 3.5, 3.5);
    const rabbit = spawnAnimal(sim.state, 'RABBIT', { x: 27.5, y: 4.5, z: 0 });
    const msgs = messages(sim);
    const heard: SoundEvent[] = [];
    sim.bus.on('SOUND_EMITTED', (e) => heard.push(e));
    applyUiCommand(sim, { type: 'DOG_ORDER', order: 'TRACK' });
    expect(dog.dogOrder).toBe('TRACK');
    expect(dog.dogTask?.targetId).toBe(rabbit.id);
    expect(msgs.some((m) => /picks up a scent: a rabbit, about 25 tiles to the east/.test(m))).toBe(true);
    for (let t = 0; t < 600; t++) { sim.state.tick++; updateOwnedDog(sim, dog); }
    const ahead = d2(dog, 2.5, 3.5);
    expect(ahead).toBeGreaterThan(LEAD_MAX - 1);
    expect(ahead).toBeLessThan(LEAD_MAX + 1);
    expect(dog.dogTask?.sniffing).toBe(true);
    expect(dog.dogTask!.trail.length).toBeGreaterThan(4);
    expect(heard.some((e) => e.sourceType === 'DOG_BARK' && e.radius === SOFT_BARK_RADIUS)).toBe(true);
    expect(heard.some((e) => e.sourceType === 'DOG_BARK' && e.radius > SOFT_BARK_RADIUS)).toBe(false);
    placePlayer(sim, 25.5, 4.5);
    sim.state.tick++;
    updateOwnedDog(sim, dog);
    expect(dog.dogOrder).toBeUndefined();
    expect(msgs.some((m) => /points: a rabbit is right here/.test(m))).toBe(true);
  });

  it('gives up after a timeout, and finds nothing on an empty map', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 3.5);
    const dog = ownDog(sim, 3.5, 3.5);
    orderDog(sim, dog, 'TRACK');
    expect(dog.dogOrder).toBeUndefined();
    spawnAnimal(sim.state, 'RABBIT', { x: 27.5, y: 4.5, z: 0 });
    orderDog(sim, dog, 'TRACK');
    expect(dog.dogOrder).toBe('TRACK');
    sim.state.tick += TRACK_TIMEOUT + 1;
    updateOwnedDog(sim, dog);
    expect(dog.dogOrder).toBeUndefined();
  });

  it('the action menu offers the orders and names the current one', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 3.5);
    const dog = ownDog(sim, 3.5, 3.5);
    spawnAnimal(sim.state, 'RABBIT', { x: 27.5, y: 4.5, z: 0 });
    orderDog(sim, dog, 'TRACK');
    const menu = contextActions(sim.state, { x: 3.5, y: 3.5, z: 0 });
    expect(menu[0]?.target).toBe('Your dog (tracking)');
    expect(menu.map((a) => a.label)).toEqual(expect.arrayContaining(['Pet your dog', 'Follow me', 'Stay here', 'Track a scent', 'Hunt small game']));
    expect(menu.find((a) => a.id === 'dog-track')?.reason).toBe('already doing that');
    expect(dogInteractable(sim.state, sim.state.player)?.label).toBe('Call your dog back (tracking)');
  });
});

function huntScene(): { sim: Simulation; dog: AnimalState; rabbit: AnimalState } {
  const sim = quietSim();
  placePlayer(sim, 2.5, 3.5);
  const dog = ownDog(sim, 3.5, 3.5);
  const rabbit = spawnAnimal(sim.state, 'RABBIT', { x: 20.5, y: 5.5, z: 0 });
  applyUiCommand(sim, { type: 'DOG_ORDER', order: 'HUNT' });
  return { sim, dog, rabbit };
}

describe('hunting', () => {
  it('runs down a rabbit and drops the carcass at your feet (butcherable, XP, hungrier dog)', () => {
    const { sim, dog, rabbit } = huntScene();
    const p = sim.state.player;
    const msgs = messages(sim);
    const xp0 = { f: p.skills.xp.Foraging, t: p.skills.xp.Trapping };
    const fed0 = dog.fedAt!;
    let ticks = 0;
    while (!rabbit.fetched && ticks < 60 * 60) { run(sim, 1); ticks++; }
    expect(rabbit.dead).toBe(true);
    expect(rabbit.fetched).toBe(true);
    expect(d2(rabbit, p.actor.pos.x, p.actor.pos.y)).toBeLessThan(1);
    expect(msgs.some((m) => /drops a wild rabbit at your feet/.test(m))).toBe(true);
    expect(p.skills.xp.Foraging).toBeGreaterThanOrEqual(xp0.f + FETCH_XP.Foraging * 0.5);
    expect(p.skills.xp.Trapping).toBeGreaterThan(xp0.t);
    expect(sim.state.clock.totalSeconds - dog.fedAt!).toBeGreaterThan(sim.state.clock.totalSeconds - fed0 + 3000);
    give(sim, 'KitchenKnife');
    expect(canButcher(p, rabbit)).toBe(true);
    expect(dog.dogOrder).toBe('HUNT');
  });

  it('is deterministic, and a save mid-hunt continues hash-identically', () => {
    const a = huntScene().sim;
    const b = huntScene().sim;
    run(a, 240); run(b, 240);
    expect(hashState(a.state)).toBe(hashState(b.state));
    const dogA = a.state.animals.find((it) => it.owned)!;
    const rabbitA = a.state.animals.find((it) => it.type === 'RABBIT')!;
    expect(dogA.dogOrder).toBe('HUNT');
    expect(dogA.dogTask?.targetId).toBe(rabbitA.id);              // mid-chase
    const c = new Simulation(deserializeGameState(serializeGameState(a.state)));
    run(a, 300); run(c, 300);
    expect(hashState(c.state)).toBe(hashState(a.state));
    expect(dogA.dogTask?.carrying).toBe(rabbitA.id);              // carrying it home
    const d = new Simulation(deserializeGameState(serializeGameState(a.state)));
    run(a, 600); run(d, 600);
    expect(rabbitA.fetched).toBe(true);
    expect(hashState(d.state)).toBe(hashState(a.state));
  });

  it('harries deer (slowed) instead of killing them, and never starts on zombies', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 3.5);
    const dog = ownDog(sim, 3.5, 3.5);
    const deer = spawnAnimal(sim.state, 'DEER', { x: 9.5, y: 3.5, z: 0 });
    const z = addZombie(sim, 6.5, 6.5);
    const zhp = z.hp;
    orderDog(sim, dog, 'HUNT');
    let harried = false;
    for (let t = 0; t < 60 * 20 && !harried; t++) { run(sim, 1); harried = (deer.harriedUntil ?? -1) > sim.state.tick; }
    expect(harried).toBe(true);
    expect(deer.dead).toBe(false);
    expect(z.hp).toBe(zhp);
  });

  it('a hungry dog will not hunt or track', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 3.5);
    const dog = ownDog(sim, 3.5, 3.5);
    dog.fedAt = sim.state.clock.totalSeconds - 86400 / 2;
    orderDog(sim, dog, 'HUNT');
    expect(dog.dogOrder).toBeUndefined();
  });
});
