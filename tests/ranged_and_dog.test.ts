import { describe, it, expect } from 'vitest';
import { quietSim, quietState, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { Simulation } from '../src/sim/sim_loop';
import { fireWeapon } from '../src/sim/combat/firearms';
import { updateProjectiles } from '../src/sim/combat/projectiles';
import { jamChance, isJammed, CLEAR_JAM } from '../src/sim/combat/gun_condition';
import { startReload } from '../src/sim/entities/actions';
import { craft, RECIPES } from '../src/sim/entities/crafting';
import { applyUiCommand } from '../src/sim/entities/ui_commands';
import { conditionOf, equippedStack, maxConditionOf } from '../src/sim/entities/item_condition';
import { countOf } from '../src/sim/entities/inventory';
import { spawnAnimal } from '../src/sim/entities/animals';
import { updateAnimalBrain } from '../src/sim/ai/animal_brain';
import { interactDog, playerDog, updateOwnedDog, updateDogs, dogInteractable } from '../src/sim/entities/dog_companion';
import { placeFurniture } from '../src/sim/world/world_builder';
import { furnitureByKey } from '../src/data/furniture_registry';
import { STRUCTURES } from '../src/data/structures_registry';
import { ITEMS } from '../src/data/items_registry';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import type { SoundEvent } from '../src/sim/events';
import type { Simulation as Sim } from '../src/sim/sim_loop';

function armed(sim: Sim, weapon: string, ammo: string, loaded: number): void {
  give(sim, weapon, 1);
  give(sim, ammo, 20);
  const p = sim.state.player;
  p.equipped = weapon;
  p.loadedAmmo = loaded;
  p.combat.aimTime = 5;
  p.actor.stance = 'AIM_STANCE';
  p.actor.facing = { x: 1, y: 0 };
}

function sounds(sim: Sim): SoundEvent[] {
  const out: SoundEvent[] = [];
  sim.bus.on('SOUND_EMITTED', (e) => out.push(e));
  return out;
}

const groundCount = (sim: Sim, itemId: string): number =>
  sim.state.containers.filter((c) => c.name === 'Ground').reduce((n, c) => n + countOf(c.items, itemId), 0);

describe('bows and crossbows: silent travelling projectiles', () => {
  it('an arrow flies for a few ticks, then hits; the shot is nearly silent', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 5.5);
    armed(sim, 'HuntingBow', 'Arrow', 1);
    const z = addZombie(sim, 8.5, 5.5);
    const heard = sounds(sim);
    expect(fireWeapon(sim, sim.state.player, true)).toBe(true);
    expect(sim.state.projectiles?.length).toBe(1);
    expect(heard.every((s) => s.radius <= 3)).toBe(true);
    expect(heard.some((s) => s.sourceType === 'BOW_SHOT')).toBe(true);
    const hp = z.hp;
    updateProjectiles(sim, 1 / 60);
    expect(z.hp).toBe(hp);                                 // still in flight
    for (let t = 0; t < 30; t++) updateProjectiles(sim, 1 / 60);
    expect(sim.state.projectiles?.length).toBe(0);
    expect(z.hp < hp || z.actor.dead).toBe(true);
  });

  it('spent arrows land on the floor to be picked up again; some break', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 5.5);
    sim.state.projectiles = [];
    for (let i = 0; i < 20; i++) {
      sim.state.projectiles.push({ shooterId: sim.state.player.actor.id, ammo: 'Arrow', x: 3, y: 5.5, z: 0, dx: 1, dy: 0, left: 2, speed: 30, damage: 2, knockdown: 0, humans: false });
    }
    for (let t = 0; t < 10; t++) updateProjectiles(sim, 1 / 60);
    const n = groundCount(sim, 'Arrow');
    expect(n).toBeGreaterThan(5);
    expect(n).toBeLessThan(20);
  });

  it('loading a crossbow bolt is slow, nocking an arrow is quick', () => {
    const sim = quietSim();
    armed(sim, 'Crossbow', 'CrossbowBolt', 0);
    expect(startReload(sim, sim.state.player)).toBe(true);
    const bolt = sim.state.player.action!.duration;
    sim.state.player.action = null;
    armed(sim, 'HuntingBow', 'Arrow', 0);
    startReload(sim, sim.state.player);
    expect(bolt).toBeGreaterThan(sim.state.player.action!.duration * 2);
  });
});

