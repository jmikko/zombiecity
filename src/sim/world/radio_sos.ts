import type { SimContext } from '../context';
import { message } from '../context';
import type { Vec2 } from '../../core/types';
import { allocId, type SosMission } from '../game_state';
import { createNpc } from '../spawn_entities';
import { spawnZombie } from '../spawn_entities';
import { addMapNote } from './map_notes';
import { addItem } from '../entities/inventory';

function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x1 - x2, y1 - y2);
}

/** Intercept an emergency distress call over the radio net. */
export function interceptSosBroadcast(ctx: SimContext, forcedTile?: Vec2): SosMission | null {
  const state = ctx.state;
  if (state.activeSos && !state.activeSos.resolved) {
    const s = state.activeSos;
    message(ctx, `Radio beacon loops: “MAYDAY! Survivors trapped at (${s.x}, ${s.y})! Bashing on the barricades!”`, 'warn');
    return state.activeSos;
  }

  const p = state.player.actor.pos;
  const w = state.world;
  let sx = forcedTile ? Math.floor(forcedTile.x) : 0;
  let sy = forcedTile ? Math.floor(forcedTile.y) : 0;

  if (!forcedTile) {
    if (state.buildings && state.buildings.length > 0) {
      // Pick an existing building
      const b = state.rng.pick(state.buildings);
      sx = Math.floor((b.rect.x0 + b.rect.x1) / 2);
      sy = Math.floor((b.rect.y0 + b.rect.y1) / 2);
    } else {
      sx = Math.floor(Math.max(5, Math.min(w.width - 6, p.x + 18)));
      sy = Math.floor(Math.max(5, Math.min(w.height - 6, p.y + 18)));
    }
  }

  // Spawn survivor NPC
  const survivor = createNpc(state, { x: sx, y: sy, z: 0 }, 'FRIENDLY_TRADER');

  // Spawn 4-5 zombies pounding near the building
  for (let i = 0; i < 5; i++) {
    const ox = sx + state.rng.range(-3, 3);
    const oy = sy + state.rng.range(-3, 3);
    const zx = Math.floor(Math.max(1, Math.min(w.width - 2, ox)));
    const zy = Math.floor(Math.max(1, Math.min(w.height - 2, oy)));
    const z = spawnZombie(state, 'SHAMBLER', { x: zx, y: zy, z: 0 }, false);
    z.ai.mode = 'BASH';
    z.ai.target = { x: sx, y: sy, z: 0 };
  }

  const mission: SosMission = {
    id: allocId(state),
    x: sx,
    y: sy,
    z: 0,
    survivorId: survivor.actor.id,
    resolved: false,
  };
  state.activeSos = mission;

  addMapNote(state, {
    x: sx,
    y: sy,
    text: 'SOS: Trapped Survivor Call',
    icon: 'NOTE',
    color: '#00ddff',
  });

  message(ctx, `“MAYDAY MAYDAY! Anyone on this frequency? We are trapped at (${sx}, ${sy})! The dead are pounding down the doors!”`, 'warn');

  return mission;
}

/** Check if player has cleared the threat around the survivor and rescued them. */
export function checkSosResolution(ctx: SimContext): boolean {
  const mission = ctx.state.activeSos;
  if (!mission || mission.resolved) return false;

  const survivor = ctx.state.npcs.find((n) => n.actor.id === mission.survivorId);
  if (!survivor || survivor.actor.dead) {
    mission.resolved = true;
    message(ctx, 'The distress signal went dead. The survivor did not make it.', 'warn');
    return false;
  }

  const p = ctx.state.player.actor.pos;
  const sPos = survivor.actor.pos;
  if (dist(p.x, p.y, sPos.x, sPos.y) > 3.0) return false;

  // Check if any hostile zombies within 6 tiles of survivor
  const threatNearby = ctx.state.zombies.some(
    (z) => !z.actor.dead && dist(z.actor.pos.x, z.actor.pos.y, sPos.x, sPos.y) <= 6.0,
  );
  if (threatNearby) {
    message(ctx, '“Hurry! Eliminate the monsters outside before they break through!”', 'warn');
    return false;
  }

  // Rescued successfully!
  mission.resolved = true;
  addItem(ctx.state.player.inventory.items, 'Disinfectant', 1);
  addItem(ctx.state.player.inventory.items, 'Ammo9mm', 20);

  message(ctx, '“Thank God you heard our radio call! Take our medical supplies and spare ammunition!”', 'good');
  return true;
}

export function attachRadioSos(ctx: SimContext): void {
  ctx.bus.on('RADIO_LISTEN', (e) => {
    if (e.actorId !== ctx.state.player.actor.id) return;
    if (ctx.state.rng.chance(0.35)) {
      interceptSosBroadcast(ctx);
    } else if (!ctx.state.campaign) {
      message(ctx, 'Only static right now. Distress calls come through now and then: try again later, and listen at dawn (06:00–09:00) for the emergency broadcast.', 'info');
    }
  });
}
