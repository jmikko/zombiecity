import type { Vec3 } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, Human } from '../game_state';
import { countOf } from './inventory';
import { viewLevel } from './actor';
import { furnitureDef } from '../../data/furniture_registry';
import { grantXp } from './skills_tracker';

export const PLUMB_XP = 35;

export function sinkTileKey(x: number, y: number, z: number): string {
  return `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
}

export function isPlumbedSink(state: GameState, x: number, y: number, z: number): boolean {
  if (!state.plumbedSinks) return false;
  return state.plumbedSinks.includes(sinkTileKey(x, y, z));
}

export function findBarrelAbove(state: GameState, x: number, y: number, z: number): Vec3 | null {
  const upZ = z + 1;
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const bx = fx + dx;
      const by = fy + dy;
      const fid = state.world.get('furnitureId', bx, by, upZ);
      const def = furnitureDef(fid);
      if (def?.key === 'RAIN_BARREL') {
        return { x: bx, y: by, z: upZ };
      }
    }
  }
  return null;
}

export function findFacedSink(state: GameState, h: Human): Vec3 | null {
  const a = h.actor;
  const z = viewLevel(a);
  for (const reach of [0.8, 1.2, 1.6]) {
    const tx = Math.floor(a.pos.x + a.facing.x * reach);
    const ty = Math.floor(a.pos.y + a.facing.y * reach);
    const fid = state.world.get('furnitureId', tx, ty, z);
    const def = furnitureDef(fid);
    if (def && (def.key === 'COUNTER' || def.name.toLowerCase().includes('sink'))) {
      return { x: tx, y: ty, z };
    }
  }
  const ax = Math.floor(a.pos.x);
  const ay = Math.floor(a.pos.y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const fid = state.world.get('furnitureId', ax + dx, ay + dy, z);
      const def = furnitureDef(fid);
      if (def && (def.key === 'COUNTER' || def.name.toLowerCase().includes('sink'))) {
        return { x: ax + dx, y: ay + dy, z };
      }
    }
  }
  return null;
}

export function canPlumbSink(state: GameState, h: Human, sinkPos: Vec3): { ok: boolean; reason?: string } {
  if (countOf(h.inventory.items, 'PipeWrench') < 1 && h.equipped !== 'PipeWrench') {
    return { ok: false, reason: 'You need a Pipe Wrench to connect plumbing.' };
  }
  if (isPlumbedSink(state, sinkPos.x, sinkPos.y, sinkPos.z)) {
    return { ok: false, reason: 'This sink is already plumbed.' };
  }
  const barrel = findBarrelAbove(state, sinkPos.x, sinkPos.y, sinkPos.z);
  if (!barrel) {
    return { ok: false, reason: 'No rain barrel found on the floor directly above this sink.' };
  }
  return { ok: true };
}

export function plumbSink(ctx: SimContext, h: Human): boolean {
  const sinkPos = findFacedSink(ctx.state, h);
  if (!sinkPos) {
    message(ctx, 'Walk inside the shelter to the North counter (under the upstairs rain barrel) to plumb!', 'warn');
    return false;
  }
  const check = canPlumbSink(ctx.state, h, sinkPos);
  if (!check.ok) {
    message(ctx, check.reason!, 'warn');
    return false;
  }
  const key = sinkTileKey(sinkPos.x, sinkPos.y, sinkPos.z);
  ctx.state.plumbedSinks.push(key);
  emitSound(ctx, h.actor.pos, 'HAMMERING', h.actor.id, 8);
  if ('skills' in h && h.skills) grantXp(h.skills as any, 'Carpentry', PLUMB_XP);
  message(ctx, 'Plumbed sink to overhead rain barrel! Clean, filtered running water restored.', 'good');
  return true;
}
