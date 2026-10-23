import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { Human } from '../game_state';
import type { WorldGrid } from '../world/chunk_manager';
import { FloorMat } from '../../data/materials';
import { TileFlags } from '../../core/types';
import { addItem } from './inventory';
import { skillLevel, grantXp } from './skills_tracker';
import { skillsOf } from '../combat/combat_resolver';
import { XP_AWARDS } from '../../data/skills_registry';
import { startAction } from './actions';
import { viewLevel } from './actor';

export const FORAGE_DURATION = 4.0; // 4 sim seconds (240 ticks)

const FORAGE_FLOORS = new Set<number>([
  FloorMat.GRASS,
  FloorMat.DIRT,
  FloorMat.FOREST,
  FloorMat.SAND,
]);

export function isForageableGround(world: WorldGrid, x: number, y: number, z: number): boolean {
  if (z !== 0) return false;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const mat = world.get('floorId', ix, iy, 0);
  if (!FORAGE_FLOORS.has(mat)) return false;
  return !world.has(ix, iy, 0, TileFlags.INTERIOR_TILE);
}

export function canForage(ctx: SimContext, h: Human): boolean {
  const a = h.actor;
  return isForageableGround(ctx.state.world, a.pos.x, a.pos.y, viewLevel(a));
}

export function startForage(ctx: SimContext, h: Human): boolean {
  if (!canForage(ctx, h)) {
    message(ctx, 'You can only forage outdoors in natural terrain.', 'warn');
    return false;
  }
  emitSound(ctx, h.actor.pos, 'RUMMAGE', h.actor.id, 4);
  startAction(h, { kind: 'FORAGE', duration: FORAGE_DURATION });
  message(ctx, 'Searching the undergrowth for flora and materials...', 'info');
  return true;
}

export function finishForage(ctx: SimContext, h: Human): void {
  const s = skillsOf(h);
  const lvl = skillLevel(s, 'Foraging');
  const rng = ctx.state.rng;
  const roll = rng.int(0, 100);

  const found: { id: string; count: number; name: string }[] = [];

  if (roll <= 30) {
    const count = rng.int(1, 2);
    found.push({ id: 'TreeBranch', count, name: `${count} Tree Branch` });
  } else if (roll <= 50) {
    found.push({ id: 'SharpStone', count: 1, name: '1 Sharp Stone' });
  } else if (roll <= 70) {
    const count = rng.int(1, 2);
    found.push({ id: 'BaitWorm', count, name: `${count} Bait Worm` });
  } else if (roll <= 85) {
    const count = rng.int(1, 3);
    found.push({ id: 'WildBerries', count, name: `${count} Wild Berries` });
  } else {
    // Mushrooms: 15% chance poisonous below level 3
    if (lvl < 3 && rng.chance(0.15)) {
      found.push({ id: 'PoisonousMushrooms', count: 1, name: '1 Wild Mushroom' });
    } else {
      const count = rng.int(1, 2);
      found.push({ id: 'WildMushrooms', count, name: `${count} Wild Mushrooms` });
    }
  }

  for (const item of found) {
    addItem(h.inventory.items, item.id, item.count);
  }

  if (s) grantXp(s, 'Foraging', XP_AWARDS.FORAGE_SUCCESS);
  message(ctx, `Foraged: ${found.map((f) => f.name).join(', ')}.`, 'good');
}
