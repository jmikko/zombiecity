import type { Vec3 } from '../../core/types';
import { BodyRegionId } from '../../core/types';
import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, Human } from '../game_state';
import { ITEMS } from '../../data/items_registry';
import { furnitureDef } from '../../data/furniture_registry';
import { FloorMat } from '../../data/materials';
import { mainsWater, barrelWater, drawBarrel, tileKey, outdoorTemperature } from '../world/environment';
import { canCook, tankReserve } from './utilities';
import { addItem, countOf, takeItem, type ItemStack } from './inventory';
import { consumeFood } from './survival_vitals';
import { inflictWound } from './body_health';
import { startAction } from './actions';
import { viewLevel } from './actor';
import { noteMeal } from './body_condition_update';

/** Spoilage, can openers, cooking on stoves and refilling bottles. */

export type Freshness = 'FRESH' | 'STALE' | 'ROTTEN';
export const COOK_TIME = 5;
export const BLADE_OPENERS = ['KitchenKnife', 'Machete', 'Screwdriver'];

/** Freshness of a perishable stack at game time `now` (null = never spoils). */
export function freshness(stack: ItemStack, now: number): Freshness | null {
  const p = ITEMS.get(stack.itemId)?.perishable;
  if (!p) return null;
  const hours = (now - (stack.bornAt ?? 0)) / 3600;
  return hours < p.freshHours ? 'FRESH' : hours < p.rotHours ? 'STALE' : 'ROTTEN';
}

/** Furniture of a given key within reach of the human, on its floor. */
export function nearFurniture(state: GameState, h: Human, key: string, reach = 2.2): Vec3 | null {
  const a = h.actor;
  const z = viewLevel(a);
  for (let y = Math.floor(a.pos.y) - 2; y <= Math.floor(a.pos.y) + 2; y++) {
    for (let x = Math.floor(a.pos.x) - 2; x <= Math.floor(a.pos.x) + 2; x++) {
      if (furnitureDef(state.world.get('furnitureId', x, y, z))?.key !== key) continue;
      if (Math.hypot(x + 0.5 - a.pos.x, y + 0.5 - a.pos.y) <= reach) return { x, y, z };
    }
  }
  return null;
}

/** Eat or drink one unit. Handles cans, spoilage, raw meat and empty bottles. */
export function eatItem(ctx: SimContext, h: Human, itemId: string): boolean {
  const def = ITEMS.get(itemId);
  const items = h.inventory.items;
  if (!def?.food || countOf(items, itemId) < 1) return false;
  if (def.needsOpener && !items.some((s) => ITEMS.get(s.itemId)?.opener)) {
    const blade = BLADE_OPENERS.find((b) => countOf(items, b) > 0);
    if (!blade) { message(ctx, 'You need a can opener (or a knife / screwdriver).', 'warn'); return false; }
    if (ctx.state.rng.chance(0.3)) {
      inflictWound(h.body, BodyRegionId.HandLeft, 'LACERATION', ctx.state.rng);
      message(ctx, 'The blade slips while prying the can — you cut your hand!', 'danger');
    }
  }
  const piece = (takeItem(items, itemId, 1) as ItemStack[])[0] as ItemStack;
  const fresh = freshness(piece, ctx.state.clock.totalSeconds);
  const mult = fresh === 'STALE' ? 0.6 : fresh === 'ROTTEN' ? 0.3 : 1;
  consumeFood(h.vitals, { hunger: def.food.hunger * mult, thirst: def.food.thirst * mult });
  noteMeal(ctx, h, def, fresh, mult);
  let sick = 0;
  if (fresh === 'ROTTEN') sick = 45;
  else if (fresh === 'STALE' && ctx.state.rng.chance(0.15)) sick = 20;
  if (def.cookInto && ctx.state.rng.chance(0.5)) sick = Math.max(sick, 40);   // raw meat
  h.vitals.sickness = Math.min(100, h.vitals.sickness + sick);
  if (def.emptyInto) addItem(items, def.emptyInto, 1);
  if (def.stressRelief) h.vitals.stress = Math.max(0, (h.vitals.stress ?? 0) - def.stressRelief);
  if (def.boredomRelief) h.vitals.boredom = Math.max(0, (h.vitals.boredom ?? 0) - def.boredomRelief);
  if (h === ctx.state.player) {
    const what = def.name.toLowerCase();
    if (sick > 0) message(ctx, `The ${what} was bad. Your stomach turns.`, 'warn');
    else message(ctx, `You ${def.category === 'DRINK' ? 'drink' : 'eat'} the ${what}${fresh === 'STALE' ? ' (stale)' : ''}.`, 'good');
  }
  return true;
}

export function startCook(ctx: SimContext, h: Human, itemId: string): boolean {
  const def = ITEMS.get(itemId);
  if (!def?.cookInto || countOf(h.inventory.items, itemId) < 1) return false;
  if (!canCook(ctx.state, h)) { message(ctx, 'You need a working stove (with power) or a lit campfire.', 'warn'); return false; }
  startAction(h, { kind: 'COOK', duration: COOK_TIME, itemId });
  return true;
}

export function finishCook(ctx: SimContext, h: Human, itemId: string): void {
  const def = ITEMS.get(itemId);
  if (!def?.cookInto || !takeItem(h.inventory.items, itemId, 1)) return;
  addItem(h.inventory.items, def.cookInto, 1, ctx.state.clock.totalSeconds);
  if (h === ctx.state.player) message(ctx, `You cook the ${def.name.toLowerCase()}.`, 'good');
}

import { isPlumbedSink, findBarrelAbove } from './plumbing';