describe('firearm wear, casings and jams', () => {
  it('every shot wears the gun and drops an empty casing at your feet', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 5.5);
    armed(sim, 'Pistol9mm', 'Ammo9mm', 15);
    const p = sim.state.player;
    const max = maxConditionOf('Pistol9mm')!;
    fireWeapon(sim, p, true);
    expect(conditionOf(equippedStack(p)!)).toBe(max - 1);
    expect(groundCount(sim, 'EmptyCasing')).toBe(1);
  });

  it('jam chance is zero above half condition and rises as it drops', () => {
    expect(jamChance(0.8)).toBe(0);
    expect(jamChance(0.5)).toBe(0);
    expect(jamChance(0.4)).toBeGreaterThan(0);
    expect(jamChance(0)).toBeGreaterThan(jamChance(0.3));
  });

  it('a worn gun jams, clicks instead of firing, and R clears it in about a second', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 5.5);
    armed(sim, 'Pistol9mm', 'Ammo9mm', 15);
    const p = sim.state.player;
    equippedStack(p)!.condition = 0;
    for (let i = 0; i < 60 && !isJammed(p); i++) { p.combat.cooldown = 0; p.loadedAmmo = 15; fireWeapon(sim, p, true); }
    expect(isJammed(p)).toBe(true);
    const heard = sounds(sim);
    p.combat.cooldown = 0;
    expect(fireWeapon(sim, p, true)).toBe(false);
    expect(heard.some((s) => s.sourceType === 'DRY_FIRE' && s.radius <= 3)).toBe(true);
    expect(startReload(sim, p)).toBe(true);
    expect(p.action?.itemId).toBe(CLEAR_JAM);
    expect(p.action!.duration).toBeLessThanOrEqual(1.2);
    run(sim, 70);
    expect(isJammed(p)).toBe(false);
  });

  it('gun oil cleans a gun; duct tape does not', () => {
    const sim = quietSim();
    armed(sim, 'Pistol9mm', 'Ammo9mm', 15);
    const p = sim.state.player;
    const s = equippedStack(p)!;
    s.condition = 20;
    s.jammed = true;
    give(sim, 'DuctTape', 1);
    applyUiCommand(sim, { type: 'USE', itemId: 'DuctTape' });
    expect(s.condition).toBe(20);
    give(sim, 'GunOil', 1);
    applyUiCommand(sim, { type: 'USE', itemId: 'GunOil' });
    expect(s.condition).toBeGreaterThan(20);
    expect(s.jammed).toBeFalsy();
    expect(countOf(p.inventory.items, 'GunOil')).toBe(0);
  });
});

describe('crafting: spears, crude arrows, hand-loaded ammo', () => {
  it('crafts a long-reach spear and crude arrows', () => {
    const sim = quietSim();
    for (const id of ['TreeBranch', 'KitchenKnife', 'DuctTape']) give(sim, id, 1);
    expect(craft(sim, sim.state.player, 'SPEAR')).toBe(true);
    expect(countOf(sim.state.player.inventory.items, 'Spear')).toBe(1);
    expect(ITEMS.get('Spear')!.weapon!.range).toBeGreaterThan(ITEMS.get('KitchenKnife')!.weapon!.range + 0.5);
    for (const id of ['TreeBranch', 'SharpStone', 'Twine']) give(sim, id, 1);
    expect(craft(sim, sim.state.player, 'CRUDE_ARROWS')).toBe(true);
    expect(countOf(sim.state.player.inventory.items, 'Arrow')).toBe(2);
  });

  it('reloading ammo needs a reloading bench and Mechanics skill', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 5.5);
    const p = sim.state.player;
    give(sim, 'EmptyCasing', 10); give(sim, 'Gunpowder', 1); give(sim, 'ScrapMetal', 1);
    p.skills.xp.Mechanics = 0;
    expect(craft(sim, p, 'RELOAD_9MM')).toBe(false);
    p.skills.xp.Mechanics = 200;
    expect(craft(sim, p, 'RELOAD_9MM')).toBe(false);          // no bench
    placeFurniture(sim.state.world, 5, 6, 0, furnitureByKey('RELOADING_BENCH').id);
    const before = countOf(p.inventory.items, 'Ammo9mm');
    expect(craft(sim, p, 'RELOAD_9MM')).toBe(true);
    expect(countOf(p.inventory.items, 'Ammo9mm')).toBe(before + 10);
    expect(STRUCTURES.RELOADING_BENCH.furnitureKey).toBe('RELOADING_BENCH');
    expect(RECIPES.some((r) => r.id === 'RELOAD_SHELLS' && r.bench)).toBe(true);
  });
});

