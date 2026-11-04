import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, NpcArchetype, NpcState, PlayerState } from '../game_state';
import { Rng, hashSeed } from '../../core/rng';
import { dist } from '../../core/vec';
import { countyPlan, SECTOR_SIZE, type SectorPlan } from '../world/county/county_plan';
import { nearestNode } from './pathfinder';
import { createNpc } from '../spawn_entities';
import { addItem } from '../entities/inventory';
import { isBleeding } from '../entities/body_health';
import { restockTrader } from './faction_trade';
import {
  adjustFactionStance, factionById, HOSTILE_STANCE, REST_STANCE,
  type FactionBase, type FactionKind, type FactionState,
} from './factions';

/**
 * Faction territories: each faction owns a home base placed deterministically
 * (county: a sector; neighbourhood: a building). Guards and a trader appear at the
 * camp when the player gets close; their hostility follows the faction's stance.
 */

export const RAIDER_CAMP_GROUP = 90;
export const GARRISON_RANGE = 110;     // tiles: the camp is staffed once the player is this close
const DISCOVER_RANGE = 30;
const BASE_TICKS = 60;                 // bookkeeping cadence (once per game minute)

const BASE_NAMES: Record<FactionKind, string> = {
  COMMUNE: 'Green River Farm', MILITIA: 'Militia Outpost', RAIDERS: 'Black Skull Camp',
};
const ROLES: Record<FactionKind, [NpcArchetype, string][]> = {
  COMMUNE: [['FRIENDLY_TRADER', 'Commune Trader'], ['CAUTIOUS_NEUTRAL', 'Commune Guard']],
  MILITIA: [['FRIENDLY_TRADER', 'Quartermaster'], ['CAUTIOUS_NEUTRAL', 'Militia Guard'], ['CAUTIOUS_NEUTRAL', 'Militia Guard']],
  RAIDERS: [['HOSTILE_RAIDER', 'Black Skull'], ['HOSTILE_RAIDER', 'Black Skull']],
};

const hasRaiders = (s: SectorPlan): boolean => s.npcs.some((n) => n.archetype === 'HOSTILE_RAIDER');

function sectorBase(kind: FactionKind, s: SectorPlan): FactionBase {
  const x0 = s.sx * SECTOR_SIZE;
  const y0 = s.sy * SECTOR_SIZE;
  return { name: BASE_NAMES[kind], x: x0 + SECTOR_SIZE / 2, y: y0 + SECTOR_SIZE / 2, z: 0, x0, y0, x1: x0 + SECTOR_SIZE, y1: y0 + SECTOR_SIZE };
}

function countyBases(state: GameState): Map<FactionKind, FactionBase> {
  const plan = countyPlan(state.seed);
  const rng = new Rng(hashSeed(`factions:${state.seed}`));
  const home = state.stream?.homeSector ?? -1;
  const used = new Set<SectorPlan>();
  const pick = (cands: SectorPlan[]): SectorPlan | undefined => {
    const ok = cands.filter((s) => !used.has(s) && s.sx + s.sy * plan.size !== home);
    const s = ok.length > 0 ? rng.pick(ok) : undefined;
    if (s) used.add(s);
    return s;
  };
  const of = (...kinds: string[]): SectorPlan[] => plan.sectors.filter((s) => kinds.includes(s.kind));
  const out = new Map<FactionKind, FactionBase>();
  const raiders = pick(of('TRAILER_PARK')) ?? pick(of('INDUSTRIAL'));
  const commune = pick(of('FARM').filter((s) => !hasRaiders(s))) ?? pick(of('FIELDS', 'FARM'));
  const militia = pick(of('TRUCK_STOP').filter((s) => !hasRaiders(s))) ?? pick(of('FARM', 'FIELDS').filter((s) => !hasRaiders(s)));
  if (raiders) out.set('RAIDERS', sectorBase('RAIDERS', raiders));
  if (commune) out.set('COMMUNE', sectorBase('COMMUNE', commune));
  if (militia) out.set('MILITIA', sectorBase('MILITIA', militia));
  return out;
}

