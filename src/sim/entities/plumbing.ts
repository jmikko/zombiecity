import type { Vec3 } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, Human } from '../game_state';
import { countOf } from './inventory';
import { viewLevel } from './actor';
import { furnitureByKey, furnitureDef } from '../../data/furniture_registry';
import { grantXp } from './skills_tracker';
import { mainsWater, barrelWater, tileKey } from '../world/environment';
import { fillBottles, waterSource } from './food';

export const PLUMB_XP = 35;

/** Kitchen sinks are the only furniture with a tap that can be plumbed. */
export function isSinkFurniture(fid: number): boolean {
  const key = furnitureDef(fid)?.key;
  return key === 'SINK' || key === 'SINK_PLUMBED';
}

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
    if (isSinkFurniture(state.world.get('furnitureId', tx, ty, z))) return { x: tx, y: ty, z };
  }
  const ax = Math.floor(a.pos.x);
  const ay = Math.floor(a.pos.y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (isSinkFurniture(state.world.get('furnitureId', ax + dx, ay + dy, z))) return { x: ax + dx, y: ay + dy, z };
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
    return { ok: false, reason: 'Plumbing needs a rain barrel on the floor directly above this sink (or one tile beside that spot).' };
  }
  return { ok: true };
}

export function plumbSink(ctx: SimContext, h: Human, at?: Vec3): boolean {
  const sinkPos = at ?? findFacedSink(ctx.state, h);
  if (!sinkPos) {
    message(ctx, 'Stand at a kitchen sink to plumb it. Plain counters have no tap.', 'warn');
    return false;
  }
  const check = canPlumbSink(ctx.state, h, sinkPos);
  if (!check.ok) {
    message(ctx, check.reason!, 'warn');
    return false;
  }
  const key = sinkTileKey(sinkPos.x, sinkPos.y, sinkPos.z);
  ctx.state.plumbedSinks.push(key);
  ctx.state.world.set('furnitureId', sinkPos.x, sinkPos.y, sinkPos.z, furnitureByKey('SINK_PLUMBED').id);
  ctx.bus.emit('FURNITURE_CHANGED', { ...sinkPos, kind: 'BUILT' });
  emitSound(ctx, h.actor.pos, 'HAMMERING', h.actor.id, 8);
  if ('skills' in h && h.skills) grantXp(h.skills as any, 'Carpentry', PLUMB_XP);
  message(ctx, 'You pipe the sink to the rain barrel upstairs. Its tap now runs clean water, mains or no mains.', 'good');
  return true;
}

/** Water a sink's tap gives right now: unlimited while the mains run, else what its barrel holds (plumbed only). */
function sinkWater(state: GameState, x: number, y: number, z: number): { mains: boolean; stored: number; plumbed: boolean } {
  const plumbed = isPlumbedSink(state, x, y, z);
  const barrel = plumbed ? findBarrelAbove(state, x, y, z) : null;
  const stored = barrel ? Math.floor(barrelWater(state.env, tileKey(barrel.x, barrel.y, barrel.z))) : 0;
  return { mains: mainsWater(state.env, state.clock.totalSeconds), stored, plumbed };
}

/** F-label for a kitchen sink: always says what it is and what can be done with it right now. */
export function sinkLabel(state: GameState, h: Human, x: number, y: number, z: number): string {
  const w = sinkWater(state, x, y, z);
  const bottles = countOf(h.inventory.items, 'EmptyBottle');
  if (w.mains || w.stored > 0) {
    const flow = w.mains ? 'the tap runs, clean' : `${w.stored} bottles in the barrel above, filtered: safe to drink`;
    return bottles > 0 ? `Fill ${bottles} empty bottle${bottles > 1 ? 's' : ''} at the kitchen sink (${flow})` : `Kitchen sink (${flow}; bring empty bottles)`;
  }
  if (w.plumbed) return 'Kitchen sink (plumbed; the barrel above is empty until it rains)';
  if (canPlumbSink(state, h, { x, y, z }).ok) return 'Plumb the kitchen sink to the rain barrel above (Pipe Wrench)';
  return 'Kitchen sink (dry; plumb it to a rain barrel upstairs with a Pipe Wrench)';
}

/** F at a kitchen sink: fill bottles if it has water, plumb it if you can, otherwise explain what it needs. */
export function useSink(ctx: SimContext, h: Human, x: number, y: number, z: number): void {
  const s = ctx.state;
  if (countOf(h.inventory.items, 'EmptyBottle') > 0 && waterSource(s, h)) { fillBottles(ctx, h); return; }
  const w = sinkWater(s, x, y, z);
  if (w.mains || w.stored > 0) { message(ctx, 'The sink has water. Bring Empty Bottles to fill them here.', 'info'); return; }
  if (w.plumbed) { message(ctx, 'The rain barrel upstairs is empty. The tap runs again after the next rain.', 'info'); return; }
  const check = canPlumbSink(s, h, { x, y, z });
  if (check.ok) { plumbSink(ctx, h, { x, y, z }); return; }
  message(ctx, `The mains are off, so this sink is dry. ${check.reason}`, 'info');
}
