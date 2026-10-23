import type { SimContext } from '../context';
import { message } from '../context';
import type { Human } from '../game_state';
import type { WorldGrid } from '../world/chunk_manager';
import { FloorMat } from '../../data/materials';
import { isWaterFrozen } from '../world/seasons';
import { outdoorTemperature } from '../world/environment';
import { addItem, countOf, removeItem } from './inventory';
import { skillLevel, grantXp } from './skills_tracker';
import { skillsOf } from '../combat/combat_resolver';
import { startAction } from './actions';
import { viewLevel } from './actor';

export const FISHING_DURATION = 4.0; // 4 sim seconds (240 ticks)

export function isNearWater(world: WorldGrid, x: number, y: number, z: number): boolean {
  if (z !== 0) return false;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (world.get('floorId', ix + dx, iy + dy, 0) === FloorMat.WATER) return true;
    }
  }
  return false;
}

export function canFish(ctx: SimContext, h: Human): { ok: boolean; reason?: string } {
  const a = h.actor;
  const z = viewLevel(a);
  if (!isNearWater(ctx.state.world, a.pos.x, a.pos.y, z)) {
    return { ok: false, reason: 'You must stand adjacent to water to fish.' };
  }

  const temp = outdoorTemperature(ctx.state.env, ctx.state.clock);
  const frozen = isWaterFrozen(temp);
  if (frozen) {
    const hasAxe = countOf(h.inventory.items, 'FireAxe') > 0 || countOf(h.inventory.items, 'Crowbar') > 0;
    if (!hasAxe) {
      return { ok: false, reason: 'The water is frozen solid. You need an axe or crowbar to cut an ice fishing hole.' };
    }
  }

  if (countOf(h.inventory.items, 'FishingRod') < 1) {
    return { ok: false, reason: 'You need a Fishing Rod.' };
  }
  if (countOf(h.inventory.items, 'BaitWorm') < 1) {
    return { ok: false, reason: 'You need a Bait Worm.' };
  }

  return { ok: true };
}

export function startFishing(ctx: SimContext, h: Human): boolean {
  const check = canFish(ctx, h);
  if (!check.ok) {
    if (check.reason) message(ctx, check.reason, 'warn');
    return false;
  }
  startAction(h, { kind: 'FISH', duration: FISHING_DURATION });
  message(ctx, 'Cast line into the water...', 'info');
  return true;
}

export function finishFishing(ctx: SimContext, h: Human): void {
  if (countOf(h.inventory.items, 'BaitWorm') < 1) return;
  removeItem(h.inventory.items, 'BaitWorm', 1);

  const s = skillsOf(h);
  const lvl = skillLevel(s, 'Foraging');
  const chance = 0.25 + 0.04 * lvl;

  if (ctx.state.rng.chance(chance)) {
    addItem(h.inventory.items, 'RawFish', 1);
    if (s) grantXp(s, 'Foraging', 15);
    message(ctx, 'You caught a fresh fish!', 'good');
  } else {
    if (s) grantXp(s, 'Foraging', 4);
    message(ctx, 'The fish nibbled the bait and got away.', 'info');
  }
}
