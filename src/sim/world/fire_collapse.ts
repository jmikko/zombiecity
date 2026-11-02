import { TileFlags } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound } from '../context';
import { livingHumans } from '../game_state';
import type { WorldGrid } from './chunk_manager';
import { FloorMat } from '../../data/materials';
import { furnitureDef } from '../../data/furniture_registry';
import { placeFurniture, removeFurniture } from './world_builder';
import { runLanding, runTiles, stairFootprint } from './stairs';
import { killHumanIfDead } from '../combat/damage';
import { FIREPROOF, burnEdge, key, tileEdges } from './fire_spread';

/** What a burnt-out house leaves standing: nothing that would hang in the air. */

const NEIGHBOURS: readonly [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/**
 * A storey tile that lost its support falls in, and so does everything above it: no floor,
 * wall, railing or roof is left hanging in the air. Bolted-down fixtures drop to the floor below.
 */
export function collapse(ctx: SimContext, x: number, y: number, z: number): void {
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

/**
 * A wooden staircase has burnt: the run, its stairwell walls and the landing come down, leaving
 * ash on the ground floor. Anyone on the steps drops to the bottom.
 */
export function burnStairRun(ctx: SimContext, i: number): void {
  const s = ctx.state;
  const w = s.world;
  const run = w.stairs[i];
  if (!run || run.burnt) return;
  run.burnt = true;
  const z = run.z;
  for (const t of runTiles(run)) {
    s.fires = s.fires.filter((f) => f.x !== t.x || f.y !== t.y || f.z !== z);
    w.clearFlags(t.x, t.y, z, TileFlags.STAIRS_UP | TileFlags.INTERIOR_TILE);
    w.addFlags(t.x, t.y, z, TileFlags.SOLID_FLOOR);
    w.set('floorId', t.x, t.y, z, FloorMat.ASH);
    w.clearFlags(t.x, t.y, z + 1, TileFlags.STAIRS_DOWN | TileFlags.INTERIOR_TILE);
    for (const e of tileEdges(t.x, t.y, z)) burnEdge(w, e, true, true);
    for (const e of tileEdges(t.x, t.y, z + 1)) burnEdge(w, e, true, true);
    caveInRoof(w, t.x, t.y, z + 1);
    caveInRoof(w, t.x, t.y, z + 2);
    ctx.bus.emit('FIRE_BURNOUT', { x: t.x, y: t.y, z, collapsed: true });
  }
  w.reindexStairs(stairFootprint);
  for (const a of [...s.zombies.map((zz) => zz.actor), ...livingHumans(s).map((h) => h.actor)]) {
    if (a.stairRun !== i) continue;
    a.stairRun = -1;
    a.level = z;
    a.pos.z = z;
  }
  const top = runLanding(run);
  collapse(ctx, top.x, top.y, top.z);
  emitSound(ctx, { x: run.x + 0.5, y: run.y + 0.5, z }, 'BASH', -1, 14);
}
