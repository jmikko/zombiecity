import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer } from './helpers/sim_helpers';
import {
  createTutorial, stepTutorial, setTutorialStep, advanceTutorialStep, prevTutorialStep,
  TUTORIAL_STEP_ORDER,
} from '../src/sim/tutorial';
import { BodyRegionId, TileFlags } from '../src/core/types';
import { inflictWound } from '../src/sim/entities/body_health';
import { STEP_DEFS } from '../src/sim/tutorial_steps';
import { emptyIntent } from '../src/sim/intent';

describe('Comprehensive Game Tutorial Covering All Aspects', () => {
  it('covers all major gameplay domains in STEP_DEFS and TUTORIAL_STEP_ORDER', () => {
    expect(TUTORIAL_STEP_ORDER.length).toBe(28);
    for (const step of TUTORIAL_STEP_ORDER) {
      const def = STEP_DEFS[step];
      expect(def).toBeDefined();
      expect(def.title.length).toBeGreaterThan(0);
      expect(def.instruction.length).toBeGreaterThan(0);
      expect(def.category.length).toBeGreaterThan(0);
      expect(def.hint.length).toBeGreaterThan(0);
      expect(def.target).toBeGreaterThan(0);
    }
  });

  it('allows jumping to any step and navigating forward/backward', () => {
    const tut = createTutorial();
    expect(tut.step).toBe('SNEAK');
    expect(tut.stepIndex).toBe(0);

    setTutorialStep(tut, 'VEHICLES');
    expect(tut.step).toBe('VEHICLES');
    expect(tut.category).toBe('Vehicles');
    expect(tut.stepIndex).toBe(TUTORIAL_STEP_ORDER.indexOf('VEHICLES'));

    advanceTutorialStep(tut);
    expect(tut.step).toBe('WILDERNESS');

    prevTutorialStep(tut);
    expect(tut.step).toBe('VEHICLES');

    setTutorialStep(tut, 'COMPLETED');
    expect(tut.completed).toBe(true);
  });

  it('progresses through movement and stealth lure steps', () => {
    const sim = quietSim();
    placePlayer(sim, 12, 12);
    const p = sim.state.player;
    const tut = createTutorial();

    // 1. Sneak
    expect(tut.step).toBe('SNEAK');
    p.actor.stance = 'SNEAK';
    p.actor.vel = { x: 0.5, y: 0.5 };
    stepTutorial(tut, sim.state, 1.0);
    expect(tut.step).toBe('SNEAK');
    stepTutorial(tut, sim.state, 1.1);
    expect(tut.step).toBe('STEALTH_LURE');

    // 2. Stealth lure (completed after 3 whistles)
    sim.state.tutorial = tut;
    expect(tut.step).toBe('STEALTH_LURE');
    expect(tut.progress).toBe(0);
    expect(tut.target).toBe(3);

    // Whistle 1
    sim.step({ ...emptyIntent(), whistle: true });
    expect(tut.progress).toBe(1);
    expect(tut.step).toBe('STEALTH_LURE');

    // Whistle 2 (whisper while sneaking)
    p.actor.stance = 'SNEAK';
    sim.step({ ...emptyIntent(), whistle: true });
    expect(tut.progress).toBe(2);
    expect(tut.step).toBe('STEALTH_LURE');

    // Whistle 3 completes the step!
    p.actor.stance = 'STAND';
    sim.step({ ...emptyIntent(), whistle: true });
    expect(tut.step).toBe('CAMERA_VISION');

    // 3. Camera / Vision / Aim
    p.actor.stance = 'AIM_STANCE';
    stepTutorial(tut, sim.state, 1.6);
    expect(tut.step).toBe('LOOT');
  });

  it('advances STEALTH_LURE via UI command WHISTLE as well', () => {
    const sim = quietSim();
    placePlayer(sim, 12, 12);
    const tut = createTutorial();
    sim.state.tutorial = tut;
    setTutorialStep(tut, 'STEALTH_LURE');

    sim.step({ ...emptyIntent(), commands: [{ type: 'WHISTLE' }] });
    expect(tut.progress).toBe(1);

    sim.step({ ...emptyIntent(), commands: [{ type: 'WHISTLE' }] });
    expect(tut.progress).toBe(2);

    sim.step({ ...emptyIntent(), commands: [{ type: 'WHISTLE' }] });
    expect(tut.step).toBe('CAMERA_VISION');
  });

  it('progresses through world interaction, stairs and cutaway', () => {
    const sim = quietSim();
    placePlayer(sim, 12, 12);
    const p = sim.state.player;
    const tut = createTutorial();

    // Set to LOOT
    setTutorialStep(tut, 'LOOT');
    const c = { id: 50, x: 12, y: 12, z: 0, name: 'Drawer', items: [], searched: true };
    sim.state.containers.push(c);
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('DOORS_WINDOWS');

    // Doors & Windows
    const b = { id: 1, kind: 'HOUSE' as const, rect: { x0: 10, y0: 10, x1: 18, y1: 18 }, floors: 2 };
    sim.state.buildings.push(b);
    sim.state.world.addFlags(14, 18, 0, TileFlags.OPEN_NORTH);
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('STAIRS_CUTAWAY');

    // Stairs & Cutaway
    p.actor.pos.z = 1.0;
    p.actor.level = 1;
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('INVENTORY_GEAR');
  });

  it('progresses through gear, vitals, medical and tactical combat', () => {
    const sim = quietSim();
    placePlayer(sim, 12, 12);
    const p = sim.state.player;
    const tut = createTutorial();

    // Inventory Gear
    setTutorialStep(tut, 'INVENTORY_GEAR');
    p.equipped = 'BaseballBat';
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('VITALS_REST');

    // Vitals & Rest
    p.vitals.hunger = 80;
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('BANDAGE');

    // Bandage / First aid
    inflictWound(p.body, BodyRegionId.ArmLeft, 'SCRATCH', sim.state.rng);
    p.body.regions.find((r) => r.id === 'ARM_L')!.wounds[0]!.isBandaged = true;
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('MELEE_COMBAT');

    // Melee combat
    p.combat.cooldown = 0.5;
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('SHOVE_STOMP');

    // Shove & Stomp
    p.combat.shoveCooldown = 0.8;
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('STEALTH_KILL');

    // Stealth kill
    sim.state.stats.kills = 1;
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('FIREARMS');

    // Firearms
    p.loadedAmmo = 5;
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('THROWABLES');

    // Throwables
    sim.state.noiseMakers.push({ id: 1, x: 10, y: 10, z: 0, kind: 'ALARM', delay: 0, remaining: 10, pulse: 1 });
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('BARRICADE');
  });

  it('progresses through fortification, engineering, wilderness, logistics and defense', () => {
    const sim = quietSim();
    placePlayer(sim, 12, 12);
    const p = sim.state.player;
    const tut = createTutorial();

    // Barricade
    setTutorialStep(tut, 'BARRICADE');
    const b = { id: 1, kind: 'HOUSE' as const, rect: { x0: 10, y0: 10, x1: 18, y1: 18 }, floors: 2 };
    sim.state.buildings.push(b);
    sim.state.world.set('barricadeN', 14, 18, 0, 25);
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('CRAFTING_BUILDING');

    // Crafting & building
    p.inventory.items.push({ itemId: 'SpikedBat', count: 1 });
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('PLUMBING_SINK');

    // Plumbing, generator, solar and wiring pages
    sim.state.plumbedSinks.push('14,12,0');
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('GENERATOR_POWER');
    sim.state.env.generators.push({ x: 20, y: 13, z: 0, fuel: 50, on: true, noise: 0 });
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('SOLAR_POWER');
    sim.state.wireNodes.push({ x: 20, y: 14, z: 0, isSolar: true });
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('WIRE_GRID');
    sim.state.wireNodes.push({ x: 24, y: 14, z: 0 });
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('VEHICLES');

    // Vehicles
    p.inVehicleId = 1;
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('WILDERNESS');

    // Wilderness
    sim.state.crops.push({ id: 1, x: 15, y: 15, z: 0, seed: 'Potato', stage: 1, progress: 0.5, water: 80, dryTimer: 0, dead: false });
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('CORPSE_SANITATION');

    // Corpse sanitation
    tut.progress = 1;
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('SURVIVORS');

    // Survivors
    sim.state.npcs.push({ actor: { id: 2, dead: false } as any, companion: true } as any);
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('DOG_COMPANION');

    // Your dog: owned and told to stay
    sim.state.animals.push({ type: 'FERAL_DOG', dead: false, owned: true, stay: true, actor: { pos: { x: 0, y: 0, z: 0 } } } as any);
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('MAP_RADIO');

    // Map & Radio
    sim.state.mapNotes.push({ id: 1, x: 10, y: 10, text: 'Safehouse', icon: 'HOUSE', color: '#fff' });
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('SURVIVE');

    // Final Survive step: three waves; it ends only when every attacker is down
    stepTutorial(tut, sim.state, 21.0);
    expect(tut.step).toBe('SURVIVE');
    for (let i = 0; i < 4; i++) {
      for (const z of sim.state.zombies) z.actor.dead = true;
      stepTutorial(tut, sim.state, 40.0);
    }
    for (const z of sim.state.zombies) z.actor.dead = true;
    stepTutorial(tut, sim.state, 0.1);
    expect(tut.step).toBe('COMPLETED');
    expect(tut.completed).toBe(true);
  });

  it('advances BANDAGE step via INSPECT_HEALTH command when opening health', () => {
    const sim = quietSim();
    placePlayer(sim, 12, 12);
    const tut = createTutorial();
    sim.state.tutorial = tut;
    setTutorialStep(tut, 'BANDAGE');

    sim.step({ ...emptyIntent(), commands: [{ type: 'INSPECT_HEALTH' }] });
    expect(tut.step).toBe('MELEE_COMBAT');
  });

  it('allows navigating backward with prevTutorialStep without auto-advance bounceback', () => {
    const sim = quietSim();
    placePlayer(sim, 12, 12);
    const tut = createTutorial();
    sim.state.tutorial = tut;

    // Simulate player having reached THROWABLES after killing zombies & searching containers
    setTutorialStep(tut, 'THROWABLES');
    sim.state.stats.kills = 5;
    sim.state.containers.push({ id: 1, x: 12, y: 12, z: 0, name: 'Box', items: [], searched: true });
    expect(tut.step).toBe('THROWABLES');

    // Click Previous -> moves to FIREARMS
    prevTutorialStep(tut);
    expect(tut.step).toBe('FIREARMS');
    expect(tut.reviewing).toBe(true);

    // Sim tick occurs - must NOT bounce forward to THROWABLES
    stepTutorial(tut, sim.state, 0.5);
    expect(tut.step).toBe('FIREARMS');
    expect(tut.reviewing).toBe(true);

    // Click Previous again -> STEALTH_KILL -> SHOVE_STOMP -> MELEE_COMBAT
    prevTutorialStep(tut);
    expect(tut.step).toBe('STEALTH_KILL');
    stepTutorial(tut, sim.state, 0.5);
    expect(tut.step).toBe('STEALTH_KILL');

    prevTutorialStep(tut);
    expect(tut.step).toBe('SHOVE_STOMP');
    stepTutorial(tut, sim.state, 0.5);
    expect(tut.step).toBe('SHOVE_STOMP');

    // Advancing forward step by step until reaching maxStepIndex
    advanceTutorialStep(tut);
    expect(tut.step).toBe('STEALTH_KILL');
    expect(tut.reviewing).toBe(true);

    advanceTutorialStep(tut);
    expect(tut.step).toBe('FIREARMS');
    expect(tut.reviewing).toBe(true);

    advanceTutorialStep(tut);
    expect(tut.step).toBe('THROWABLES');
    expect(tut.reviewing).toBe(false);
  });
});
