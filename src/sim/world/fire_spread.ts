import { TileFlags, type Edge, type EdgeRef } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound } from '../context';
import type { Fire, GameState } from '../game_state';
import { livingHumans } from '../game_state';
import type { WorldGrid } from './chunk_manager';
import { FloorMat, WallMat } from '../../data/materials';
import { burntVariant, furnitureByKey, furnitureDef, type FurnitureDef } from '../../data/furniture_registry';
import { EDGE_MASKS, edgeBetween, edgeStructure, isEdgeOpen, setEdgeStructure } from './tile_flags';
import { placeFurniture, removeFurniture } from './world_builder';
import { outdoorTemperature } from './environment';
import { killHumanIfDead } from '../combat/damage';

/**
 * Spreading fire. Grass, brush, trees, wooden houses and parked cars catch from burning
 * neighbours (rolled once per sim second on the seeded RNG), burn for their fuel's time and
 * burn out: grass scorches, building floors turn to ash (upper storeys and roofs collapse),
 * wooden walls, doors and furniture are gone, trees become charred snags, cars gutted wrecks.
 * Brick, concrete and metal stop the flames; rain and frost damp outdoor fires.
 */

export interface Fuel { burn: number; spread: number; kind: 'GRASS' | 'BRUSH' | 'TREE' | 'ROOM' | 'CAR' | 'PROP'; }

const GRASS: Fuel = { burn: 6, spread: 0.1, kind: 'GRASS' };
const FOREST: Fuel = { burn: 10, spread: 0.06, kind: 'GRASS' };
const BRUSH: Fuel = { burn: 8, spread: 0.12, kind: 'BRUSH' };
const TREE: Fuel = { burn: 18, spread: 0.08, kind: 'TREE' };
const ROOM: Fuel = { burn: 30, spread: 0.05, kind: 'ROOM' };
const CAR: Fuel = { burn: 40, spread: 0.05, kind: 'CAR' };
const PROP: Fuel = { burn: 15, spread: 0.05, kind: 'PROP' };
/** Spread rate from a fire on a tile with no fuel of its own (a Molotov puddle, a burning vehicle). */
const EMBER_SPREAD = 0.08;

/** Concurrent burning tiles; new ignitions wait while the county is this ablaze. */
export const MAX_FIRES = 500;
/** Fires spread only this close to the player (tiles), so off-screen land doesn't burn away. */
export const SPREAD_RANGE = 80;
/** After a room burns out, each neighbouring room tile of the house catches with this chance. */
const ROOM_COLLAPSE_SPREAD = 0.6;
/** Chance per sim second a burning room sets the storey above alight (more when flames climb the siding). */
const UPWARD_SPREAD = 0.06;
const CLIMB_SPREAD = 0.15;
/** Rooms under one roof share an attic: fire crosses between them over the walls this readily. */
const ATTIC_PASSAGE = 0.8;

const FLAMMABLE_WALLS: ReadonlySet<number> = new Set([WallMat.SIDING, WallMat.PLASTER, WallMat.LOG, WallMat.FENCE]);
/** Ground fire passes under these see-through fences. */
const OPEN_FENCES: ReadonlySet<number> = new Set([WallMat.CHAINLINK]);
/** Metal, stone and story-critical fixtures survive a fire (contents too). */
const FIREPROOF = new Set([
  'STOVE', 'FRIDGE', 'FREEZER', 'TOILET', 'SINK', 'SINK_PLUMBED', 'PUMP', 'BELL', 'RADIO_CONSOLE', 'RADIO_MAST',
  'GENERATOR', 'CAMPFIRE', 'RAIN_BARREL', 'SANDBAGS', 'DUMPSTER', 'GUN_LOCKER', 'BURNT_TREE',
]);
const BURNT_TREE = furnitureByKey('BURNT_TREE').id;

function burnable(d: FurnitureDef | undefined): boolean {
  return !!d && !d.fixed && !d.vehicle && !FIREPROOF.has(d.key);
}

