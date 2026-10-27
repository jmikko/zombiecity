import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, Human } from '../game_state';
import type { Container } from './inventory';
import { countOf, removeItem, addItem } from './inventory';
import { ITEMS } from '../../data/items_registry';
import { furnitureByKey, furnitureDef } from '../../data/furniture_registry';
import { placeFurniture, removeFurniture } from '../world/world_builder';
import { tileWalkable } from '../world/tile_flags';
import { TileFlags } from '../../core/types';
import { viewLevel } from './actor';
import {
  CAMPFIRE_BURN, isPowered, tileKey, barrelWater, gridPowered, GENERATOR_RADIUS, campfireNear, type GeneratorState,
} from '../world/environment';
import { fillFromBarrel, nearFurniture } from './food';
import { sinkLabel, useSink } from './plumbing';
import { carriedSeed, cropLabel, sowCrop, useCrop, SEED_ITEM } from './farming';
import { FloorMat } from '../../data/materials';

/** Generators, campfires, rain barrels, the radio console and refrigerated food. */

export const GASOLINE_FUEL = 50;
const COLD_FACTOR: Record<string, number> = { FRIDGE: 0.25, FREEZER: 0.05 };

/** Tile directly in front of the human (where things get set down). */
export function frontTile(h: Human): { x: number; y: number; z: number } {
  const a = h.actor;
  return { x: Math.floor(a.pos.x + a.facing.x * 0.9), y: Math.floor(a.pos.y + a.facing.y * 0.9), z: viewLevel(a) };
}

export function freeTile(state: GameState, x: number, y: number, z: number): boolean {
  return tileWalkable(state.world, x, y, z) && state.world.get('furnitureId', x, y, z) === 0 &&
    !state.world.has(x, y, z, TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN);
}

export function generatorAt(state: GameState, x: number, y: number, z: number): GeneratorState | undefined {
  return state.env.generators.find((g) => g.x === x && g.y === y && g.z === z);
}

/** Use (inventory): set the carried generator down on the tile in front. */
export function placeGenerator(ctx: SimContext, h: Human, at?: { x: number; y: number; z: number }): boolean {
  const t = at ?? frontTile(h);
  if (!freeTile(ctx.state, t.x, t.y, t.z)) { message(ctx, 'Pick a free spot on the floor to set the generator down.', 'warn'); return false; }
  if (!removeItem(h.inventory.items, 'Generator', 1)) return false;
  placeFurniture(ctx.state.world, t.x, t.y, t.z, furnitureByKey('GENERATOR').id);
  ctx.state.env.generators.push({ ...t, fuel: 0, on: false, noise: 0 });
  ctx.bus.emit('FURNITURE_CHANGED', { ...t, kind: 'PLACED' });
  message(ctx, 'You set the generator down. Fuel it with gasoline, then switch it on (E).', 'info');
  return true;
}

/** Craft: two planks and a lighter make a campfire on the outdoor tile in front. */
export function buildCampfire(ctx: SimContext, h: Human, at?: { x: number; y: number; z: number }): boolean {
  const t = at ?? frontTile(h);
  const s = ctx.state;
  if (countOf(h.inventory.items, 'Lighter') < 1 || countOf(h.inventory.items, 'WoodenPlank') < 2) { message(ctx, 'A campfire needs 2 planks and a lighter.', 'warn'); return false; }
  if (t.z !== 0 || s.world.has(t.x, t.y, 0, TileFlags.INTERIOR_TILE) || !freeTile(s, t.x, t.y, 0)) { message(ctx, 'Pick a free spot outdoors to build a fire.', 'warn'); return false; }
  removeItem(h.inventory.items, 'WoodenPlank', 2);
  placeFurniture(s.world, t.x, t.y, 0, furnitureByKey('CAMPFIRE').id);
  s.env.campfires.push({ x: t.x, y: t.y, z: 0, remaining: CAMPFIRE_BURN });
  ctx.bus.emit('FURNITURE_CHANGED', { ...t, kind: 'BUILT' });
  message(ctx, 'The fire crackles to life. Warm yourself, dry off, cook.', 'good');
  return true;
}

