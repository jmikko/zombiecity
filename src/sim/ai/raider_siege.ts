import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, NpcState } from '../game_state';
import type { Container } from '../entities/inventory';
import { transferItem } from '../entities/inventory';
import type { Stance } from '../../core/types';
import { dist } from '../../core/vec';
import { CHUNK_SIZE } from '../world/chunk_manager';
import { barricadeHp, edgeMidpoint, edgeStructure } from '../world/tile_flags';
import { damageEdge, smashWindow, toggleOpening } from '../world/construction';
import { damageFurniture } from '../entities/carpentry';
import { walkHuman } from '../entities/player_controller';
import { viewLevel } from '../entities/actor';
import { findPath, nearestNode, type PathOptions } from './pathfinder';
import { followPath } from './steering';
import { spawnFactionMember, factionWantsHostile } from './faction_bases';
import type { FactionState } from './factions';

/**
 * Raider sieges. When a raider scout party finds a high-heat player base it marks it;
 * a few game hours later a war party comes back, breaks barricades and doors
 * (construction.ts bash damage), shoots whoever it sees (the normal NPC hunt), loots the
 * containers around the base and falls back once half of it is down or its bags are full.
 * If the player is far away the raid is resolved abstractly (part of the stash goes missing).
 */

export type SiegePhase = 'INCOMING' | 'ATTACK' | 'RETREAT';

export interface SiegeState {
  phase: SiegePhase;
  x: number; y: number; z: number;  // the player base under attack
  eta: number;                      // game seconds when the war party arrives
  fromX: number; fromY: number;     // where it gathers and retreats to
  memberIds: number[];
  initial: number;
  looted: number;
}

export const SIEGE_HEAT = 3;
export const SIEGE_DELAY = 2 * 3600;
export const SIEGE_GROUP = 91;
export const RAIDER_BASH = 8;
export const LOOT_GOAL = 8;
const ENGAGE_RANGE = 90;
const LOOT_RADIUS = 9;
const SIEGE_PATH: PathOptions = { canBash: true, canOpenDoors: true, maxNodes: 6000, allowPartial: true };

/** The player's base as raiders judge it: the noisiest chunk, centred on its barricades. */
export function findPlayerBase(state: GameState): { x: number; y: number; z: number } | null {
  let best: string | null = null;
  let heat = SIEGE_HEAT - 1e-9;
  for (const [k, h] of Object.entries(state.chunkHeat ?? {})) if (h > heat) { heat = h; best = k; }
  if (!best) return null;
  const [cx, cy, cz] = best.split(',').map(Number) as [number, number, number];
  const w = state.world;
  let sx = 0; let sy = 0; let n = 0;
  for (let y = cy * CHUNK_SIZE; y < (cy + 1) * CHUNK_SIZE; y++) {
    for (let x = cx * CHUNK_SIZE; x < (cx + 1) * CHUNK_SIZE; x++) {
      if (barricadeHp(w, x, y, cz, 'N') > 0 || barricadeHp(w, x, y, cz, 'W') > 0) { sx += x; sy += y; n++; }
    }
  }
  const tx = n > 0 ? Math.floor(sx / n) : cx * CHUNK_SIZE + 16;
  const ty = n > 0 ? Math.floor(sy / n) : cy * CHUNK_SIZE + 16;
  const node = nearestNode(w, tx, ty, cz, 6);
  return node ? { x: node[0] + 0.5, y: node[1] + 0.5, z: node[2] } : null;
}

/** A scout party that found a base marks it for a war party (raiders only, one siege at a time). */
export function scoutForSiege(ctx: SimContext, f: FactionState): boolean {
  const s = ctx.state;
  if (f.kind !== 'RAIDERS' || f.siege || (s.mapKind !== 'county' && s.mapKind !== 'neighborhood')) return false;
  const base = findPlayerBase(s);
  if (!base) return false;
  f.siege = { phase: 'INCOMING', ...base, eta: s.clock.totalSeconds + SIEGE_DELAY, fromX: base.x, fromY: base.y, memberIds: [], initial: 0, looted: 0 };
  message(ctx, `The ${f.name} scouts marked your base. They will be back in force.`, 'danger');
  return true;
}

function containersNear(state: GameState, x: number, y: number, z: number, r: number): Container[] {
  const parked = state.stream ? Object.values(state.stream.frozen).flatMap((c) => c.containers) : [];
  return [...state.containers, ...parked].filter((c) => c.z === z && c.items.length > 0 && dist(c.x + 0.5, c.y + 0.5, x, y) <= r);
}