function townBases(state: GameState): Map<FactionKind, FactionBase> {
  const out = new Map<FactionKind, FactionBase>();
  const p = state.player.actor.pos;
  const w = state.world;
  const first = (...kinds: string[]): GameState['buildings'][number] | undefined => {
    for (const k of kinds) { const b = state.buildings.find((it) => it.kind === k); if (b) return b; }
    return undefined;
  };
  const houses = state.buildings.filter((b) => b.kind === 'HOUSE')
    .sort((a, b) => dist(p.x, p.y, (b.rect.x0 + b.rect.x1) / 2, (b.rect.y0 + b.rect.y1) / 2) - dist(p.x, p.y, (a.rect.x0 + a.rect.x1) / 2, (a.rect.y0 + a.rect.y1) / 2));
  const set = (kind: FactionKind, b: GameState['buildings'][number] | undefined): void => {
    if (!b) return;
    const r = b.rect;
    out.set(kind, {
      name: BASE_NAMES[kind], x: Math.floor((r.x0 + r.x1) / 2) + 0.5, y: Math.floor((r.y0 + r.y1) / 2) + 0.5, z: 0,
      x0: Math.max(0, r.x0 - 4), y0: Math.max(0, r.y0 - 4), x1: Math.min(w.width, r.x1 + 4), y1: Math.min(w.height, r.y1 + 4),
    });
  };
  set('COMMUNE', houses[0]);
  set('MILITIA', first('POLICE_STATION', 'CLINIC', 'FIRE_STATION'));
  set('RAIDERS', first('SCHOOL', 'CHURCH'));
  return out;
}

/** Plan every faction's base once per game. `garrison` false = never staff the camps (no-NPC test games). */
export function planFactionBases(state: GameState, garrison = true): void {
  if (!state.factions) return;
  const bases = state.mapKind === 'county' ? countyBases(state)
    : state.mapKind === 'neighborhood' ? townBases(state) : new Map<FactionKind, FactionBase>();
  for (const f of state.factions) {
    if (f.base !== undefined) continue;
    const b = bases.get(f.kind) ?? null;
    f.base = b;
    if (b) f.homePos = { x: b.x, y: b.y, z: b.z };
    f.garrisoned = !garrison || !b;
  }
}

export function inTerritory(f: FactionState, x: number, y: number): boolean {
  const b = f.base;
  return !!b && x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1;
}

export function factionAt(state: GameState, x: number, y: number): FactionState | undefined {
  return state.factions?.find((f) => inTerritory(f, x, y));
}

/** Members are hostile when the faction hates you (raiders until you earn real respect). */
export function factionWantsHostile(f: FactionState): boolean {
  return f.kind === 'RAIDERS' ? f.stance < 20 : f.stance <= HOSTILE_STANCE;
}

/** Re-centre a county camp on the building nearest the sector centre once the sector exists. */
function refineCamp(state: GameState, b: FactionBase): void {
  let best = Infinity;
  for (const bl of state.buildings) {
    const cx = (bl.rect.x0 + bl.rect.x1) / 2;
    const cy = (bl.rect.y0 + bl.rect.y1) / 2;
    if (cx < b.x0 || cx >= b.x1 || cy < b.y0 || cy >= b.y1) continue;
    const d = dist(cx, cy, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
    if (d < best) { best = d; b.x = Math.floor(cx) + 0.5; b.y = Math.floor(cy) + 0.5; }
  }
}

function sectorReady(state: GameState, b: FactionBase): boolean {
  if (state.mapKind !== 'county' || !state.stream) return true;
  const plan = countyPlan(state.seed);
  return state.stream.generated.includes(Math.floor(b.x0 / SECTOR_SIZE) + Math.floor(b.y0 / SECTOR_SIZE) * plan.size);
}

function campSpots(state: GameState, b: FactionBase, n: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  const offsets: [number, number][] = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [3, 3], [-3, -3]];
  for (const [dx, dy] of offsets) {
    if (out.length >= n) break;
    const node = nearestNode(state.world, Math.floor(b.x) + dx, Math.floor(b.y) + dy, b.z, 6);
    if (node && !out.some((o) => o[0] === node[0] && o[1] === node[1])) out.push(node);
  }
  return out;
}

/** A faction member with a fitting name, kit and hostility. */
export function spawnFactionMember(state: GameState, f: FactionState, archetype: NpcArchetype, role: string, at: [number, number, number]): NpcState {
  const n = createNpc(state, { x: at[0] + 0.5, y: at[1] + 0.5, z: at[2] }, archetype);
  n.factionId = f.id;
  n.name = `${n.name.split(' (')[0]} (${role})`;
  if (f.kind === 'RAIDERS') n.groupId = RAIDER_CAMP_GROUP;
  if (f.kind === 'MILITIA' && archetype === 'CAUTIOUS_NEUTRAL') {
    addItem(n.inventory.items, 'Pistol9mm', 1);
    n.equipped = 'Pistol9mm';
    n.loadedAmmo = 15;
    addItem(n.inventory.items, 'Ammo9mm', 15);
  }
  n.hostile = factionWantsHostile(f);
  return n;
}

