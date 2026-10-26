import type { EdgeRef, Vec3 } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, PlayerState } from '../game_state';
import { allocId } from '../game_state';
import { countOf, removeItem } from './inventory';
import { startAction } from './actions';
import { skillLevel, grantXp } from './skills_tracker';
import { edgeStructure, setEdgeStructure, edgeMidpoint } from '../world/tile_flags';
import { placeFurniture } from '../world/world_builder';
import { furnitureByKey } from '../../data/furniture_registry';
import { STRUCTURES, type StructureId } from '../../data/structures_registry';
import { ITEMS } from '../../data/items_registry';
import { canPlaceAt, frontTile } from './carpentry';
import { addBarrel } from '../world/environment';

export interface BuildTarget {
  edge?: EdgeRef;
  tile?: Vec3;
}

/** Skill, tool and material shortfall for a structure (null = the player can build it somewhere). */
export function structureShortfall(p: PlayerState, id: StructureId): string | null {
  const def = STRUCTURES[id];
  if (!def) return 'Unknown structure.';
  const carpLevel = skillLevel(p.skills, 'Carpentry');
  if (carpLevel < def.skillLevel) return `Requires Carpentry level ${def.skillLevel} (you have ${carpLevel}).`;
  const name = (id: string): string => ITEMS.get(id)?.name ?? id;
  if (countOf(p.inventory.items, def.requiresTool) < 1) return `You need a ${name(def.requiresTool)}.`;
  for (const m of def.materials) {
    const have = countOf(p.inventory.items, m.itemId);
    if (have < m.count) return `You need ${m.count} × ${name(m.itemId)} (have ${have}).`;
  }
  return null;
}

export function canBuildStructure(
  state: GameState,
  p: PlayerState,
  id: StructureId,
  target: BuildTarget,
): { ok: boolean; reason?: string } {
  const def = STRUCTURES[id];
  if (!def) return { ok: false, reason: 'Unknown structure.' };
  const short = structureShortfall(p, id);
  if (short) return { ok: false, reason: short };

  if (def.target === 'EDGE') {
    if (!target.edge) return { ok: false, reason: 'Select an edge to build on.' };
    const cur = edgeStructure(state.world, target.edge.x, target.edge.y, target.edge.z, target.edge.edge);
    if (cur !== 'NONE') return { ok: false, reason: 'Something is already built on that edge.' };
  } else {
    if (!target.tile) return { ok: false, reason: 'Select a floor tile to build on.' };
    if (!canPlaceAt(state, target.tile)) return { ok: false, reason: 'No free floor there.' };
  }

  return { ok: true };
}

export function startBuildStructure(
  ctx: SimContext,
  p: PlayerState,
  id: StructureId,
  target?: BuildTarget,
): boolean {
  const def = STRUCTURES[id];
  if (!def) return false;

  const actualTarget: BuildTarget = target ?? (def.target === 'TILE' ? { tile: frontTile(p) } : {});
  const check = canBuildStructure(ctx.state, p, id, actualTarget);
  if (!check.ok) {
    message(ctx, check.reason ?? 'Cannot build that here.', 'warn');
    return false;
  }

  const time = def.buildTime * (1 - 0.06 * skillLevel(p.skills, 'Carpentry'));
  startAction(p, {
    kind: 'BUILD',
    duration: Math.max(1.0, time),
    edge: actualTarget.edge,
    tile: actualTarget.tile,
    structureId: id,
  });

  message(ctx, `Building ${def.name}…`);
  return true;
}

export function finishBuildStructure(
  ctx: SimContext,
  p: PlayerState,
  id: StructureId,
  target: BuildTarget,
): void {
  const def = STRUCTURES[id];
  if (!def) return;

  const check = canBuildStructure(ctx.state, p, id, target);
  if (!check.ok) {
    message(ctx, 'Construction cancelled: ' + (check.reason ?? 'invalid site'), 'warn');
    return;
  }

  // Consume materials
  for (const m of def.materials) {
    removeItem(p.inventory.items, m.itemId, m.count);
  }

  if (def.target === 'EDGE' && target.edge && def.edgeType) {
    const e = target.edge;
    setEdgeStructure(ctx.state.world, e, def.edgeType, def.wallMaterial ?? 0);
    const hpField = e.edge === 'N' ? 'edgeHpN' : 'edgeHpW';
    ctx.state.world.set(hpField, e.x, e.y, e.z, def.hp);
    const mid = edgeMidpoint(e);
    emitSound(ctx, { x: mid.x, y: mid.y, z: e.z }, 'HAMMERING', p.actor.id);
    ctx.bus.emit('FURNITURE_CHANGED', { x: e.x, y: e.y, z: e.z, kind: 'BUILT' });
  } else if (def.target === 'TILE' && target.tile && def.furnitureKey) {
    const t = target.tile;
    const fDef = furnitureByKey(def.furnitureKey);
    placeFurniture(ctx.state.world, t.x, t.y, t.z, fDef.id);

    if (id === 'RAIN_COLLECTOR') {
      addBarrel(ctx.state, t.x, t.y, t.z, 0);
    } else if (fDef.container) {
      ctx.state.containers.push({
        id: allocId(ctx.state),
        x: t.x,
        y: t.y,
        z: t.z,
        name: fDef.container,
        items: [],
        searched: true,
      });
    }

    emitSound(ctx, { x: t.x + 0.5, y: t.y + 0.5, z: t.z }, 'HAMMERING', p.actor.id);
    ctx.bus.emit('FURNITURE_CHANGED', { x: t.x, y: t.y, z: t.z, kind: 'BUILT' });
  }

  grantXp(p.skills, 'Carpentry', 20);
  message(ctx, `You built a ${def.name}.`, 'good');
}