/** What would burn on this tile, or null when nothing can. */
export function fuelOf(w: WorldGrid, x: number, y: number, z: number): Fuel | null {
  if (!w.inBounds(x, y, z)) return null;
  const f = w.flags(x, y, z);
  if (!(f & TileFlags.SOLID_FLOOR) || f & (TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN)) return null;
  const fid = w.get('furnitureId', x, y, z);
  const def = fid ? furnitureDef(fid) : undefined;
  if (def?.vehicle) return def.burntOf ? null : CAR;
  if (def?.key === 'TREE') return TREE;
  if (def?.key === 'BUSH') return BRUSH;
  const floor = w.get('floorId', x, y, z);
  if (floor === FloorMat.ASH || floor === FloorMat.SCORCHED) return burnable(def) ? PROP : null;
  if (f & TileFlags.INTERIOR_TILE) return floor === FloorMat.CONCRETE && !burnable(def) ? null : ROOM;
  if (floor === FloorMat.GRASS || floor === FloorMat.FIELD) return GRASS;
  if (floor === FloorMat.FOREST) return FOREST;
  return burnable(def) ? PROP : null;
}

/** How readily fire crosses an edge: open ground 1, wooden walls slowly, brick / concrete / metal never. */
export function edgePassage(w: WorldGrid, ref: EdgeRef): number {
  const s = edgeStructure(w, ref.x, ref.y, ref.z, ref.edge);
  if (s === 'NONE') return 1;
  const mat = w.get(ref.edge === 'N' ? 'northId' : 'westId', ref.x, ref.y, ref.z);
  if (s === 'WALL') return mat === WallMat.FENCE ? 0.8 : OPEN_FENCES.has(mat) ? 1 : FLAMMABLE_WALLS.has(mat) ? 0.35 : 0;
  if (isEdgeOpen(w, ref.x, ref.y, ref.z, ref.edge)) return 1;
  return FLAMMABLE_WALLS.has(mat) ? 0.5 : 0.3;
}

const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** Light a tile that has fuel (no-op if it is already burning or nothing would burn). */
export function igniteTile(s: GameState, x: number, y: number, z: number, burning?: Set<string>): Fire | null {
  if (s.fires.length >= MAX_FIRES) return null;
  const k = key(x, y, z);
  if (burning ? burning.has(k) : s.fires.some((f) => f.x === x && f.y === y && f.z === z)) return null;
  const fuel = fuelOf(s.world, x, y, z);
  if (!fuel) return null;
  const fire: Fire = { x, y, z, remaining: fuel.burn * (0.8 + 0.4 * s.rng.next()) };
  s.fires.push(fire);
  burning?.add(k);
  return fire;
}

/** Outdoor fires spread less in rain and on frozen ground. */
function dampness(s: GameState): number {
  const env = s.env;
  if (!env.living) return 1;
  const frozen = outdoorTemperature(env, s.clock) <= 0 ? 0.25 : 1;
  return Math.max(0, 1 - 0.85 * env.weather.rain) * frozen;
}

