import type { Edge, EdgeRef, Vec2 } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, PlayerState, TimedAction } from '../game_state';
import { allocId } from '../game_state';
import type { WorldGrid } from '../world/chunk_manager';
import { barricadeHp, edgeMidpoint, edgeStructure, isEdgeOpen, tileWalkable } from '../world/tile_flags';
import { TileFlags } from '../../core/types';
import { escapeOf, type Climbable } from './escape_types';
import { addItem, countOf, removeItem } from './inventory';
import { startAction } from './actions';
import { viewLevel } from './actor';
import { canSprint } from './body_health';
import { spendEndurance } from './survival_vitals';
import { angleTo, degToRad, dist } from '../../core/vec';

/**
 * Escape routes between storeys that zombies cannot use (the pathfinder never sees them):
 * a sheet rope tied to an open or broken upper-floor window hangs down to the ground
 * outside, and a wooden Ladder leans on an outside wall to reach an open window above.
 * Climbing is a timed action that movement cancels; nobody climbs while carrying furniture.
 */

export const ROPE_SHEETS = 3;
export const ROPE_NAILS = 2;
export const TIE_TIME = 4;
export const ROPE_DOWN_TIME = 2.5;
export const ROPE_UP_TIME = 5;
export const LADDER_TIME = 2;
export const CLIMB_REACH = 1.0;
const EDGE_REACH = 1.2;

/** Tiles on the two sides of an edge: [north / west, south / east]. */
export function edgeSides(x: number, y: number, edge: Edge): [Vec2, Vec2] {
  return edge === 'N' ? [{ x, y: y - 1 }, { x, y }] : [{ x: x - 1, y }, { x, y }];
}

/** Can a climber pass this edge on storey z: no structure, or an open / broken unboarded window. */
export function climbPassable(world: WorldGrid, x: number, y: number, z: number, edge: Edge): boolean {
  const s = edgeStructure(world, x, y, z, edge);
  if (s === 'NONE') return true;
  return s === 'WINDOW' && barricadeHp(world, x, y, z, edge) === 0 && isEdgeOpen(world, x, y, z, edge);
}

/** The edge (beside the player's own tile) the player faces most squarely, matching `ok`. */
function facedEdge(p: PlayerState, ok: (ref: EdgeRef) => boolean): EdgeRef | null {
  const a = p.actor;
  const z = viewLevel(a);
  const tx = Math.floor(a.pos.x);
  const ty = Math.floor(a.pos.y);
  const refs: EdgeRef[] = [
    { x: tx, y: ty, z, edge: 'N' }, { x: tx, y: ty + 1, z, edge: 'N' },
    { x: tx, y: ty, z, edge: 'W' }, { x: tx + 1, y: ty, z, edge: 'W' },
  ];
  let best: EdgeRef | null = null;
  let bestScore = Infinity;
  for (const r of refs) {
    const m = edgeMidpoint(r);
    const d = dist(a.pos.x, a.pos.y, m.x, m.y);
    const ang = angleTo(a.facing, m.x - a.pos.x, m.y - a.pos.y);
    if (d > EDGE_REACH || ang > degToRad(70) || !ok(r)) continue;
    const score = d + ang * 0.5;
    if (score < bestScore) { best = r; bestScore = score; }
  }
  return best;
}

/** The tile across the edge from the player's own tile. */
function across(p: PlayerState, r: EdgeRef): Vec2 {
  const own = { x: Math.floor(p.actor.pos.x), y: Math.floor(p.actor.pos.y) };
  const [a, b] = edgeSides(r.x, r.y, r.edge);
  return a.x === own.x && a.y === own.y ? b : a;
}

const climbAt = (state: GameState, r: EdgeRef): Climbable | undefined =>
  state.escape?.climbables.find((c) => c.x === r.x && c.y === r.y && c.edge === r.edge && c.topZ === r.z);

/** First walkable storey below z in column (x, y), or -1 (blocked or no ground). */
function groundBelow(world: WorldGrid, x: number, y: number, z: number): number {
  for (let zz = z - 1; zz >= 0; zz--) {
    if (tileWalkable(world, x, y, zz)) return zz;
    if (world.has(x, y, zz, TileFlags.SOLID_FLOOR)) return -1;
  }
  return -1;
}

export type RopeCheck = { ok: true; edge: EdgeRef; bottom: Vec2; bottomZ: number } | { ok: false; why: string };

/** Where a sheet rope would go from here, or why it cannot. */
export function ropeSpot(state: GameState, p: PlayerState): RopeCheck {
  const w = state.world;
  const r = facedEdge(p, (e) => edgeStructure(w, e.x, e.y, e.z, e.edge) === 'WINDOW');
  if (!r) return { ok: false, why: 'Face an upper-floor window to tie a sheet rope.' };
  return ropeAt(state, p, r);
}

