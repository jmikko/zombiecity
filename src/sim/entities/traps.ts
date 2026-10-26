import { BodyRegionId } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { Human, PlayerState, ZombieState } from '../game_state';
import { allocId } from '../game_state';
import { viewLevel } from './actor';
import { countOf, removeItem } from './inventory';
import { startAction } from './actions';
import { grantXp } from './skills_tracker';
import { XP_AWARDS } from '../../data/skills_registry';
import { damageZombie } from '../combat/damage';
import { inflictWound } from './body_health';

/**
 * Defensive ground traps: tripwires, spike strips, bear traps, and noise lure posts.
 * Placing a trap takes 3 seconds and grants +10 Trapping XP.
 */

export type TrapKind = 'TRIPWIRE' | 'SPIKES' | 'BEAR' | 'LURE_POST';

export interface TrapState {
  id: number;
  kind: TrapKind;
  x: number;
  y: number;
  z: number;
  armed: boolean;
  usesLeft: number;
  timer?: number; // for lure post active alarm
  pulseTimer?: number;
}

export const TRAP_BUILD_TIME = 3.0; // sim seconds

export function startPlaceTrap(ctx: SimContext, p: PlayerState, _kind: TrapKind, itemId: string, at?: { x: number; y: number; z: number }): boolean {
  if (countOf(p.inventory.items, itemId) < 1) return false;
  const facedX = at?.x ?? Math.floor(p.actor.pos.x + p.actor.facing.x);
  const facedY = at?.y ?? Math.floor(p.actor.pos.y + p.actor.facing.y);
  const z = at?.z ?? viewLevel(p.actor);

  // Check if tile already has a trap
  ctx.state.traps ??= [];
  if (ctx.state.traps.some((t) => t.x === facedX && t.y === facedY && t.z === z)) {
    message(ctx, 'There is already a trap there.', 'warn');
    return false;
  }

  startAction(p, {
    kind: 'BUILD',
    duration: TRAP_BUILD_TIME,
    tile: { x: facedX, y: facedY, z },
    itemId,
  });
  message(ctx, `Setting trap…`);
  return true;
}

export function finishPlaceTrap(ctx: SimContext, h: Human, tile: { x: number; y: number; z: number }, itemId: string): void {
  removeItem(h.inventory.items, itemId, 1);
  ctx.state.traps ??= [];

  let kind: TrapKind = 'SPIKES';
  let usesLeft = 30;
  if (itemId === 'TrapTripwire') { kind = 'TRIPWIRE'; usesLeft = 1; }
  else if (itemId === 'TrapSpikes') { kind = 'SPIKES'; usesLeft = 30; }
  else if (itemId === 'TrapBear') { kind = 'BEAR'; usesLeft = 1; }
  else if (itemId === 'TrapLurePost') { kind = 'LURE_POST'; usesLeft = 100; }

  const trap: TrapState = {
    id: allocId(ctx.state),
    kind,
    x: tile.x,
    y: tile.y,
    z: tile.z,
    armed: true,
    usesLeft,
    timer: 0,
    pulseTimer: 0,
  };
  ctx.state.traps.push(trap);

  if (h === ctx.state.player) {
    grantXp(ctx.state.player.skills, 'Trapping', XP_AWARDS.TRAP_DISMANTLE_OR_SET);
    message(ctx, `Trap set.`, 'good');
  }
}

export function rewindLurePost(ctx: SimContext, trap: TrapState): void {
  if (trap.kind !== 'LURE_POST') return;
  trap.timer = 12; // 12 seconds alarm
  trap.pulseTimer = 0;
  message(ctx, 'Alarm clock wound up.', 'good');
}

