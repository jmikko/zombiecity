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
import { ITEMS } from '../../data/items_registry';
import { eatItem } from '../entities/food';

export const GUARD_RADIUS = 6;
export const WATCH_RADIUS = 12;
export const COMPANION_CARRY_BONUS = 15;
export const MORALE_LEAVE_THRESHOLD = 20;

export function hasCarryCompanion(state: GameState): boolean {
  return state.npcs.some((n) => n.companion && !n.actor.dead && n.order === 'CARRY');
}

/** The player-built crate (or else any container) nearest the player, within 12 tiles. */
function nearestCrate(state: GameState): GameState['containers'][number] | undefined {
  const p = state.player.actor;
  const near = state.containers.filter((c) => c.z === p.level && dist(p.pos.x, p.pos.y, c.x + 0.5, c.y + 0.5) <= 12)
    .sort((a, b) => Number(b.name === 'Crate') - Number(a.name === 'Crate') || dist(p.pos.x, p.pos.y, a.x, a.y) - dist(p.pos.x, p.pos.y, b.x, b.y));
  return near[0];
}

export function setCompanionOrder(
  ctx: SimContext,
  n: NpcState,
  order: CompanionOrder,
  targetTile?: Vec3,
  targetCrateId?: number,
): void {
  if (order === 'LOOT_BUILDING') {
    const crate = targetCrateId !== undefined ? ctx.state.containers.find((c) => c.id === targetCrateId) : nearestCrate(ctx.state);
    if (!crate) { message(ctx, `${n.name}: "Stash it where? Build a crate first (Inventory → Build crate)."`, 'warn'); return; }
    n.targetCrateId = crate.id;
  }
  n.order = order;
  if (order === 'GUARD_AREA') {
    const p = ctx.state.player.actor;
    n.guardPoint = targetTile ? { ...targetTile } : { x: p.pos.x, y: p.pos.y, z: p.level };
    message(ctx, `${n.name}: "Guarding this spot. I'll fight anything within ${GUARD_RADIUS} tiles."`);
  } else if (order === 'LOOT_BUILDING') {
    message(ctx, `${n.name}: "Taking everything I carry to the crate."`);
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

  // Companions eat and drink from their own pack (hand them supplies with Swap items).
  if (n.vitals.hunger > 50) companionMeal(ctx, n, 'hunger');
  if (n.vitals.thirst > 50) companionMeal(ctx, n, 'thirst');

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

/** Eat (or drink) the most filling ready-to-eat item in the companion's pack; no cans, raw or tainted food. */
function companionMeal(ctx: SimContext, n: NpcState, need: 'hunger' | 'thirst'): void {
  let best: string | null = null;
  let gain = 0;
  for (const st of n.inventory.items) {
    const d = ITEMS.get(st.itemId);
    if (!d?.food || d.needsOpener || d.cookInto || st.itemId === 'TaintedWater') continue;
    const g = -d.food[need];
    if (g > gain) { gain = g; best = st.itemId; }
  }
  if (best && eatItem(ctx, n, best) && n.vitals[need] > 60) message(ctx, `${n.name} is still ${need === 'hunger' ? 'hungry' : 'thirsty'}: give them more ${need === 'hunger' ? 'food' : 'water'}.`, 'warn');
  else if (!best && ctx.state.tick % 3600 === 0) message(ctx, `${n.name}: "I'm ${need === 'hunger' ? 'starving' : 'parched'}. Give me some ${need === 'hunger' ? 'food' : 'water'}!"`, 'warn');
}