/** Can a sheet rope hang from window edge r, beside the player? */
function ropeAt(state: GameState, p: PlayerState, r: EdgeRef): RopeCheck {
  const w = state.world;
  const z = viewLevel(p.actor);
  if (r.z !== z || edgeStructure(w, r.x, r.y, z, r.edge) !== 'WINDOW') return { ok: false, why: 'The window is out of reach.' };
  const own = { x: Math.floor(p.actor.pos.x), y: Math.floor(p.actor.pos.y) };
  if (!edgeSides(r.x, r.y, r.edge).some((t) => t.x === own.x && t.y === own.y)) return { ok: false, why: 'The window is out of reach.' };
  if (z < 1) return { ok: false, why: 'You are already on the ground floor.' };
  if (!climbPassable(w, r.x, r.y, z, r.edge)) return { ok: false, why: 'Open (or break) the window first.' };
  if (climbAt(state, r)) return { ok: false, why: 'This window already has a rope.' };
  const out = across(p, r);
  if (tileWalkable(w, out.x, out.y, z)) return { ok: false, why: 'There is floor outside — just climb through.' };
  const bottomZ = groundBelow(w, out.x, out.y, z);
  if (bottomZ < 0) return { ok: false, why: 'The rope would not reach clear ground below.' };
  return { ok: true, edge: r, bottom: out, bottomZ };
}

export function hasRopeKit(p: PlayerState): boolean {
  const it = p.inventory.items;
  return countOf(it, 'RippedSheet') >= ROPE_SHEETS && countOf(it, 'Nails') >= ROPE_NAILS && countOf(it, 'Hammer') > 0;
}

export function startTieRope(ctx: SimContext, p: PlayerState): boolean {
  if (p.carrying) { message(ctx, 'Put the furniture down first.', 'warn'); return false; }
  if (!hasRopeKit(p)) { message(ctx, `A sheet rope needs ${ROPE_SHEETS} Ripped Sheets, ${ROPE_NAILS} Nails and a Hammer.`, 'warn'); return false; }
  const spot = ropeSpot(ctx.state, p);
  if (!spot.ok) { message(ctx, spot.why, 'warn'); return false; }
  startAction(p, { kind: 'TIE_ROPE', duration: TIE_TIME, edge: spot.edge });
  emitSound(ctx, p.actor.pos, 'HAMMERING', p.actor.id, 8);
  message(ctx, 'You knot the sheets together and nail them to the window frame…');
  return true;
}

export function finishTieRope(ctx: SimContext, p: PlayerState, act: TimedAction): void {
  const spot: RopeCheck = act.edge ? ropeAt(ctx.state, p, act.edge) : { ok: false, why: 'The window is out of reach.' };
  if (!spot.ok || !hasRopeKit(p)) {
    message(ctx, spot.ok ? 'You lack the materials for the rope.' : spot.why, 'warn');
    return;
  }
  removeItem(p.inventory.items, 'RippedSheet', ROPE_SHEETS);
  removeItem(p.inventory.items, 'Nails', ROPE_NAILS);
  const e = spot.edge;
  const top = { x: Math.floor(p.actor.pos.x), y: Math.floor(p.actor.pos.y) };
  escapeOf(ctx.state).climbables.push({ id: allocId(ctx.state), kind: 'ROPE', x: e.x, y: e.y, edge: e.edge, topZ: e.z, bottomZ: spot.bottomZ, top, bottom: spot.bottom });
  emitSound(ctx, p.actor.pos, 'HAMMERING', p.actor.id, 8);
  message(ctx, 'The sheet rope hangs down to the ground. Zombies can\'t climb it.', 'good');
}

/** Lean a carried Ladder on the faced outside wall so it reaches an open window above. */
export function placeLadder(ctx: SimContext, p: PlayerState): boolean {
  const w = ctx.state.world;
  if (countOf(p.inventory.items, 'Ladder') < 1) { message(ctx, 'You have no ladder.', 'warn'); return false; }
  if (p.carrying || p.inVehicleId !== null) { message(ctx, 'Your hands are full.', 'warn'); return false; }
  const z = viewLevel(p.actor);
  const r = facedEdge(p, (e) => edgeStructure(w, e.x, e.y, e.z, e.edge) !== 'NONE');
  if (!r) { message(ctx, 'Face a wall to lean the ladder on.', 'warn'); return false; }
  const up: EdgeRef = { ...r, z: z + 1 };
  const room = across(p, r);
  if (climbAt(ctx.state, up)) { message(ctx, 'Something already hangs here.', 'warn'); return false; }
  if (z + 1 >= w.levels || !climbPassable(w, r.x, r.y, z + 1, r.edge) || !tileWalkable(w, room.x, room.y, z + 1)) {
    message(ctx, 'The ladder needs an open or broken window (or a gap) right above to climb into.', 'warn');
    return false;
  }
  removeItem(p.inventory.items, 'Ladder', 1);
  const bottom = { x: Math.floor(p.actor.pos.x), y: Math.floor(p.actor.pos.y) };
  escapeOf(ctx.state).climbables.push({ id: allocId(ctx.state), kind: 'LADDER', x: r.x, y: r.y, edge: r.edge, topZ: z + 1, bottomZ: z, top: room, bottom });
  emitSound(ctx, p.actor.pos, 'FURNITURE', p.actor.id, 4);
  message(ctx, 'You lean the ladder against the wall.', 'good');
  return true;
}