export function updateTraps(ctx: SimContext, dtSim: number): void {
  const s = ctx.state;
  if (!s.traps || s.traps.length === 0) return;

  for (let i = s.traps.length - 1; i >= 0; i--) {
    const t = s.traps[i]!;

    // Lure post ticking/ringing
    if (t.kind === 'LURE_POST' && (t.timer ?? 0) > 0) {
      t.timer = (t.timer ?? 0) - dtSim;
      t.pulseTimer = (t.pulseTimer ?? 0) - dtSim;
      if (t.pulseTimer <= 0) {
        emitSound(ctx, { x: t.x + 0.5, y: t.y + 0.5, z: t.z }, 'ALARM', t.id, 30);
        t.pulseTimer = 1.0;
      }
    }

    // Check zombies on trap tile
    for (const z of s.zombies) {
      if (z.actor.dead || viewLevel(z.actor) !== t.z) continue;
      if (Math.abs(z.actor.pos.x - (t.x + 0.5)) < 0.6 && Math.abs(z.actor.pos.y - (t.y + 0.5)) < 0.6) {
        triggerTrapOnZombie(ctx, t, z, dtSim);
      }
    }

    // Check humans on trap tile
    if (!s.player.actor.dead && viewLevel(s.player.actor) === t.z) {
      if (Math.abs(s.player.actor.pos.x - (t.x + 0.5)) < 0.6 && Math.abs(s.player.actor.pos.y - (t.y + 0.5)) < 0.6) {
        triggerTrapOnHuman(ctx, t, s.player, false, dtSim);
      }
    }
    for (const n of s.npcs) {
      if (n.actor.dead || viewLevel(n.actor) !== t.z) continue;
      if (Math.abs(n.actor.pos.x - (t.x + 0.5)) < 0.6 && Math.abs(n.actor.pos.y - (t.y + 0.5)) < 0.6) {
        triggerTrapOnHuman(ctx, t, n, n.companion, dtSim);
      }
    }

    if (t.usesLeft <= 0 && t.kind !== 'LURE_POST') {
      s.traps.splice(i, 1);
    }
  }
}

function triggerTrapOnZombie(ctx: SimContext, t: TrapState, z: ZombieState, dtSim: number): void {
  if (t.kind === 'TRIPWIRE' && t.armed) {
    t.armed = false;
    t.usesLeft = 0;
    emitSound(ctx, { x: t.x + 0.5, y: t.y + 0.5, z: t.z }, 'ALARM', t.id, 25);
    message(ctx, 'Tripwire triggered!', 'warn');
  } else if (t.kind === 'SPIKES' && t.usesLeft > 0) {
    z.actor.vel.x *= 0.4;
    z.actor.vel.y *= 0.4;
    damageZombie(ctx, z, 1.5 * dtSim, -1, 0);
    t.usesLeft -= dtSim;
  } else if (t.kind === 'BEAR' && t.armed) {
    t.armed = false;
    t.usesLeft = 0;
    z.actor.proneTimer = 6.0;
    damageZombie(ctx, z, 3.0, -1, 1.0);
    emitSound(ctx, { x: t.x + 0.5, y: t.y + 0.5, z: t.z }, 'BASH', t.id, 15);
  }
}

function triggerTrapOnHuman(ctx: SimContext, t: TrapState, h: Human, isCompanion: boolean, dtSim: number): void {
  if (t.kind === 'TRIPWIRE' && t.armed && !isCompanion && h !== ctx.state.player) {
    // Only non-companions trigger tripwire
    t.armed = false;
    t.usesLeft = 0;
    emitSound(ctx, { x: t.x + 0.5, y: t.y + 0.5, z: t.z }, 'ALARM', t.id, 25);
  } else if (t.kind === 'SPIKES' && t.usesLeft > 0) {
    h.actor.vel.x *= 0.4;
    h.actor.vel.y *= 0.4;
    h.body.health = Math.max(0, h.body.health - 1.5 * dtSim);
    t.usesLeft -= dtSim;
  } else if (t.kind === 'BEAR' && t.armed) {
    t.armed = false;
    t.usesLeft = 0;
    inflictWound(h.body, BodyRegionId.FootLeft, 'FRACTURE', ctx.state.rng);
    emitSound(ctx, { x: t.x + 0.5, y: t.y + 0.5, z: t.z }, 'BASH', t.id, 15);
    if (h === ctx.state.player) message(ctx, 'Stepped in a bear trap! Your foot is fractured.', 'danger');
  }
}
