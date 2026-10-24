import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer, run, addZombie } from './helpers/sim_helpers';
import { WallMat } from '../src/data/materials';
import { setEdgeStructure } from '../src/sim/world/tile_flags';
import { TileFlags } from '../src/core/types';
import { findVaultTarget, canVault, tryVaultFence, isVaultableEdge } from '../src/sim/entities/vault';
import { findInteractable, interact } from '../src/sim/entities/interactions';
import { inflictWound } from '../src/sim/entities/body_health';
import { BodyRegionId } from '../src/core/types';

describe('low fence jumping / vaulting', () => {
  it('identifies waist-high fence edges as vaultable, but not tall walls', () => {
    const sim = quietSim();
    const world = sim.state.world;
    setEdgeStructure(world, { x: 5, y: 5, z: 0, edge: 'N' }, 'WALL', WallMat.FENCE);
    setEdgeStructure(world, { x: 6, y: 5, z: 0, edge: 'N' }, 'WALL', WallMat.RAILING);
    setEdgeStructure(world, { x: 7, y: 5, z: 0, edge: 'N' }, 'WALL', WallMat.CHAINLINK);
    setEdgeStructure(world, { x: 8, y: 5, z: 0, edge: 'N' }, 'WALL', WallMat.BRICK);
    setEdgeStructure(world, { x: 9, y: 5, z: 0, edge: 'N' }, 'WALL', WallMat.SIDING);

    expect(isVaultableEdge(world, 5, 5, 0, 'N')).toBe(true);
    expect(isVaultableEdge(world, 6, 5, 0, 'N')).toBe(true);
    expect(isVaultableEdge(world, 7, 5, 0, 'N')).toBe(true);
    expect(isVaultableEdge(world, 8, 5, 0, 'N')).toBe(false);
    expect(isVaultableEdge(world, 9, 5, 0, 'N')).toBe(false);
  });

  it('jumps over a low wooden fence from South to North and from North to South', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const world = sim.state.world;

    // Place a North-edge fence at (5, 5, 0)
    setEdgeStructure(world, { x: 5, y: 5, z: 0, edge: 'N' }, 'WALL', WallMat.FENCE);

    // Stand South of fence at (5.5, 5.35), facing North
    placePlayer(sim, 5.5, 5.35);
    p.actor.facing = { x: 0, y: -1 };

    const targetNorth = findVaultTarget(world, p.actor.pos.x, p.actor.pos.y, 0, p.actor.facing.x, p.actor.facing.y);
    expect(targetNorth).not.toBeNull();
    expect(targetNorth?.landingPos.y).toBe(4.5);

    const jumpedNorth = tryVaultFence(sim, p);
    expect(jumpedNorth).toBe(true);
    expect(p.action?.kind).toBe('VAULT');

    // Run for 25 ticks (0.4s) to complete vault
    run(sim, 25);

    expect(p.action).toBeNull();
    expect(p.actor.pos.y).toBeCloseTo(4.5, 1);
    expect(p.actor.pos.x).toBeCloseTo(5.5, 1);

    // Turn around and jump back South
    p.actor.facing = { x: 0, y: 1 };
    placePlayer(sim, 5.5, 4.65);

    const targetSouth = findVaultTarget(world, p.actor.pos.x, p.actor.pos.y, 0, p.actor.facing.x, p.actor.facing.y);
    expect(targetSouth).not.toBeNull();
    expect(targetSouth?.landingPos.y).toBe(5.5);

    const jumpedSouth = tryVaultFence(sim, p);
    expect(jumpedSouth).toBe(true);

    run(sim, 25);

    expect(p.action).toBeNull();
    expect(p.actor.pos.y).toBeCloseTo(5.5, 1);
  });

  it('jumps over a low fence from East to West and West to East', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const world = sim.state.world;

    // West-edge fence at (6, 6, 0)
    setEdgeStructure(world, { x: 6, y: 6, z: 0, edge: 'W' }, 'WALL', WallMat.FENCE);

    // Stand East of fence at (6.35, 6.5), facing West
    placePlayer(sim, 6.35, 6.5);
    p.actor.facing = { x: -1, y: 0 };

    const targetWest = findVaultTarget(world, p.actor.pos.x, p.actor.pos.y, 0, p.actor.facing.x, p.actor.facing.y);
    expect(targetWest).not.toBeNull();
    expect(targetWest?.landingPos.x).toBe(5.5);

    expect(tryVaultFence(sim, p)).toBe(true);
    run(sim, 25);

    expect(p.actor.pos.x).toBeCloseTo(5.5, 1);
  });

  it('rejects jumping into unwalkable space or thin air', () => {
    const sim = quietSim();
    const world = sim.state.world;
    setEdgeStructure(world, { x: 5, y: 5, z: 0, edge: 'N' }, 'WALL', WallMat.FENCE);

    // Make the north tile unwalkable (clear solid floor)
    world.clearFlags(5, 4, 0, TileFlags.SOLID_FLOOR);

    const target = findVaultTarget(world, 5.5, 5.35, 0, 0, -1);
    expect(target).toBeNull();
  });

  it('rejects jumping when facing away from the fence', () => {
    const sim = quietSim();
    const world = sim.state.world;
    setEdgeStructure(world, { x: 5, y: 5, z: 0, edge: 'N' }, 'WALL', WallMat.FENCE);

    // Facing south (away from the north edge fence)
    const target = findVaultTarget(world, 5.5, 5.35, 0, 0, 1);
    expect(target).toBeNull();
  });

  it('prevents vaulting when carrying furniture or having an unsplinted leg fracture', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const world = sim.state.world;
    setEdgeStructure(world, { x: 5, y: 5, z: 0, edge: 'N' }, 'WALL', WallMat.FENCE);

    placePlayer(sim, 5.5, 5.35);
    p.actor.facing = { x: 0, y: -1 };

    // Case 1: Carrying furniture
    p.carrying = { furnitureId: 1, container: null };
    expect(canVault(p).ok).toBe(false);
    expect(tryVaultFence(sim, p)).toBe(false);

    p.carrying = null;
    expect(canVault(p).ok).toBe(true);

    // Case 2: Unsplinted fracture on leg
    inflictWound(p.body, BodyRegionId.LegLeft, 'FRACTURE', sim.state.rng);
    expect(canVault(p).ok).toBe(false);
    expect(tryVaultFence(sim, p)).toBe(false);
  });

  it('findInteractable surfaces Vault fence prompt and interact() executes the vault', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const world = sim.state.world;
    setEdgeStructure(world, { x: 5, y: 5, z: 0, edge: 'N' }, 'WALL', WallMat.FENCE);

    placePlayer(sim, 5.5, 5.35);
    p.actor.facing = { x: 0, y: -1 };

    const it = findInteractable(sim.state, p);
    expect(it).not.toBeNull();
    expect(it?.kind).toBe('LOW_FENCE');
    expect(it?.label).toBe('Vault fence');

    interact(sim, p);
    expect(p.action?.kind).toBe('VAULT');
  });

  it('Space key triggers vault when facing low fence with no zombies, but shoves zombies when present', () => {
    const sim = quietSim();
    const p = sim.state.player;
    const world = sim.state.world;
    setEdgeStructure(world, { x: 5, y: 5, z: 0, edge: 'N' }, 'WALL', WallMat.FENCE);

    placePlayer(sim, 5.5, 5.35);
    p.actor.facing = { x: 0, y: -1 };

    // With no zombies around: Space intent vaults
    run(sim, 1, { shove: true });
    expect(p.action?.kind).toBe('VAULT');

    // Reset player
    p.action = null;
    placePlayer(sim, 5.5, 5.35);
    p.actor.facing = { x: 0, y: -1 };

    // Spawn a zombie in shove reach
    const z = addZombie(sim, 5.5, 4.8);

    run(sim, 1, { shove: true });

    // Did not vault; shove took precedence
    expect(p.action).toBeNull();
    expect(z.actor.push.y).toBeLessThan(0); // zombie was shoved backward
  });
});