export interface ClimbOption { c: Climbable; down: boolean; }

/** A climbable whose top or bottom end is at the player's feet. */
export function climbableInReach(state: GameState, p: PlayerState): ClimbOption | null {
  const a = p.actor;
  if (a.stairRun >= 0) return null;
  const z = viewLevel(a);
  const tx = Math.floor(a.pos.x);
  const ty = Math.floor(a.pos.y);
  for (const c of state.escape?.climbables ?? []) {
    const m = edgeMidpoint({ x: c.x, y: c.y, z, edge: c.edge });
    if (dist(a.pos.x, a.pos.y, m.x, m.y) > CLIMB_REACH) continue;
    if (z === c.topZ && tx === c.top.x && ty === c.top.y) return { c, down: true };
    if (z === c.bottomZ && tx === c.bottom.x && ty === c.bottom.y) return { c, down: false };
  }
  return null;
}

export function climbLabel(o: ClimbOption): string {
  const what = o.c.kind === 'ROPE' ? 'sheet rope' : 'ladder';
  return `Climb ${o.down ? 'down' : 'up'} the ${what}`;
}

export function startClimb(ctx: SimContext, p: PlayerState): boolean {
  const o = climbableInReach(ctx.state, p);
  if (!o) { message(ctx, 'Nothing to climb here.', 'info'); return false; }
  const c = o.c;
  const w = ctx.state.world;
  if (p.carrying) { message(ctx, 'You can\'t climb while carrying furniture.', 'warn'); return false; }
  if (!climbPassable(w, c.x, c.y, c.topZ, c.edge)) { message(ctx, 'The window is shut or boarded up.', 'warn'); return false; }
  const rope = c.kind === 'ROPE';
  if (rope && !o.down && (!canSprint(p.body) || p.vitals.endurance < 15)) {
    message(ctx, 'You are in no shape to haul yourself up a rope.', 'warn');
    return false;
  }
  const dest = o.down ? { ...c.bottom, z: c.bottomZ } : { ...c.top, z: c.topZ };
  if (!tileWalkable(w, dest.x, dest.y, dest.z)) { message(ctx, 'Something blocks the way.', 'warn'); return false; }
  spendEndurance(p.vitals, rope && !o.down ? 12 : 3);
  const duration = !rope ? LADDER_TIME : o.down ? ROPE_DOWN_TIME : ROPE_UP_TIME;
  startAction(p, { kind: 'CLIMB', duration, edge: { x: c.x, y: c.y, z: c.topZ, edge: c.edge }, tile: { x: dest.x + 0.5, y: dest.y + 0.5, z: dest.z } });
  emitSound(ctx, p.actor.pos, 'WALK_STEP', p.actor.id, 3);
  return true;
}

export function finishClimb(ctx: SimContext, p: PlayerState, act: TimedAction): void {
  const e = act.edge;
  const t = act.tile;
  const c = e && climbAt(ctx.state, e);
  if (!c || !t || !tileWalkable(ctx.state.world, Math.floor(t.x), Math.floor(t.y), t.z)) return;
  const a = p.actor;
  a.pos = { x: t.x, y: t.y, z: t.z };
  a.level = t.z;
  a.stairRun = -1;
  a.vel = { x: 0, y: 0 };
  emitSound(ctx, a.pos, 'WALK_STEP', a.id, 4);
  message(ctx, `You climb ${t.z < c.topZ ? 'down' : 'up'} the ${c.kind === 'ROPE' ? 'sheet rope' : 'ladder'}.`);
}

/** Take a ladder back down from either end. */
export function takeLadder(ctx: SimContext, p: PlayerState): boolean {
  const o = climbableInReach(ctx.state, p);
  const esc = ctx.state.escape;
  if (!o || o.c.kind !== 'LADDER' || !esc) { message(ctx, 'No ladder within reach.', 'info'); return false; }
  esc.climbables = esc.climbables.filter((c) => c !== o.c);
  addItem(p.inventory.items, 'Ladder', 1);
  message(ctx, 'You take the ladder down.');
  return true;
}