describe('dog companion', () => {
  function stray(sim: Sim, x = 4.5, y = 5.5) {
    placePlayer(sim, 3, 5.5);
    return spawnAnimal(sim.state, 'FERAL_DOG', { x, y, z: 0 });
  }

  it('a lone stray fed three times over a few minutes becomes your dog', () => {
    const sim = quietSim();
    const dog = stray(sim);
    give(sim, 'DogFood', 2); give(sim, 'RawMeat', 1);
    expect(dogInteractable(sim.state, sim.state.player)?.label).toMatch(/stray/);
    interactDog(sim, sim.state.player, dog.id);
    expect(dog.tame).toBe(1);
    updateAnimalBrain(sim, dog);                                   // fed: no longer attacks you
    expect(dog.targetId).toBeNull();
    interactDog(sim, sim.state.player, dog.id);                    // too soon: still eating
    expect(dog.tame).toBe(1);
    sim.state.tick += 20 * 60;
    interactDog(sim, sim.state.player, dog.id);
    sim.state.tick += 20 * 60;
    interactDog(sim, sim.state.player, dog.id);
    expect(dog.owned).toBe(true);
    expect(playerDog(sim.state)).toBe(dog);
    expect(countOf(sim.state.player.inventory.items, 'DogFood') + countOf(sim.state.player.inventory.items, 'RawMeat')).toBe(0);
  });

  it('dogs in a pack refuse food', () => {
    const sim = quietSim();
    const dog = stray(sim);
    spawnAnimal(sim.state, 'FERAL_DOG', { x: 7, y: 5.5, z: 0 });
    give(sim, 'DogFood', 1);
    interactDog(sim, sim.state.player, dog.id);
    expect(dog.tame ?? 0).toBe(0);
  });

  function ownDog(sim: Sim) {
    const dog = stray(sim);
    dog.owned = true;
    dog.morale = 80;
    dog.fedAt = sim.state.clock.totalSeconds;
    return dog;
  }

  it('barks a warning when zombies come within 14 tiles (a quiet, real noise)', () => {
    const sim = quietSim();
    const dog = ownDog(sim);
    addZombie(sim, 4.5 + 10, 5.5);
    const heard = sounds(sim);
    const msgs: string[] = [];
    sim.bus.on('MESSAGE', (m) => msgs.push(m.text));
    for (let t = 0; t < 31; t++) { sim.state.tick++; updateOwnedDog(sim, dog); }
    expect(heard.some((s) => s.sourceType === 'DOG_BARK' && s.radius <= 10)).toBe(true);
    expect(msgs.some((m) => /dog growls/.test(m))).toBe(true);
  });

  it('bites a zombie attacking the player', () => {
    const sim = quietSim();
    const dog = ownDog(sim);
    const z = addZombie(sim, 3.8, 5.5);
    z.ai.mode = 'ATTACK';
    z.ai.targetId = sim.state.player.actor.id;
    const hp = z.hp;
    for (let t = 0; t < 120; t++) updateOwnedDog(sim, dog);
    expect(z.hp < hp || z.actor.dead).toBe(true);
  });

  it('follows the player, and stays when told to', () => {
    const sim = quietSim();
    const dog = ownDog(sim);
    dog.actor.pos = { x: 9, y: 5.5, z: 0 };
    for (let t = 0; t < 120; t++) updateOwnedDog(sim, dog);
    expect(dog.actor.pos.x).toBeLessThan(7);
    dog.stay = true;
    const x = dog.actor.pos.x;
    placePlayer(sim, 2, 8);
    for (let t = 0; t < 60; t++) updateOwnedDog(sim, dog);
    expect(dog.actor.pos.x).toBe(x);
  });

  it('an unfed, unhappy dog runs off; zombies can kill it', () => {
    const sim = quietSim();
    const dog = ownDog(sim);
    dog.fedAt = sim.state.clock.totalSeconds - 2 * 86400;
    dog.morale = 10.02;
    sim.state.tick = 600;
    updateDogs(sim);
    expect(dog.owned).toBe(false);
    const sim2 = quietSim();
    const dog2 = ownDog(sim2);
    dog2.health = 2;
    const z = addZombie(sim2, dog2.actor.pos.x + 0.5, dog2.actor.pos.y);
    z.ai.mode = 'PURSUE';
    updateOwnedDog(sim2, dog2);
    expect(dog2.dead).toBe(true);
  });

  it('strays wander into the neighbourhood every 8 game hours', () => {
    const s = quietState({ map: 'neighborhood' });
    const sim = new Simulation(s);
    s.clock.totalSeconds = 14 * 3600 - 1;
    const before = s.animals.length;
    run(sim, 2);
    expect(s.animals.filter((a) => a.type === 'FERAL_DOG').length).toBe(before + 1);
  });

  it('a save with a dog and an arrow in flight round-trips losslessly', () => {
    const sim = quietSim();
    ownDog(sim).stay = true;
    placePlayer(sim, 2.5, 5.5);
    armed(sim, 'HuntingBow', 'Arrow', 1);
    fireWeapon(sim, sim.state.player, true);
    const json = serializeGameState(sim.state);
    expect(serializeGameState(deserializeGameState(json))).toBe(json);
    const back = deserializeGameState(json);
    expect(back.projectiles?.length).toBe(1);
    expect(back.animals.find((a) => a.owned)?.stay).toBe(true);
  });
});