/** Can the human cook here (powered stove or a lit campfire in reach)? */
export function canCook(state: GameState, h: Human): boolean {
  const stove = nearFurniture(state, h, 'STOVE');
  if (stove && isPowered(state, stove.x + 0.5, stove.y + 0.5, stove.z)) return true;
  return campfireNear(state, h.actor.pos.x, h.actor.pos.y, viewLevel(h.actor), 2.2);
}

export interface FurnitureUse { label: string; key: string; tile: { x: number; y: number; z: number }; }

/** E-label for interactive furniture at a tile (null if nothing to do). */
export function furnitureUse(state: GameState, h: Human, x: number, y: number, z: number): FurnitureUse | null {
  const key = furnitureDef(state.world.get('furnitureId', x, y, z))?.key;
  const tile = { x, y, z };
  if (!key && h === state.player) {
    const crop = state.crops?.find((c) => c.x === x && c.y === y && c.z === z);
    if (crop) return { key: 'CROP', tile, label: cropLabel(state, state.player, crop) };
    if (state.world.get('floorId', x, y, z) === FloorMat.PLOWED) {
      const seed = carriedSeed(state.player);
      return { key: 'SOIL', tile, label: seed ? `Sow ${seed.toLowerCase()} seeds here (${countOf(h.inventory.items, SEED_ITEM[seed])} left, one per tile)` : 'Tilled soil (bring seeds: one seed packet plants this tile)' };
    }
  }
  if (key === 'GENERATOR') {
    const g = generatorAt(state, x, y, z);
    const fuel = Math.round(g?.fuel ?? 0);
    if (g && g.fuel < 90 && countOf(h.inventory.items, 'Gasoline') > 0) return { key, tile, label: `Refuel generator (${fuel}%)` };
    if (g && g.fuel > 0) return { key, tile, label: `${g.on ? 'Stop' : 'Start'} generator (${fuel}%)` };
    return { key, tile, label: 'Pick up generator (no fuel)' };
  }
  if (key === 'CAMPFIRE') {
    const lit = state.env.campfires.some((c) => c.x === x && c.y === y && c.z === z);
    return lit ? null : { key, tile, label: 'Light the campfire (plank + lighter)' };
  }
  if (key === 'RAIN_BARREL') {
    const k = tileKey(x, y, z);
    const water = Math.floor(barrelWater(state.env, k));
    const note = state.env.barrels[k]?.dry ? '; no rain reaches it here' : '';
    const bottles = countOf(h.inventory.items, 'EmptyBottle');
    if (water >= 1 && bottles > 0) return { key, tile, label: `Fill ${Math.min(water, bottles)} empty bottle${Math.min(water, bottles) > 1 ? 's' : ''} from the rain barrel (untreated rainwater: boil before drinking${note})` };
    return { key, tile, label: `Rain barrel (${water >= 1 ? `${water} bottles of untreated rainwater; bring empty bottles` : 'empty until it rains'}${note})` };
  }
  if (key === 'RADIO_CONSOLE') return { key, tile, label: 'Use the radio console' };
  if (key === 'SINK' || key === 'SINK_PLUMBED') return { key, tile, label: sinkLabel(state, h, x, y, z) };
  return null;
}

