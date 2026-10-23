import type { Vec3 } from '../../core/types';
import type { SimContext } from '../context';
import { message } from '../context';
import type { CompanionOrder, GameState, NpcState } from '../game_state';
import { dist } from '../../core/vec';
import { lineOfSight } from '../world/raycast';
import { viewLevel } from '../entities/actor';
import { wake } from '../entities/rest_and_light';
import { isBleeding } from '../entities/body_health';
import { transferItem } from '../entities/inventory';

export const GUARD_RADIUS = 6;
export const WATCH_RADIUS = 12;
export const COMPANION_CARRY_BONUS = 15;
export const MORALE_LEAVE_THRESHOLD = 20;

export function hasCarryCompanion(state: GameState): boolean {
  return state.npcs.some((n) => n.companion && !n.actor.dead && n.order === 'CARRY');
}

export function setCompanionOrder(
  ctx: SimContext,
  n: NpcState,
  order: CompanionOrder,
  targetTile?: Vec3,
  targetCrateId?: number,
): void {
  n.order = order;
  if (order === 'GUARD_AREA') {
    n.guardPoint = targetTile ? { ...targetTile } : { ...n.actor.pos, z: n.actor.level };
    message(ctx, `${n.name}: "Guarding this area (radius ${GUARD_RADIUS})."`);
  } else if (order === 'LOOT_BUILDING') {
    n.targetCrateId = targetCrateId;
    message(ctx, `${n.name}: "Looting nearby containers into the crate."`);
  } else if (order === 'WATCH') {
    message(ctx, `${n.name}: "I'll keep watch while you sleep."`);
  } else if (order === 'CARRY') {
    message(ctx, `${n.name}: "I'll carry the heavy packs (+15 carry capacity)."`);
  } else if (order === 'STAY') {
    n.home = { x: n.actor.pos.x, y: n.actor.pos.y, z: n.actor.level };
    message(ctx, `${n.name}: "Holding position here."`);
  } else {
    message(ctx, `${n.name}: "Right behind you."`);
  }
}

export function updateCompanion(
  ctx: SimContext,
  n: NpcState,
  _dtSim: number,
  dtGame: number,
): void {
  if (!n.companion || n.actor.dead) return;

  // Morale simulation
  n.morale ??= 80;
  if (n.vitals.hunger > 60 || n.vitals.thirst > 60) {
    n.morale = Math.max(0, n.morale - 0.05 * (dtGame / 60));
  }
  if (isBleeding(n.body)) {
    n.morale = Math.max(0, n.morale - 0.1 * (dtGame / 60));
  }

  // Morale threshold check
  if (n.morale < MORALE_LEAVE_THRESHOLD) {
    n.companion = false;
    n.order = 'STAY';
    n.hostile = false;
    message(ctx, `${n.name}: "I can't take this anymore. I'm leaving."`, 'danger');
    return;
  }

  // WATCH order: alert sleeping player if zombies approach
  if (n.order === 'WATCH') {
    const player = ctx.state.player;
    if (player.sleeping) {
      const z = viewLevel(n.actor);
      for (const zm of ctx.state.zombies) {
        if (zm.actor.dead || viewLevel(zm.actor) !== z) continue;
        const d = dist(n.actor.pos.x, n.actor.pos.y, zm.actor.pos.x, zm.actor.pos.y);
        if (d <= WATCH_RADIUS && lineOfSight(ctx.state.world, n.actor.pos.x, n.actor.pos.y, zm.actor.pos.x, zm.actor.pos.y, z)) {
          wake(ctx, player, 'Zombies approaching!');
          message(ctx, `${n.name} shakes you awake! "Zombies incoming!"`, 'danger');
          break;
        }
      }
    }
  }

  // LOOT_BUILDING order: transfer items to target crate if adjacent
  if (n.order === 'LOOT_BUILDING' && n.targetCrateId !== undefined) {
    const crate = ctx.state.containers.find((c) => c.id === n.targetCrateId);
    if (crate && dist(n.actor.pos.x, n.actor.pos.y, crate.x, crate.y) <= 2.5) {
      for (const item of [...n.inventory.items]) {
        transferItem(n.inventory.items, crate.items, item.itemId, item.count);
      }
    }
  }
}
