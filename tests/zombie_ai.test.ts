import { describe, it, expect } from 'vitest';
import { quietSim, run, placePlayer, addZombie, give } from './helpers/sim_helpers';
import { toggleOpening } from '../src/sim/world/construction';
import { emitSound } from '../src/sim/context';
import { ZOMBIES } from '../src/data/zombies_registry';
import { edgeBlocksMovement } from '../src/sim/world/tile_flags';

describe('zombie senses', () => {
  it('sneaking behind a shambler avoids detection', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 6.5);
    const z = addZombie(sim, 4.5, 10.5, 0, 'SHAMBLER', true);
    z.ai.mode = 'DORMANT';
    z.ai.timer = 1e9;
    z.actor.facing = { x: 0, y: 1 };                     // looking away (south)
    run(sim, 300, { moveX: 1, sneak: true, aimAt: { x: 30, y: 6.5 } });   // sneak 5 s along its back
    expect(['DORMANT', 'WANDER']).toContain(z.ai.mode);
    expect(z.ai.targetId).toBe(-1);
  });

  it('sprinting nearby makes it turn and investigate', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 6.5);
    const z = addZombie(sim, 4.5, 13.5, 0, 'SHAMBLER', true);
    z.ai.mode = 'DORMANT';
    z.ai.timer = 1e9;
    z.actor.facing = { x: 0, y: 1 };
    run(sim, 60, { moveX: 1, sprint: true, aimAt: { x: 30, y: 6.5 } });
    expect(['INVESTIGATE_SOUND', 'PURSUE']).toContain(z.ai.mode);
  });

  it('sees a walking player in front of it and pursues', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const z = addZombie(sim, 4.5, 10.5, 0, 'SHAMBLER', true);
    z.ai.mode = 'WANDER';
    z.ai.timer = 1e9;
    z.ai.wanderDir = { x: 0, y: -1 };                    // shuffling toward the player
    z.actor.facing = { x: 0, y: -1 };
    run(sim, 30);
    expect(z.ai.mode).toBe('PURSUE');
    expect(z.ai.targetId).toBe(sim.state.player.actor.id);
  });
});

describe('investigation & pathing into buildings', () => {
  it('a noise upstairs pulls an outside zombie through the door and up the stairs', () => {
    const sim = quietSim();
    toggleOpening(sim.state.world, { x: 14, y: 18, z: 0, edge: 'N' });
    toggleOpening(sim.state.world, { x: 13, y: 14, z: 0, edge: 'N' });
    placePlayer(sim, 15.5, 11.5, 1);                     // NE bedroom (door closed)
    const z = addZombie(sim, 14.5, 21.5, 0, 'SHAMBLER', true);
    z.ai.mode = 'DORMANT';
    emitSound(sim, { x: 12.5, y: 13.5, z: 1 }, 'GUNSHOT_9MM', sim.state.player.actor.id);
    expect(z.ai.mode).toBe('INVESTIGATE_SOUND');
    expect(z.ai.target?.z).toBe(1);
    let maxLevel = 0;
    for (let i = 0; i < 40 * 4 && maxLevel < 1; i++) { run(sim, 15); maxLevel = Math.max(maxLevel, z.actor.level); }
    expect(maxLevel).toBe(1);
  });

  it('zombies bash through closed doors to reach a target', () => {
    const sim = quietSim();
    placePlayer(sim, 14.5, 16.5);                        // living room, front door closed
    const z = addZombie(sim, 14.5, 19.5, 0, 'BRUTE', true);
    z.ai.mode = 'PURSUE';
    z.ai.targetId = sim.state.player.actor.id;
    z.ai.target = { x: 14.5, y: 16.5, z: 0 };
    z.ai.lostTimer = 0;
    let bashed = false;
    for (let i = 0; i < 60 * 60 && edgeBlocksMovement(sim.state.world, 14, 18, 0, 'N'); i++) {
      run(sim, 1, { aimAt: { x: 14.5, y: 10 } });
      if ((z.ai.mode as string) === 'BASH') bashed = true;
      z.ai.lostTimer = 0;
    }
    expect(bashed).toBe(true);
    expect(edgeBlocksMovement(sim.state.world, 14, 18, 0, 'N')).toBe(false);
  });
});

describe('screamers', () => {
  it('shriek on sight after a 1.5 s pause and pull distant dormant zombies', () => {
    const sim = quietSim();
    placePlayer(sim, 4.5, 4.5);
    const screamer = addZombie(sim, 4.5, 10.5, 0, 'SCREAMER', true);
    screamer.ai.mode = 'WANDER';
    screamer.ai.timer = 1e9;
    screamer.ai.wanderDir = { x: 0, y: -1 };
    screamer.actor.facing = { x: 0, y: -1 };
    const far = addZombie(sim, 28.5, 30.5, 0, 'SHAMBLER', true);
    far.ai.mode = 'DORMANT';
    far.ai.timer = 1e9;
    let screamTick = -1;
    sim.bus.on('SCREAM', () => { screamTick = sim.state.tick; });
    run(sim, 20);
    expect(screamer.ai.mode).toBe('SCREAM');
    const start = sim.state.tick;
    run(sim, 120);
    expect(screamTick).toBeGreaterThan(0);
    expect((screamTick - start) / 60).toBeGreaterThan(ZOMBIES.SCREAMER.screamPause - 0.3);
    expect(far.ai.mode).toBe('INVESTIGATE_SOUND');
  });
});

describe('gunshots and nearby zombies', () => {
  it('a pistol shot alerts zombies well beyond walking-noise range', () => {
    const sim = quietSim();
    placePlayer(sim, 3.5, 3.5);
    give(sim, 'Pistol9mm');
    sim.state.player.equipped = 'Pistol9mm';
    sim.state.player.loadedAmmo = 5;
    const z = addZombie(sim, 29.5, 3.5, 0, 'SHAMBLER', true);   // 26 tiles away, open ground
    z.ai.mode = 'DORMANT';
    z.ai.timer = 1e9;
    const walker = addZombie(sim, 29.5, 5.5, 0, 'SHAMBLER', true);
    walker.ai.mode = 'DORMANT';
    walker.ai.timer = 1e9;
    run(sim, 30, { moveX: 1, aimAt: { x: 3.5, y: 0 } });         // walking: too quiet to reach them
    expect(walker.ai.mode).toBe('DORMANT');
    run(sim, 1, { aim: true, attack: true, aimAt: { x: 3.5, y: 0 } });
    expect(z.ai.mode).toBe('INVESTIGATE_SOUND');
  });
});