/** The war party arrives: spawn it ~30 tiles out if the player is around, else ransack the stash. */
function arrive(ctx: SimContext, f: FactionState, sg: SiegeState): void {
  const s = ctx.state;
  const p = s.player.actor.pos;
  if (dist(p.x, p.y, sg.x, sg.y) > ENGAGE_RANGE) {
    let taken = 0;
    for (const c of containersNear(s, sg.x, sg.y, sg.z, LOOT_RADIUS)) {
      for (const st of [...c.items]) {
        if (taken >= LOOT_GOAL) break;
        const k = Math.ceil(st.count / 2);
        st.count -= k;
        taken++;
      }
      c.items = c.items.filter((st) => st.count > 0);
    }
    f.foodStock += taken;
    f.siege = null;
    message(ctx, `While you were away, the ${f.name} ransacked your base.`, 'danger');
    return;
  }
  const day = Math.floor(s.clock.totalSeconds / 86400);
  const count = Math.max(1, Math.min(6, 3 + Math.floor(day / 4), f.memberCount));
  for (let i = 0; i < 12 && sg.memberIds.length === 0; i++) {
    const ang = s.rng.range(0, Math.PI * 2);
    const r = s.rng.range(26, 32);
    const node = nearestNode(s.world, Math.floor(sg.x + Math.cos(ang) * r), Math.floor(sg.y + Math.sin(ang) * r), sg.z, 4);
    if (!node) continue;
    sg.fromX = node[0] + 0.5;
    sg.fromY = node[1] + 0.5;
    for (let k = 0; k < count; k++) {
      const n = spawnFactionMember(s, f, 'HOSTILE_RAIDER', 'Black Skull Raider', node);
      n.groupId = SIEGE_GROUP;
      n.hostile = true;
      n.actor.pos.x += (k % 3) * 0.6 - 0.6;
      n.actor.pos.y += Math.floor(k / 3) * 0.6;
      sg.memberIds.push(n.actor.id);
    }
  }
  if (sg.memberIds.length === 0) { f.siege = null; return; }
  sg.initial = sg.memberIds.length;
  sg.phase = 'ATTACK';
  message(ctx, `A ${f.name} war party (${sg.initial}) is attacking your base!`, 'danger');
}

function retreat(ctx: SimContext, sg: SiegeState, why: string): void {
  if (sg.phase === 'RETREAT') return;
  sg.phase = 'RETREAT';
  message(ctx, why, 'good');
  for (const id of sg.memberIds) {
    const n = ctx.state.npcs.find((it) => it.actor.id === id);
    if (n) { n.brain.path = []; n.brain.goal = null; }
  }
}

/** Phase bookkeeping (twice a game minute). */
export function updateSiege(ctx: SimContext): void {
  const s = ctx.state;
  if (s.tick % 30 !== 0 || !s.factions) return;
  for (const f of s.factions) {
    const sg = f.siege;
    if (!sg) continue;
    if (sg.phase === 'INCOMING') { if (s.clock.totalSeconds >= sg.eta) arrive(ctx, f, sg); continue; }
    const live = s.npcs.filter((n) => sg.memberIds.includes(n.actor.id));
    const alive = live.filter((n) => !n.actor.dead).length;
    const dead = live.length - alive;
    if (sg.phase === 'ATTACK' && alive * 2 <= sg.initial) retreat(ctx, sg, 'The raiders are falling back!');
    if (alive === 0) {
      f.memberCount = Math.max(0, f.memberCount - dead);
      f.siege = null;
      message(ctx, `The ${f.name} raid is over.`, 'info');
    }
  }
}

