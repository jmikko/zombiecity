import { describe, it, expect } from 'vitest';
import { quietSim, give } from './helpers/sim_helpers';
import { canBuildStructure, startBuildStructure, finishBuildStructure } from '../src/sim/entities/building';
import { edgeStructure, edgeBlocksMovement, edgeBlocksVision } from '../src/sim/world/tile_flags';
import { furnitureDef } from '../src/data/furniture_registry';
import { XP_THRESHOLDS } from '../src/data/skills_registry';

describe('Base Building & Carpentry Structures', () => {
  it('enforces Carpentry skill requirements and tool requirements', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.skills.xp.Carpentry = 0;

    // Wood wall requires Carpentry 2 and a Hammer
    const target = { edge: { x: 5, y: 5, z: 0, edge: 'N' as const } };
    expect(canBuildStructure(sim.state, p, 'WOOD_WALL', target).ok).toBe(false);

    p.skills.xp.Carpentry = XP_THRESHOLDS[2]!;
    expect(canBuildStructure(sim.state, p, 'WOOD_WALL', target).ok).toBe(false); // No hammer or materials

    give(sim, 'Hammer');
    give(sim, 'WoodenPlank', 4);
    give(sim, 'Nails', 6);
    expect(canBuildStructure(sim.state, p, 'WOOD_WALL', target).ok).toBe(true);
  });

  it('builds a wooden wall with 120 HP that blocks movement and vision', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.skills.xp.Carpentry = XP_THRESHOLDS[2]!;
    give(sim, 'Hammer');
    give(sim, 'WoodenPlank', 4);
    give(sim, 'Nails', 6);

    const edge = { x: 5, y: 5, z: 0, edge: 'N' as const };
    const ok = startBuildStructure(sim, p, 'WOOD_WALL', { edge });
    expect(ok).toBe(true);
    expect(p.action?.kind).toBe('BUILD');

    finishBuildStructure(sim, p, 'WOOD_WALL', { edge });
    expect(edgeStructure(sim.state.world, 5, 5, 0, 'N')).toBe('WALL');
    expect(sim.state.world.get('edgeHpN', 5, 5, 0)).toBe(120);
    expect(edgeBlocksMovement(sim.state.world, 5, 5, 0, 'N')).toBe(true);
    expect(edgeBlocksVision(sim.state.world, 5, 5, 0, 'N')).toBe(true);
    expect(p.skills.xp.Carpentry).toBeGreaterThan(XP_THRESHOLDS[2]!);
  });

  it('builds a low wooden fence that blocks movement but NOT vision', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.skills.xp.Carpentry = XP_THRESHOLDS[1]!;
    give(sim, 'Hammer');
    give(sim, 'WoodenPlank', 2);
    give(sim, 'Nails', 3);

    const edge = { x: 11, y: 10, z: 0, edge: 'W' as const };
    finishBuildStructure(sim, p, 'LOW_FENCE', { edge });
    expect(edgeStructure(sim.state.world, 11, 10, 0, 'W')).toBe('WALL');
    expect(sim.state.world.get('edgeHpW', 11, 10, 0)).toBe(50);
    expect(edgeBlocksMovement(sim.state.world, 11, 10, 0, 'W')).toBe(true);
    expect(edgeBlocksVision(sim.state.world, 11, 10, 0, 'W')).toBe(false);
  });

  it('builds a rain collector barrel and registers it for water collection', () => {
    const sim = quietSim();
    const p = sim.state.player;
    p.skills.xp.Carpentry = XP_THRESHOLDS[2]!;
    give(sim, 'Hammer');
    give(sim, 'WoodenPlank', 4);
    give(sim, 'GarbageBag', 1);

    const tile = { x: 12, y: 12, z: 0 };
    finishBuildStructure(sim, p, 'RAIN_COLLECTOR', { tile });
    const fId = sim.state.world.get('furnitureId', 12, 12, 0);
    expect(furnitureDef(fId)?.key).toBe('RAIN_BARREL');
    expect(sim.state.env.barrels['12,12,0']).toBeDefined();
  });
});
