import type { Edge, EdgeRef, Vec2 } from '../../core/types';
import { clamp } from '../../core/vec';
import { isVaultableWall } from '../../data/materials';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { Human, PlayerState } from '../game_state';
import { isProne, viewLevel } from './actor';
import { canSprint } from './body_health';
import { spendEndurance } from './survival_vitals';
import type { WorldGrid } from '../world/chunk_manager';
import { barricadeHp, edgeStructure, tileWalkable } from '../world/tile_flags';

export const VAULT_BASE_TIME = 0.35;
export const VAULT_SLOW_TIME = 0.55;
export const VAULT_ENDURANCE_COST = 5;
export const VAULT_REACH = 1.35;

export interface VaultTarget {
  edge: EdgeRef;
  landingPos: Vec2;
  facingDir: Vec2;
  score: number;
}

/** Check if an edge has an unbarricaded waist-high fence or railing. */
export function isVaultableEdge(world: WorldGrid, x: number, y: number, z: number, edge: Edge): boolean {
  if (edgeStructure(world, x, y, z, edge) !== 'WALL') return false;
  if (barricadeHp(world, x, y, z, edge) > 0) return false;
  const mat = world.get(edge === 'N' ? 'northId' : 'westId', x, y, z);
  return isVaultableWall(mat);
}

/**
 * Find the best low fence in reach to jump over, preferring what the actor faces.
 */
export function findVaultTarget(
  world: WorldGrid, x: number, y: number, z: number, facingX: number, facingY: number, reach = VAULT_REACH,
): VaultTarget | null {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  let best: VaultTarget | null = null;

  for (let yy = ty - 1; yy <= ty + 1; yy++) {
    for (let xx = tx - 1; xx <= tx + 1; xx++) {
      for (const edge of ['N', 'W'] as const) {
        if (!isVaultableEdge(world, xx, yy, z, edge)) continue;

        let dist: number;
        let facingDot: number;
        let landingPos: Vec2;
        let facingDir: Vec2;

        if (edge === 'N') {
          const cx = clamp(x, xx, xx + 1);
          dist = Math.hypot(x - cx, y - yy);
          if (dist > reach) continue;

          if (y >= yy) {
            facingDot = -facingY;
            facingDir = { x: 0, y: -1 };
            landingPos = { x: clamp(x, xx + 0.25, xx + 0.75), y: yy - 0.5 };
          } else {
            facingDot = facingY;
            facingDir = { x: 0, y: 1 };
            landingPos = { x: clamp(x, xx + 0.25, xx + 0.75), y: yy + 0.5 };
          }
        } else {
          const cy = clamp(y, yy, yy + 1);
          dist = Math.hypot(x - xx, y - cy);
          if (dist > reach) continue;

          if (x >= xx) {
            facingDot = -facingX;
            facingDir = { x: -1, y: 0 };
            landingPos = { x: xx - 0.5, y: clamp(y, yy + 0.25, yy + 0.75) };
          } else {
            facingDot = facingX;
            facingDir = { x: 1, y: 0 };
            landingPos = { x: xx + 0.5, y: clamp(y, yy + 0.25, yy + 0.75) };
          }
        }

        if (facingDot < 0.15) continue;

        const toTileX = Math.floor(landingPos.x);
        const toTileY = Math.floor(landingPos.y);
        if (!world.inBounds(toTileX, toTileY, z)) continue;
        if (!tileWalkable(world, toTileX, toTileY, z)) continue;

        const score = dist - Math.max(0, facingDot) * 0.4;
        if (!best || score < best.score) {
          best = { edge: { x: xx, y: yy, z, edge }, landingPos, facingDir, score };
        }
      }
    }
  }

  return best;
}

export function canVault(h: Human): { ok: boolean; reason?: string } {
  if (h.actor.dead || isProne(h.actor)) return { ok: false };
  if (h.action) return { ok: false };
  if ('carrying' in h && (h as PlayerState).carrying !== null) {
    return { ok: false, reason: 'You cannot jump a fence while carrying furniture.' };
  }
  if (!canSprint(h.body)) {
    return { ok: false, reason: 'Your broken leg prevents you from jumping the fence.' };
  }
  if (h.vitals.endurance < 4) {
    return { ok: false, reason: 'Too exhausted to jump the fence.' };
  }
  return { ok: true };
}

export function startVault(ctx: SimContext, h: Human, target: VaultTarget): boolean {
  const check = canVault(h);
  if (!check.ok) {
    if (check.reason && h === ctx.state.player) message(ctx, check.reason, 'warn');
    return false;
  }

  spendEndurance(h.vitals, VAULT_ENDURANCE_COST);
  const time = h.vitals.endurance < 10 ? VAULT_SLOW_TIME : VAULT_BASE_TIME;

  h.actor.facing = { ...target.facingDir };
  h.action = {
    kind: 'VAULT',
    elapsed: 0,
    duration: time,
    soundTimer: 0,
    edge: target.edge,
    vault: {
      from: { x: h.actor.pos.x, y: h.actor.pos.y },
      to: { x: target.landingPos.x, y: target.landingPos.y },
    },
  };

  emitSound(ctx, h.actor.pos, 'WALK_STEP', h.actor.id, 4);
  return true;
}

export function tryVaultFence(ctx: SimContext, h: Human): boolean {
  const a = h.actor;
  const target = findVaultTarget(ctx.state.world, a.pos.x, a.pos.y, viewLevel(a), a.facing.x, a.facing.y);
  if (!target) return false;
  return startVault(ctx, h, target);
}