/** Walk toward a point, opening doors and smashing barricades, locked doors and furniture on the way. */
function march(ctx: SimContext, n: NpcState, gx: number, gy: number, gz: number, stance: Stance, dt: number): void {
  const b = n.brain;
  const a = n.actor;
  const w = ctx.state.world;
  b.repathTimer -= dt;
  const tx = Math.floor(gx);
  const ty = Math.floor(gy);
  if (!b.goal || b.goal.x !== tx || b.goal.y !== ty || b.repathTimer <= 0 || b.path.length === 0) {
    const goal = nearestNode(w, tx, ty, gz);
    b.goal = { x: tx, y: ty, z: gz };
    b.repathTimer = 2;
    b.path = goal ? findPath(w, Math.floor(a.pos.x), Math.floor(a.pos.y), a.level, goal[0], goal[1], goal[2], SIEGE_PATH) ?? [] : [];
    b.pathIdx = 0;
  }
  if (b.path.length === 0) { walkHuman(ctx, n, gx - a.pos.x, gy - a.pos.y, stance, dt); return; }
  const r = followPath(w, a, b, 0, dt);
  if (r.status === 'ARRIVED') { b.path = []; return; }
  if (r.status === 'BLOCKED') {
    b.timer -= dt;
    if (b.timer > 0) return;
    b.timer = 1;
    if (r.edge) {
      const e = r.edge;
      const kind = edgeStructure(w, e.x, e.y, e.z, e.edge);
      const boarded = barricadeHp(w, e.x, e.y, e.z, e.edge) > 0;
      const mid = edgeMidpoint(e);
      if (kind === 'DOOR' && !boarded) {
        const o = toggleOpening(w, e);
        if (o === false) toggleOpening(w, e);
        if (o !== null) return;
      }
      if (kind === 'WINDOW' && !boarded && smashWindow(w, e)) {
        emitSound(ctx, { x: mid.x, y: mid.y, z: e.z }, 'WINDOW_SMASH', a.id);
        ctx.bus.emit('EDGE_BROKEN', { edge: e, kind: 'WINDOW' });
        return;
      }
      const res = damageEdge(w, r.edge, RAIDER_BASH);
      emitSound(ctx, { x: mid.x, y: mid.y, z: r.edge.z }, 'BASH', a.id);
      if (res === 'WINDOW_BROKEN') ctx.bus.emit('EDGE_BROKEN', { edge: r.edge, kind: 'WINDOW' });
      else if (res === 'DOOR_BROKEN') ctx.bus.emit('EDGE_BROKEN', { edge: r.edge, kind: 'DOOR' });
      else if (res === 'BARRICADE_DESTROYED') ctx.bus.emit('EDGE_BROKEN', { edge: r.edge, kind: 'BARRICADE' });
      else if (res === 'NONE') b.path = [];
    } else if (r.tile) {
      if (!damageFurniture(ctx, r.tile.x, r.tile.y, r.tile.z, RAIDER_BASH)) emitSound(ctx, { x: r.tile.x + 0.5, y: r.tile.y + 0.5, z: r.tile.z }, 'BASH', a.id);
    }
    return;
  }
  walkHuman(ctx, n, a.facing.x, a.facing.y, stance, dt);
  a.stance = stance;
}

/**
 * Siege behaviour for war-party members, used by the NPC brain when nobody is in sight
 * (fighting zombies and shooting the player take priority). Returns true when it acted.
 */
export function siegeThink(ctx: SimContext, n: NpcState, dt: number): boolean {
  const f = ctx.state.factions?.find((it) => it.siege?.memberIds.includes(n.actor.id));
  const sg = f?.siege;
  if (!f || !sg || sg.phase === 'INCOMING') return false;
  const a = n.actor;
  n.brain.mode = 'PATROL';
  if (sg.phase === 'RETREAT') {
    if (dist(a.pos.x, a.pos.y, sg.fromX, sg.fromY) < 2.5) {
      ctx.state.npcs = ctx.state.npcs.filter((it) => it !== n);   // gone back to camp
      sg.memberIds = sg.memberIds.filter((id) => id !== a.id);
      f.foodStock += Math.floor(n.inventory.items.length / 2);
      return true;
    }
    march(ctx, n, sg.fromX, sg.fromY, sg.z, 'SPRINT', dt);
    return true;
  }
  if (!factionWantsHostile(f)) { retreat(ctx, sg, `The ${f.name} call off the raid.`); return true; }
  if (dist(a.pos.x, a.pos.y, sg.x, sg.y) > 4 && viewLevel(a) === sg.z) { march(ctx, n, sg.x, sg.y, sg.z, 'WALK', dt); return true; }
  const c = containersNear(ctx.state, a.pos.x, a.pos.y, viewLevel(a), LOOT_RADIUS)
    .sort((p, q) => dist(a.pos.x, a.pos.y, p.x, p.y) - dist(a.pos.x, a.pos.y, q.x, q.y))[0];
  if (!c) { retreat(ctx, sg, 'The raiders found nothing left to take and pull out.'); return true; }
  if (dist(a.pos.x, a.pos.y, c.x + 0.5, c.y + 0.5) > 1.6) { march(ctx, n, c.x + 0.5, c.y + 0.5, c.z, 'WALK', dt); return true; }
  n.brain.timer -= dt;
  if (n.brain.timer > 0) return true;
  n.brain.timer = 2;
  const st = c.items[0];
  if (st) transferItem(c.items, n.inventory.items, st.itemId, st.count);
  emitSound(ctx, { x: c.x + 0.5, y: c.y + 0.5, z: c.z }, 'RUMMAGE', a.id);
  sg.looted++;
  if (sg.looted >= LOOT_GOAL) retreat(ctx, sg, 'The raiders grab what they can carry and pull out!');
  return true;
}
