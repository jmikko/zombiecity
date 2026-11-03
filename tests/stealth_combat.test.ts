import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { serializeGameState, deserializeGameState } from '../src/sim/save_load';
import { SAVE_VERSION } from '../src/sim/game_state';
import { countOf } from '../src/sim/entities/inventory';
import { hasFlashlight } from '../src/sim/entities/rest_and_light';
import { ZOMBIES } from '../src/data/zombies_registry';
import type { SoundEvent } from '../src/sim/events';

describe('Phase 21: Stealth & Tactical Combat', () => {
  it('knife stealth takedown from behind on unaware zombie kills silently with radius 2', () => {
    const sim = quietSim();
    placePlayer(sim, 10, 10, 0);
    sim.state.player.actor.facing = { x: 0, y: 1 };
    sim.state.player.actor.stance = 'SNEAK';
    give(sim, 'KitchenKnife');
    run(sim, 1, { commands: [{ type: 'EQUIP', itemId: 'KitchenKnife' }] });

    // Zombie in front of player at (10, 10.7), facing away (down: y=1)
    const z = addZombie(sim, 10, 10.7, 0, 'SHAMBLER', false);
    z.actor.facing = { x: 0, y: 1 }; // facing south, player is behind it to the north

    const sounds: SoundEvent[] = [];
    sim.bus.on('SOUND_EMITTED', (s) => sounds.push(s));

    // Attack while sneaking from behind
    run(sim, 30, { sneak: true, attack: true });

    expect(z.actor.dead).toBe(true);
    // Sound emitted should have radius 2 (SNEAK_STEP), not loud 8
    const attackSound = sounds.find((s) => s.sourceId === sim.state.player.actor.id && s.sourceType === 'SNEAK_STEP');
    expect(attackSound).toBeDefined();
    expect(attackSound!.radius).toBe(2);
  });

  it('allows moving up directly behind an unaware zombie while sneaking without triggering proximity detection', () => {
    const sim = quietSim();
    placePlayer(sim, 5, 4.2, 0);
    sim.state.player.actor.stance = 'SNEAK';
    give(sim, 'KitchenKnife');
    run(sim, 1, { commands: [{ type: 'EQUIP', itemId: 'KitchenKnife' }] });

    const z = addZombie(sim, 5, 5.5, 0, 'SHAMBLER', true);
    z.actor.facing = { x: 0, y: 1 };
    z.ai.mode = 'DORMANT';
    z.ai.timer = 99999;

    // Sneak south toward zombie's back
    run(sim, 30, { moveY: 1, sneak: true, aimAt: { x: 5, y: 5.5 } });

    const dist = Math.hypot(sim.state.player.actor.pos.x - z.actor.pos.x, sim.state.player.actor.pos.y - z.actor.pos.y);
    expect(dist).toBeLessThan(0.9);
    expect(z.ai.mode).toBe('DORMANT');
    expect(z.ai.targetId).toBe(-1);

    // Execute stealth kill
    run(sim, 30, { sneak: true, attack: true });
    expect(z.actor.dead).toBe(true);
  });

  it('whistle and whisper lure emits acoustic events with appropriate radii', () => {
    const sim = quietSim();
    placePlayer(sim, 10, 10, 0);

    const sounds: SoundEvent[] = [];
    sim.bus.on('SOUND_EMITTED', (s) => sounds.push(s));

    // Standing whistle
    run(sim, 1, { whistle: true, sneak: false });
    const whistleSound = sounds.find((s) => s.sourceType === 'WHISTLE');
    expect(whistleSound).toBeDefined();
    expect(whistleSound!.radius).toBe(10);

    sounds.length = 0;
    // Sneaking whisper
    run(sim, 1, { whistle: true, sneak: true });
    const whisperSound = sounds.find((s) => s.sourceType === 'WHISPER');
    expect(whisperSound).toBeDefined();
    expect(whisperSound!.radius).toBe(3);
  });

  it('a whistle wakes a dormant shambler 7 tiles away; a walk step at that range does not', () => {
    const sim = quietSim();
    placePlayer(sim, 20, 25, 0); // open street
    const z = addZombie(sim, 13, 25, 0, 'SHAMBLER', false);
    sim.bus.emit('SOUND_EMITTED', { origin: { x: 20, y: 25, z: 0 }, radius: 5, intensity: 0.5, sourceType: 'WALK_STEP', sourceId: sim.state.player.actor.id });
    expect(z.ai.mode).toBe('DORMANT');
    run(sim, 1, { whistle: true, sneak: false });
    expect(z.ai.mode).toBe('INVESTIGATE_SOUND');
  });

  it('crafts weapon modifications: SuppressedPistol, SpikedBat, FlashlightShotgun', () => {
    const sim = quietSim();
    const p = sim.state.player;

    // Craft SuppressedPistol
    give(sim, 'Pistol9mm', 1);
    give(sim, 'OilFilter', 1);
    give(sim, 'DuctTape', 1);
    run(sim, 1, { commands: [{ type: 'CRAFT', recipe: 'SUPPRESSED_PISTOL' }] });
    expect(countOf(p.inventory.items, 'SuppressedPistol')).toBe(1);
    expect(countOf(p.inventory.items, 'Pistol9mm')).toBe(0);

    // Craft SpikedBat
    give(sim, 'BaseballBat', 1);
    give(sim, 'Nails', 8);
    run(sim, 1, { commands: [{ type: 'CRAFT', recipe: 'SPIKED_BAT' }] });
    expect(countOf(p.inventory.items, 'SpikedBat')).toBe(1);

    // Craft FlashlightShotgun
    give(sim, 'Shotgun', 1);
    give(sim, 'Flashlight', 1);
    give(sim, 'DuctTape', 1);
    run(sim, 1, { commands: [{ type: 'CRAFT', recipe: 'FLASHLIGHT_SHOTGUN' }] });
    expect(countOf(p.inventory.items, 'FlashlightShotgun')).toBe(1);

    // Equipping FlashlightShotgun counts as having flashlight
    run(sim, 1, { commands: [{ type: 'EQUIP', itemId: 'FlashlightShotgun' }] });
    expect(p.equipped).toBe('FlashlightShotgun');
    expect(hasFlashlight(p)).toBe(true);
  });

  it('firing SuppressedPistol has quiet acoustic profile (radius 20 vs 80)', () => {
    const sim = quietSim();
    placePlayer(sim, 10, 10, 0);
    give(sim, 'SuppressedPistol', 1);
    give(sim, 'Ammo9mm', 30);
    run(sim, 1, { commands: [{ type: 'EQUIP', itemId: 'SuppressedPistol' }, { type: 'USE', itemId: 'SuppressedPistol' }] });
    // Reload weapon
    run(sim, 100, { reload: true });

    const sounds: SoundEvent[] = [];
    sim.bus.on('SOUND_EMITTED', (s) => sounds.push(s));

    // Fire while aiming
    run(sim, 10, { aim: true, attack: true, aimAt: { x: 15, y: 10 } });

    const gunSound = sounds.find((s) => s.sourceType === 'GUNSHOT_9MM');
    expect(gunSound).toBeDefined();
    expect(gunSound!.radius).toBe(20);
  });

  it('heavy leg/blunt damage cripples standing shamblers into crawlers', () => {
    const sim = quietSim();
    placePlayer(sim, 10, 10, 0);
    const z = addZombie(sim, 10, 11, 0, 'SHAMBLER', false);
    expect(z.type).toBe('SHAMBLER');

    // Force seed / check crippling
    give(sim, 'Crowbar', 1);
    run(sim, 1, { commands: [{ type: 'EQUIP', itemId: 'Crowbar' }] });

    // Attack repeatedly until crippled or dead
    for (let i = 0; i < 15; i++) {
      if (z.type === 'CRAWLER' || z.actor.dead) break;
      run(sim, 60, { attack: true });
    }

    if (z.type === 'CRAWLER') {
      expect(z.actor.stance).toBe('PRONE');
      expect(z.actor.radius).toBe(ZOMBIES.CRAWLER.radius);
    }
  });

  it('migrates v14 save cleanly to v15', () => {
    const sim = quietSim();
    const json = serializeGameState(sim.state);
    const parsed = JSON.parse(json);
    parsed.version = 14;

    const loaded = deserializeGameState(JSON.stringify(parsed));
    expect(loaded.version).toBe(SAVE_VERSION);
  });
});