export function useFurniture(ctx: SimContext, h: Human, u: FurnitureUse): void {
  const s = ctx.state;
  const { x, y, z } = u.tile;
  if (u.key === 'GENERATOR') {
    const g = generatorAt(s, x, y, z) ?? (() => { const n = { x, y, z, fuel: 0, on: false, noise: 0 }; s.env.generators.push(n); return n; })();
    if (g.fuel < 90 && removeItem(h.inventory.items, 'Gasoline', 1)) {
      g.fuel = Math.min(100, g.fuel + GASOLINE_FUEL);
      message(ctx, `You pour in the gasoline. Fuel ${Math.round(g.fuel)}%.`, 'info');
    } else if (g.fuel > 0) {
      g.on = !g.on;
      g.noise = 0;
      if (g.on) emitSound(ctx, { x: x + 0.5, y: y + 0.5, z }, 'GENERATOR', h.actor.id);
      message(ctx, g.on ? `The generator roars to life — everything within ${GENERATOR_RADIUS} tiles has power. It is loud.` : 'You switch the generator off.', g.on ? 'good' : 'info');
    } else {
      removeFurniture(s.world, x, y, z);
      s.env.generators = s.env.generators.filter((it) => it !== g);
      addItem(h.inventory.items, 'Generator', 1);
      message(ctx, 'You pick up the generator. It is heavy.', 'info');
    }
    ctx.bus.emit('FURNITURE_CHANGED', { x, y, z, kind: 'PLACED' });
    return;
  }
  if (u.key === 'CAMPFIRE') {
    if (countOf(h.inventory.items, 'Lighter') < 1 || !removeItem(h.inventory.items, 'WoodenPlank', 1)) { message(ctx, 'You need a lighter and a plank of firewood.', 'warn'); return; }
    s.env.campfires.push({ x, y, z, remaining: CAMPFIRE_BURN });
    message(ctx, 'The campfire catches.', 'good');
    return;
  }
  if (u.key === 'CROP' || u.key === 'SOIL') {
    const p = s.player;
    const crop = s.crops?.find((c) => c.x === x && c.y === y && c.z === z);
    const seed = carriedSeed(p);
    if (crop) useCrop(ctx, p, crop);
    else if (seed) sowCrop(ctx, p, seed, u.tile);
    else message(ctx, 'You have no seeds. Seed packets come from hardware stores, farms and garden sheds.', 'warn');
    return;
  }
  if (u.key === 'SINK' || u.key === 'SINK_PLUMBED') {
    useSink(ctx, h, x, y, z);
    return;
  }
  if (u.key === 'RAIN_BARREL') {
    fillFromBarrel(ctx, h, u.tile);
    return;
  }
  if (u.key === 'RADIO_CONSOLE') {
    const powered = isPowered(s, x + 0.5, y + 0.5, z);
    ctx.bus.emit('RADIO_CONSOLE', { actorId: h.actor.id, x, y, z, powered });
    if (!powered) message(ctx, 'The console is dead. It needs power — a generator would do.', 'warn');
  }
}

/** Use (inventory) the emergency radio: tune in. */
export function useRadio(ctx: SimContext, h: Human): void {
  ctx.bus.emit('RADIO_LISTEN', { actorId: h.actor.id });
}

/** Age the perishables in a fridge / freezer as if they had been kept cold while powered. */
export function settleCold(state: GameState, c: Container): void {
  const key = furnitureDef(state.world.get('furnitureId', c.x, c.y, c.z))?.key ?? '';
  const factor = COLD_FACTOR[key];
  const now = state.clock.totalSeconds;
  const from = c.coldAt ?? 0;
  c.coldAt = now;
  if (factor === undefined || now <= from) return;
  const env = state.env;
  let powered = Math.max(0, (env.powerOffAt < 0 ? now : Math.min(now, env.powerOffAt)) - from);
  if (!gridPowered(env, now) && isPowered(state, c.x + 0.5, c.y + 0.5, c.z)) powered += now - Math.max(from, env.powerOffAt);
  if (powered <= 0) return;
  for (const st of c.items) if (ITEMS.get(st.itemId)?.perishable) st.bornAt = (st.bornAt ?? 0) + powered * (1 - factor);
}

/** Water left in a toilet tank: unlimited while the mains run, a small reserve after. */
export function tankReserve(state: GameState, x: number, y: number, z: number): number {
  return 2 - (state.env.tanks[tileKey(x, y, z)] ?? 0);
}

export function isGeneratorKey(fid: number): boolean {
  return furnitureDef(fid)?.key === 'GENERATOR';
}