function garrison(ctx: SimContext, f: FactionState): void {
  const s = ctx.state;
  const b = f.base as FactionBase;
  if (s.mapKind === 'county') refineCamp(s, b);
  f.homePos = { x: b.x, y: b.y, z: b.z };
  const roles = ROLES[f.kind];
  const spots = campSpots(s, b, roles.length);
  roles.forEach(([arch, role], i) => {
    const at = spots[i];
    if (!at) return;
    const n = spawnFactionMember(s, f, arch, role, at);
    if (arch === 'FRIENDLY_TRADER') restockTrader(n, f, 1);
  });
  // Gangs already squatting in the territory join the faction.
  for (const n of s.npcs) {
    if (!n.factionId && n.archetype === 'HOSTILE_RAIDER' && f.kind === 'RAIDERS' && inTerritory(f, n.actor.pos.x, n.actor.pos.y)) n.factionId = f.id;
  }
  f.garrisoned = true;
  f.restockAt = s.clock.totalSeconds + 2 * 86400;
}

/** Staff camps on approach, reveal them on the map, keep members' hostility in line with stance. */
export function updateFactionBases(ctx: SimContext): void {
  const s = ctx.state;
  if (s.tick % BASE_TICKS !== 0 || !s.factions) return;
  if (s.factions.some((f) => f.base === undefined)) planFactionBases(s, true);
  const p = s.player.actor.pos;
  for (const f of s.factions) {
    const b = f.base;
    if (!b) continue;
    const d = dist(p.x, p.y, b.x, b.y);
    if (!f.garrisoned && d <= GARRISON_RANGE && sectorReady(s, b)) garrison(ctx, f);
    if (!f.discovered && (d <= DISCOVER_RANGE || inTerritory(f, p.x, p.y))) {
      f.discovered = true;
      message(ctx, `You found ${b.name} — home of the ${f.name}. They look ${f.stance <= HOSTILE_STANCE ? 'hostile' : f.stance >= REST_STANCE ? 'friendly' : 'wary'}.`, f.stance <= HOSTILE_STANCE ? 'danger' : 'info');
    }
  }
  for (const n of s.npcs) {
    const f = factionById(s, n.factionId);
    if (!f || n.companion || n.actor.dead) continue;
    const want = factionWantsHostile(f);
    if (n.hostile === want) continue;
    n.hostile = want;
    if (!want && n.brain.mode === 'HOSTILE') { n.brain.mode = 'GUARD'; n.alert = null; }
  }
}

/** Attacking a faction's people turns them (and their faction) against you. */
export function attachFactionHooks(ctx: SimContext): void {
  const onHit = (attackerId: number, targetId: number): void => {
    const s = ctx.state;
    if (attackerId !== s.player.actor.id) return;
    const n = s.npcs.find((it) => it.actor.id === targetId);
    const f = factionById(s, n?.factionId);
    if (!n || !f || n.companion) return;
    const now = s.clock.totalSeconds;
    if (!n.hostile && (f.lastAggroAt === undefined || now - f.lastAggroAt > 600)) {
      f.lastAggroAt = now;
      adjustFactionStance(ctx, f.id, -30, `You attacked ${n.name}.`);
    }
    for (const m of s.npcs) {
      if (m.factionId === f.id && !m.companion && dist(m.actor.pos.x, m.actor.pos.y, n.actor.pos.x, n.actor.pos.y) <= 20) m.hostile = true;
    }
  };
  ctx.bus.on('MELEE_HIT', (e) => onHit(e.attackerId, e.targetId));
  ctx.bus.on('SHOT_HIT', (e) => onHit(e.shooterId, e.targetId));
}

/** Friendly camps let you bunk down: their guards keep watch, so no bed is needed. */
export function restAtFactionCamp(ctx: SimContext, p: PlayerState): boolean {
  const a = p.actor;
  const f = factionAt(ctx.state, a.pos.x, a.pos.y);
  const why = !f || !f.garrisoned || f.kind === 'RAIDERS' ? 'You can only rest inside a friendly faction camp.'
    : f.stance < REST_STANCE ? `The ${f.name} don't trust you enough to let you sleep here (stance ${f.stance} / ${REST_STANCE}).`
    : p.vitals.fatigue < 10 ? "You're not tired enough to sleep."
    : isBleeding(p.body) ? 'You are bleeding — treat your wounds first.'
    : p.carrying ? 'Put the furniture down first.' : null;
  if (why) { message(ctx, why, 'warn'); return false; }
  p.sleeping = true;
  p.action = null;
  a.stance = 'PRONE';
  a.vel = { x: 0, y: 0 };
  ctx.bus.emit('SLEEP', { actorId: a.id, asleep: true, reason: 'camp' });
  message(ctx, `The ${(f as FactionState).name} give you a cot. Their guards keep watch while you sleep.`, 'good');
  return true;
}
