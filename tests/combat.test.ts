import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { swingDuration, STOMP_HEAD_MULT, STOMP_BASE_DAMAGE } from '../src/sim/combat/combat_resolver';
import { weaponOf } from '../src/data/items_registry';
import { WALK_SPEED, AIM_SPEED_MULT } from '../src/sim/entities/player_controller';
import { totalBleed, REGION_ORDER, region } from '../src/sim/entities/body_health';
import { isProne } from '../src/sim/entities/actor';
import { edgeStructure } from '../src/sim/world/tile_flags';
import type { SoundEvent } from '../src/sim/events';

const EAST = { x: 100, y: 5.5 };

describe('aiming stance', () => {
  it('right-click enters AIM_STANCE and drops move speed to 45%', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 5.5);
    run(sim, 30, { moveX: 1, aim: true, aimAt: EAST });
    const a = sim.state.player.actor;
    expect(a.stance).toBe('AIM_STANCE');
    expect(a.vel.x).toBeCloseTo(WALK_SPEED * AIM_SPEED_MULT, 3);
  });
});

describe('melee', () => {
  it('left-click swings, drains endurance and damages the zombie in the arc', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    give(sim, 'BaseballBat');
    sim.state.player.equipped = 'BaseballBat';
    const z = addZombie(sim, 6.5, 5.5);
    const sounds: SoundEvent[] = [];
    sim.bus.on('SOUND_EMITTED', (s) => sounds.push(s));
    run(sim, 1, { attack: true, aimAt: EAST });
    expect(sim.state.player.vitals.endurance).toBeLessThan(93);
    run(sim, 60, { aimAt: EAST });
    expect(z.hp).toBeLessThan(z.maxHp);
    expect(sounds.some((s) => s.sourceType === 'MELEE_HIT' && s.radius === 8)).toBe(true);
  });

  it('a swing at nothing does not hurt a zombie behind the player', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    const z = addZombie(sim, 4.5, 5.5);
    run(sim, 1, { attack: true, aimAt: EAST });
    run(sim, 60, { aimAt: EAST });
    expect(z.hp).toBe(z.maxHp);
  });

  it('below 25 endurance swings are 35% slower', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const w = weaponOf('BaseballBat');
    const fresh = swingDuration(p, w);
    p.vitals.endurance = 10;
    expect(swingDuration(p, w)).toBeCloseTo(fresh / 0.65, 6);
  });

  it('swinging at a closed window smashes it with a 25-tile noise', () => {
    const sim = quietSim();
    placePlayer(sim, 16.5, 18.45);                 // yard, against window (16,18,N)
    const sounds: SoundEvent[] = [];
    sim.bus.on('SOUND_EMITTED', (s) => sounds.push(s));
    give(sim, 'BaseballBat');
    sim.state.player.equipped = 'BaseballBat';
    run(sim, 1, { attack: true, aimAt: { x: 16.5, y: 10 } });
    run(sim, 40, { aimAt: { x: 16.5, y: 10 } });
    expect(sim.state.world.has(16, 18, 0, 1 << 14)).toBe(true);
    expect(edgeStructure(sim.state.world, 16, 18, 0, 'N')).toBe('WINDOW');
    expect(sounds.some((s) => s.sourceType === 'WINDOW_SMASH' && s.radius === 25)).toBe(true);
  });
});

describe('shove & ground stomp', () => {
  it('Space shoves a standing zombie to the ground (PRONE for 2.5 s)', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    const z = addZombie(sim, 6.3, 5.5);
    let downed = false;
    for (let i = 0; i < 12 && !downed; i++) {
      z.actor.pos = { x: 6.3, y: 5.5, z: 0 };
      run(sim, 1, { shove: true, aimAt: EAST });
      downed = isProne(z.actor);
      run(sim, 50, { aimAt: EAST });
      if (!downed) continue;
    }
    expect(downed).toBe(true);
    expect(z.ai.mode).toBe('PRONE');
  });

  it('Space over a prone zombie stomps its head for 3x damage', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    const z = addZombie(sim, 6.2, 5.5);
    z.actor.proneTimer = 2.5;
    z.ai.mode = 'PRONE';
    let stomped = false;
    sim.bus.on('STOMP', () => { stomped = true; });
    run(sim, 1, { shove: true, aimAt: EAST });
    expect(stomped).toBe(true);
    expect(z.maxHp - z.hp).toBeCloseTo(STOMP_BASE_DAMAGE * STOMP_HEAD_MULT, 6);
    expect(z.actor.dead).toBe(true);               // shambler: 3.0 HP
  });

  it('brutes ignore a single shove', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    const z = addZombie(sim, 6.4, 5.5, 0, 'BRUTE');
    for (let i = 0; i < 6; i++) {
      z.shoveDecay = 0;
      z.shoveHits = 0;
      z.actor.pos = { x: 6.4, y: 5.5, z: 0 };
      run(sim, 1, { shove: true, aimAt: EAST });
      expect(isProne(z.actor)).toBe(false);
      run(sim, 50, { aimAt: EAST });
    }
  });
});