export type WaterSource = 'TAP' | 'NATURAL' | 'BARREL' | 'PLUMBED_SINK';

/** Where the human could fill bottles right now: a plumbed sink, toilet tank, rain barrel or open water. */
export function waterSource(state: GameState, h: Human): WaterSource | null {
  const a = h.actor;
  const z = viewLevel(a);
  // While the mains run any kitchen tap works; a plumbed sink falls back to its barrel only after the shut-off.
  const mains = mainsWater(state.env, state.clock.totalSeconds);
  if (mains && (nearFurniture(state, h, 'SINK') || nearFurniture(state, h, 'SINK_PLUMBED'))) return 'TAP';
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const sx = Math.floor(a.pos.x) + dx;
      const sy = Math.floor(a.pos.y) + dy;
      if (isPlumbedSink(state, sx, sy, z)) {
        const barrel = findBarrelAbove(state, sx, sy, z);
        if (barrel && barrelWater(state.env, tileKey(barrel.x, barrel.y, barrel.z)) >= 1) return 'PLUMBED_SINK';
      }
    }
  }
  const toilet = nearFurniture(state, h, 'TOILET');
  if (toilet && (mains || tankReserve(state, toilet.x, toilet.y, toilet.z) > 0)) return 'TAP';
  const barrel = nearFurniture(state, h, 'RAIN_BARREL');
  if (barrel && barrelWater(state.env, tileKey(barrel.x, barrel.y, barrel.z)) >= 1) return 'BARREL';
  if (viewLevel(a) !== 0) return null;
  for (let y = Math.floor(a.pos.y) - 2; y <= Math.floor(a.pos.y) + 2; y++) {
    for (let x = Math.floor(a.pos.x) - 2; x <= Math.floor(a.pos.x) + 2; x++) {
      if (state.world.get('floorId', x, y, 0) !== FloorMat.WATER) continue;
      if (outdoorTemperature(state.env, state.clock) <= 0) continue;
      if (Math.hypot(x + 0.5 - a.pos.x, y + 0.5 - a.pos.y) <= 1.9) return 'NATURAL';
    }
  }
  return null;
}

/** Refill every Empty Bottle: clean from a tap, plumbed sink or toilet tank, tainted from barrels, rivers and lakes. */
export function fillBottles(ctx: SimContext, h: Human): boolean {
  let n = countOf(h.inventory.items, 'EmptyBottle');
  if (n === 0) return false;
  const src = waterSource(ctx.state, h);
  if (!src) { message(ctx, 'Find a running tap, a plumbed sink, a toilet tank, a rain barrel with water, or open water to fill bottles.', 'warn'); return false; }
  const s = ctx.state;
  if (src === 'PLUMBED_SINK') {
    const a = h.actor;
    const z = viewLevel(a);
    let b: Vec3 | null = null;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const sx = Math.floor(a.pos.x) + dx;
        const sy = Math.floor(a.pos.y) + dy;
        if (isPlumbedSink(s, sx, sy, z)) { b = findBarrelAbove(s, sx, sy, z); if (b) break; }
      }
      if (b) break;
    }
    if (b) n = drawBarrel(s.env, tileKey(b.x, b.y, b.z), n);
  }
  if (src === 'TAP' && !mainsWater(s.env, s.clock.totalSeconds)) {
    const t = nearFurniture(s, h, 'TOILET') as Vec3;
    n = Math.min(n, tankReserve(s, t.x, t.y, t.z));
    s.env.tanks[tileKey(t.x, t.y, t.z)] = (s.env.tanks[tileKey(t.x, t.y, t.z)] ?? 0) + n;
  }
  if (src === 'BARREL') {
    const b = nearFurniture(s, h, 'RAIN_BARREL') as Vec3;
    n = drawBarrel(s.env, tileKey(b.x, b.y, b.z), n);
  }
  if (n <= 0) return false;
  takeItem(h.inventory.items, 'EmptyBottle', n);
  const isClean = src === 'TAP' || src === 'PLUMBED_SINK';
  addItem(h.inventory.items, isClean ? 'WaterBottle' : 'TaintedWater', n);
  const where = src === 'PLUMBED_SINK' ? 'the plumbed sink' : src === 'TAP' ? (mainsWater(s.env, s.clock.totalSeconds) ? 'the tap' : 'the toilet tank') : src === 'BARREL' ? 'the rain barrel' : 'the water';
  const note = src === 'PLUMBED_SINK' ? ' The sink filters the rainwater: safe to drink.' : isClean ? '' : ' It is untreated: boil it before drinking.';
  message(ctx, `You fill ${n} bottle${n > 1 ? 's' : ''} from ${where}.${note}`, isClean ? 'good' : 'info');
  return true;
}

/** F at a rain barrel: fill every Empty Bottle from that barrel. Rainwater is untreated (Tainted Water). */
export function fillFromBarrel(ctx: SimContext, h: Human, b: Vec3): boolean {
  const want = countOf(h.inventory.items, 'EmptyBottle');
  if (want === 0) { message(ctx, 'You have no Empty Bottles to fill.', 'warn'); return false; }
  const n = drawBarrel(ctx.state.env, tileKey(b.x, b.y, b.z), want);
  if (n <= 0) { message(ctx, 'The rain barrel is empty. It refills when it rains.', 'warn'); return false; }
  takeItem(h.inventory.items, 'EmptyBottle', n);
  addItem(h.inventory.items, 'TaintedWater', n);
  message(ctx, `You fill ${n} bottle${n > 1 ? 's' : ''} with rainwater. It is untreated: boil it before drinking (or plumb a sink below the barrel for filtered water).`, 'info');
  return true;
}