const NEIGHBOURS: readonly [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** Once per sim second each fire may catch its neighbours (and a burning room the storey above). */
export function spreadFires(s: GameState, dt: number): void {
  if (s.fires.length === 0) return;
  const w = s.world;
  const p = s.player.actor.pos;
  const burning = new Set(s.fires.map((f) => key(f.x, f.y, f.z)));
  const damp = dampness(s);
  const sources = s.fires.slice();
  for (const f of sources) {
    f.spreadIn = (f.spreadIn ?? 1) - dt;
    if (f.spreadIn > 0) continue;
    f.spreadIn += 1;
    if (Math.max(Math.abs(f.x - p.x), Math.abs(f.y - p.y)) > SPREAD_RANGE) continue;
    const src = fuelOf(w, f.x, f.y, f.z);
    const rate = src?.spread ?? EMBER_SPREAD;
    for (const [dx, dy] of NEIGHBOURS) {
      const nx = f.x + dx;
      const ny = f.y + dy;
      if (burning.has(key(nx, ny, f.z))) continue;
      const dst = fuelOf(w, nx, ny, f.z);
      if (!dst) continue;
      const ref = edgeBetween(f.x, f.y, nx, ny, f.z)!;
      const attic = w.has(f.x, f.y, f.z + 1, TileFlags.ROOF) && w.has(nx, ny, f.z + 1, TileFlags.ROOF);
      const pass = attic && src?.kind === 'ROOM' && dst.kind === 'ROOM' ? Math.max(ATTIC_PASSAGE, edgePassage(w, ref)) : edgePassage(w, ref);
      if (pass <= 0) continue;
      const indoors = dst.kind === 'ROOM' && src?.kind === 'ROOM';
      const chance = ((rate + dst.spread) / 2) * pass * (indoors ? 1 : damp);
      if (s.rng.next() < chance) igniteTile(s, nx, ny, f.z, burning);
    }
    const up = exteriorWalls(w, f.x, f.y, f.z).length > 0 ? CLIMB_SPREAD : UPWARD_SPREAD;
    if (src?.kind === 'ROOM' && fuelOf(w, f.x, f.y, f.z + 1)?.kind === 'ROOM' && s.rng.next() < up) {
      igniteTile(s, f.x, f.y, f.z + 1, burning);
    }
  }
}

/**
 * Remove a burnt edge's wood: wooden walls vanish, doors / windows in masonry leave a charred hole.
 * On a `fallen` floor the stair railings go too (they stood on it).
 */
function burnEdge(w: WorldGrid, ref: EdgeRef, walls: boolean, fallen = false): void {
  if (!w.inBounds(ref.x, ref.y, ref.z)) return;
  const s = edgeStructure(w, ref.x, ref.y, ref.z, ref.edge);
  if (s === 'NONE') return;
  const matField = ref.edge === 'N' ? 'northId' : 'westId';
  const mat = w.get(matField, ref.x, ref.y, ref.z);
  if (!walls && mat !== WallMat.FENCE) return;
  w.set(ref.edge === 'N' ? 'barricadeN' : 'barricadeW', ref.x, ref.y, ref.z, 0);
  if (FLAMMABLE_WALLS.has(mat) || (fallen && mat === WallMat.RAILING)) {
    setEdgeStructure(w, ref, 'NONE');
    w.set(matField, ref.x, ref.y, ref.z, 0);
  } else if (s !== 'WALL') {
    const m = EDGE_MASKS[ref.edge];
    w.clearFlags(ref.x, ref.y, ref.z, m.open | m.locked);
    w.addFlags(ref.x, ref.y, ref.z, m.broken);
    w.set(ref.edge === 'N' ? 'edgeHpN' : 'edgeHpW', ref.x, ref.y, ref.z, 0);
  }
}

/** This tile's wooden outer walls, doors and windows (the outside is not an interior): where its fire shows. */
export function exteriorWalls(w: WorldGrid, x: number, y: number, z: number): EdgeRef[] {
  const out: EdgeRef[] = [];
  for (const [dx, dy] of NEIGHBOURS) {
    const ref = edgeBetween(x, y, x + dx, y + dy, z)!;
    if (edgeStructure(w, ref.x, ref.y, z, ref.edge) === 'NONE' || w.has(x + dx, y + dy, z, TileFlags.INTERIOR_TILE)) continue;
    const pass = edgePassage(w, ref);
    if (pass > 0 && pass < 1) out.push(ref);
  }
  return out;
}

function tileEdges(x: number, y: number, z: number): EdgeRef[] {
  const e = (ex: number, ey: number, edge: Edge): EdgeRef => ({ x: ex, y: ey, z, edge });
  return [e(x, y, 'N'), e(x, y, 'W'), e(x, y + 1, 'N'), e(x + 1, y, 'W')];
}

/** A fire on fuel has burnt down: char the tile and whatever stood on it. */
export function burnOut(ctx: SimContext, x: number, y: number, z: number): void {
  const s = ctx.state;
  const w = s.world;
  const fuel = fuelOf(w, x, y, z);
  if (!fuel) return;
  const def = furnitureDef(w.get('furnitureId', x, y, z));
  const k = key(x, y, z);
  delete s.furnitureHp[k];
  if (def && fuel.kind === 'CAR') {
    removeFurniture(w, x, y, z);
    placeFurniture(w, x, y, z, burntVariant(def.key).id);
  } else if (def?.key === 'TREE') {
    removeFurniture(w, x, y, z);
    placeFurniture(w, x, y, z, BURNT_TREE);
  } else if (burnable(def) || def?.key === 'BUSH') {
    removeFurniture(w, x, y, z);
  }
  const survivor = furnitureDef(w.get('furnitureId', x, y, z));
  if (!survivor || !FIREPROOF.has(survivor.key)) s.containers = s.containers.filter((c) => c.x !== x || c.y !== y || c.z !== z);
  for (const c of s.crops ?? []) if (c.x === x && c.y === y && c.z === z) c.dead = true;

  const room = fuel.kind === 'ROOM' || w.has(x, y, z, TileFlags.INTERIOR_TILE);
  for (const e of tileEdges(x, y, z)) burnEdge(w, e, room);
  const floor = w.get('floorId', x, y, z);
  if (room) {
    w.clearFlags(x, y, z, TileFlags.INTERIOR_TILE);
    // An upper-storey floor falls in; on the ground it turns to ash. Either way nothing above
    // it is held up any more: the storeys and roof over the tile come down with it.
    if (z > 0) collapse(ctx, x, y, z);
    else {
      w.set('floorId', x, y, z, FloorMat.ASH);
      collapse(ctx, x, y, z + 1);
    }
    for (const [dx, dy] of NEIGHBOURS) {
      if (fuelOf(w, x + dx, y + dy, z)?.kind === 'ROOM' && s.rng.next() < ROOM_COLLAPSE_SPREAD) igniteTile(s, x + dx, y + dy, z);
    }
  } else if (floor === FloorMat.GRASS || floor === FloorMat.FIELD || floor === FloorMat.FOREST || floor === FloorMat.PLOWED) {
    w.set('floorId', x, y, z, FloorMat.SCORCHED);
  }
  ctx.bus.emit('FIRE_BURNOUT', { x, y, z, collapsed: false });
}

/**
 * A storey tile that lost its support falls in, and so does everything above it: no floor,
 * wall, railing or roof is left hanging in the air. Bolted-down fixtures drop to the floor below.
 */
function collapse(ctx: SimContext, x: number, y: number, z: number): void {
  const s = ctx.state;
  const w = s.world;
  if (z <= 0 || !w.inBounds(x, y, z)) return;
  caveInRoof(w, x, y, z);
  // The roof over a stairwell beside this tile rests on nothing either.
  for (const [dx, dy] of NEIGHBOURS) {
    if (!w.has(x + dx, y + dy, z, TileFlags.SOLID_FLOOR)) caveInRoof(w, x + dx, y + dy, z + 1);
  }
  if (!w.has(x, y, z, TileFlags.SOLID_FLOOR) || w.has(x, y, z, TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN)) return;
  s.fires = s.fires.filter((f) => f.x !== x || f.y !== y || f.z !== z);
  delete s.furnitureHp[key(x, y, z)];
  const here = (c: { x: number; y: number; z: number }): boolean => c.x === x && c.y === y && c.z === z;
  const def = furnitureDef(w.get('furnitureId', x, y, z));
  if (def) {
    removeFurniture(w, x, y, z);
    const below = z - 1;
    if (FIREPROOF.has(def.key) && w.has(x, y, below, TileFlags.SOLID_FLOOR) && !w.get('furnitureId', x, y, below)) {
      placeFurniture(w, x, y, below, def.id);
      for (const c of s.containers) if (here(c)) c.z = below;
    }
  }
  s.containers = s.containers.filter((c) => !here(c));
  for (const c of s.crops ?? []) if (here(c)) c.dead = true;
  for (const e of tileEdges(x, y, z)) burnEdge(w, e, true, true);
  w.clearFlags(x, y, z, TileFlags.SOLID_FLOOR | TileFlags.INTERIOR_TILE);
  w.set('floorId', x, y, z, FloorMat.NONE);
  dropActors(ctx, x, y, z);
  emitSound(ctx, { x: x + 0.5, y: y + 0.5, z }, 'BASH', -1, 14);
  ctx.bus.emit('FIRE_BURNOUT', { x, y, z, collapsed: true });
  collapse(ctx, x, y, z + 1);
}

function caveInRoof(w: WorldGrid, x: number, y: number, z: number): void {
  if (!w.has(x, y, z, TileFlags.ROOF)) return;
  w.clearFlags(x, y, z, TileFlags.ROOF);
  if (w.get('floorId', x, y, z) === FloorMat.ROOF) w.set('floorId', x, y, z, FloorMat.NONE);
}

/** Actors standing on a floor that just fell in drop a storey (humans get hurt). */
function dropActors(ctx: SimContext, x: number, y: number, z: number): void {
  const s = ctx.state;
  const on = (a: { pos: { x: number; y: number }; level: number }): boolean =>
    a.level === z && Math.floor(a.pos.x) === x && Math.floor(a.pos.y) === y;
  for (const zz of s.zombies) {
    if (!on(zz.actor)) continue;
    zz.actor.level = z - 1;
    zz.actor.pos.z = z - 1;
  }
  for (const h of livingHumans(s)) {
    if (!on(h.actor) || h.inVehicleId != null) continue;
    h.actor.level = z - 1;
    h.actor.pos.z = z - 1;
    h.body.health = Math.max(0, h.body.health - 12);
    killHumanIfDead(ctx, h, 'Fell through a burning floor');
  }
}