describe('9mm pistol', () => {
  it('fires from aim stance, consumes ammo, emits an 80-tile gunshot and hits', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 5.5);
    give(sim, 'Pistol9mm');
    const p = sim.state.player;
    p.equipped = 'Pistol9mm';
    p.loadedAmmo = 15;
    const z = addZombie(sim, 9.5, 5.5);
    const sounds: SoundEvent[] = [];
    sim.bus.on('SOUND_EMITTED', (s) => sounds.push(s));
    run(sim, 60, { aim: true, aimAt: { x: 9.5, y: 5.5 } });  // settle aim
    for (let i = 0; i < 5 && !z.actor.dead; i++) run(sim, 30, (t) => ({ aim: true, attack: t === 0, aimAt: { x: 9.5, y: 5.5 } }));
    expect(p.loadedAmmo).toBeLessThan(15);
    expect(sounds.some((s) => s.sourceType === 'GUNSHOT_9MM' && s.radius === 80)).toBe(true);
    expect(z.hp).toBeLessThan(z.maxHp);
  });

  it('reload moves rounds from the inventory into the magazine', () => {
    const sim = quietSim();
    give(sim, 'Pistol9mm');
    give(sim, 'Ammo9mm', 20);
    const p = sim.state.player;
    p.equipped = 'Pistol9mm';
    run(sim, 1, { reload: true });
    run(sim, 120);
    expect(p.loadedAmmo).toBe(15);
    expect(p.inventory.items.find((s) => s.itemId === 'Ammo9mm')!.count).toBe(5);
  });

  it('machine guns fire continuously in repetition while attack is held', () => {
    const sim = quietSim();
    give(sim, 'LightMachineGun');
    give(sim, 'RifleAmmo', 100);
    const p = sim.state.player;
    p.equipped = 'LightMachineGun';
    run(sim, 1, { reload: true });
    run(sim, 120);
    expect(p.loadedAmmo).toBe(100);

    let shotsFired = 0;
    sim.bus.on('SHOT_FIRED', () => { shotsFired++; });

    // Hold aim and hold attack continuously for 60 ticks (1 second)
    for (let t = 0; t < 60; t++) {
      run(sim, 1, { aim: true, aimAt: EAST, attackHeld: true });
    }
    // LMG swingTime is 0.18s -> approx 5-6 shots in 1 second
    expect(shotsFired).toBeGreaterThanOrEqual(4);
    expect(p.loadedAmmo).toBe(100 - shotsFired);
  });

  it('chainsaw continuously saws while attack is held and consumes fuel', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    give(sim, 'Chainsaw');
    give(sim, 'Gasoline', 1);
    const p = sim.state.player;
    p.equipped = 'Chainsaw';

    // Refuel chainsaw with gasoline
    run(sim, 1, { reload: true });
    run(sim, 120);
    expect(p.loadedAmmo).toBe(25); // full 25 fuel units

    const z1 = addZombie(sim, 6.5, 5.5);
    const z2 = addZombie(sim, 6.5, 5.5);
    let hits = 0;
    sim.bus.on('MELEE_HIT', () => { hits++; });

    // Hold attack continuously for 60 ticks
    for (let t = 0; t < 60; t++) {
      run(sim, 1, { aimAt: EAST, attackHeld: true });
    }
    // Chainsaw swingTime is 0.25s -> multiple swings, kills zombie and burns fuel
    expect(hits).toBeGreaterThanOrEqual(2);
    expect(p.loadedAmmo).toBeLessThan(25);
    expect(z1.actor.dead).toBe(true);
    expect(z2.hp).toBeLessThan(z2.maxHp);
  });
});

describe('zombie wounds', () => {
  it('a zombie hit creates a specific wound that bleeds until bandaged via the medical menu', () => {
    const sim = quietSim();
    placePlayer(sim, 5.5, 5.5);
    const z = addZombie(sim, 6.1, 5.5, 0, 'SHAMBLER', true);
    z.ai.mode = 'PURSUE';
    z.ai.targetId = sim.state.player.actor.id;
    const p = sim.state.player;
    let wounded = false;
    sim.bus.on('WOUND_INFLICTED', () => { wounded = true; });
    for (let i = 0; i < 40 && !wounded; i++) run(sim, 30);
    expect(wounded).toBe(true);
    z.actor.dead = true;
    const hurt = REGION_ORDER.find((id) => region(p.body, id).wounds.length > 0)!;
    expect(hurt).toBeDefined();
    const w = region(p.body, hurt).wounds[0]!;
    expect(['SCRATCH', 'LACERATION', 'BITE', 'FRACTURE']).toContain(w.type);
    w.type = 'LACERATION';
    w.bleedRate = 0.18;
    w.age = 0;
    expect(totalBleed(p.body)).toBeGreaterThan(0.1);
    give(sim, 'Bandage');
    run(sim, 1, { commands: [{ type: 'MEDICAL', action: 'BANDAGE', region: hurt }] });
    run(sim, 200);
    expect(region(p.body, hurt).wounds.every((x) => x.isBandaged)).toBe(true);
    expect(totalBleed(p.body)).toBeLessThan(0.02);
  });
});
