import type { SimContext } from '../context';
import { message, emitSound } from '../context';
import type { Vec2 } from '../../core/types';
import { TileFlags } from '../../core/types';
import { allocId } from '../game_state';
import type { Container } from '../entities/inventory';
import { addMapNote } from './map_notes';
import { spawnZombie } from '../spawn_entities';

export interface AirDropResult {
  target: Vec2;
  containerId: number;
}

function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x1 - x2, y1 - y2);
}

/** Trigger a military supply air-drop event with cargo transport flyover and alerted swarm. */
export function triggerAirDrop(ctx: SimContext, target?: Vec2): AirDropResult {
  const w = ctx.state.world;
  const p = ctx.state.player.actor.pos;
  const rng = ctx.state.rng;

  let tx = target ? Math.floor(target.x) : 0;
  let ty = target ? Math.floor(target.y) : 0;

  if (!target) {
    // Pick outdoor tile near player
    let found = false;
    for (let attempts = 0; attempts < 30; attempts++) {
      const angle = rng.range(0, Math.PI * 2);
      const r = rng.range(20, 45);
      const cx = Math.floor(Math.max(4, Math.min(w.width - 5, p.x + Math.cos(angle) * r)));
      const cy = Math.floor(Math.max(4, Math.min(w.height - 5, p.y + Math.sin(angle) * r)));
      if (!w.has(cx, cy, 0, TileFlags.BLOCKS_MOVEMENT | TileFlags.INTERIOR_TILE)) {
        tx = cx;
        ty = cy;
        found = true;
        break;
      }
    }
    if (!found) {
      tx = Math.floor(Math.max(4, Math.min(w.width - 5, p.x + 15)));
      ty = Math.floor(Math.max(4, Math.min(w.height - 5, p.y + 15)));
    }
  }

  // Create parachute supply drop container
  const containerId = allocId(ctx.state);
  const crate: Container = {
    id: containerId,
    name: 'Military Air Drop Crate',
    x: tx,
    y: ty,
    z: 0,
    searched: false,
    items: [
      { itemId: 'SuppressedPistol', count: 1 },
      { itemId: 'Ammo9mm', count: 30 },
      { itemId: 'ShotgunShells', count: 12 },
      { itemId: 'RifleAmmo', count: 15 },
      { itemId: 'Disinfectant', count: 2 },
      { itemId: 'SutureNeedle', count: 1 },
      { itemId: 'Painkillers', count: 2 },
      { itemId: 'Bandage', count: 4 },
      { itemId: 'HeartyStew', count: 2 },
      { itemId: 'WaterBottle', count: 2 },
    ],
  };
  ctx.state.containers.push(crate);

  // Sound: loud cargo transport flyby
  emitSound(ctx, { x: tx, y: ty, z: 0 }, 'META_EVENT', -1, 160);

  // Map Note with smoke flare
  addMapNote(ctx.state, {
    x: tx,
    y: ty,
    text: 'Military Supply Air Drop (Orange Smoke)',
    icon: 'LOOT',
    color: '#ff6600',
  });

  // Alert all nearby zombies to converge on the drop site
  for (const z of ctx.state.zombies) {
    if (z.actor.dead || z.actor.pos.z !== 0) continue;
    if (dist(z.actor.pos.x, z.actor.pos.y, tx, ty) <= 50) {
      z.ai.mode = 'INVESTIGATE_SOUND';
      z.ai.target = { x: tx, y: ty, z: 0 };
    }
  }

  // Spawn converging swarm of 4-6 zombies
  const swarmCount = rng.int(4, 7);
  for (let i = 0; i < swarmCount; i++) {
    const ang = rng.range(0, Math.PI * 2);
    const rad = rng.range(8, 16);
    const zx = Math.floor(Math.max(2, Math.min(w.width - 3, tx + Math.cos(ang) * rad)));
    const zy = Math.floor(Math.max(2, Math.min(w.height - 3, ty + Math.sin(ang) * rad)));
    const z = spawnZombie(ctx.state, 'SHAMBLER', { x: zx, y: zy, z: 0 }, false);
    z.ai.mode = 'INVESTIGATE_SOUND';
    z.ai.target = { x: tx, y: ty, z: 0 };
  }

  message(ctx, 'A military cargo transport roars overhead! Parachute supply crate marked with orange smoke!', 'good');

  return { target: { x: tx, y: ty }, containerId };
}
