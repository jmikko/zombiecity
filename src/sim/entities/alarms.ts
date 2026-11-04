import type { EdgeRef, Vec3 } from '../../core/types';
import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, PlayerState, TimedAction } from '../game_state';
import { allocId } from '../game_state';
import type { VehicleState } from './vehicle';
import { escapeOf, type AlarmState } from './escape_types';
import { edgeStructure } from '../world/tile_flags';
import { isPowered } from '../world/environment';
import { countOf } from './inventory';
import { startAction } from './actions';
import { viewLevel } from './actor';
import { skillLevel, grantXp } from './skills_tracker';
import { inflictWound } from './body_health';
import { BodyRegionId } from '../../core/types';
import { dist } from '../../core/vec';

/**
 * Burglar and car alarms. A seeded share of buildings (most shops and civic buildings, ~13 % of
 * homes) carry a mains-powered alarm: breaking a window or prying / bashing a door sets it off.
 * The panel by the front door beeps quietly through a short entry delay (disarm it with a
 * Screwdriver in time and nothing happens), then the siren wails for 2–4 minutes, loud enough
 * (radius 45) to pull roaming hordes. Many parked cars carry an alarm too: smashing a window or
 * botching a hotwire sets off a 60 s whooping alarm (radius 35). Each alarm sounds only once.
 */

export const ENTRY_DELAY = 10;          // sim seconds of panel beeping before the siren
export const BUILDING_ALARM_MIN = 120;  // sim seconds of siren (2–4 real minutes)
export const BUILDING_ALARM_MAX = 240;
export const BUILDING_PULSE = 2.5;
export const CAR_ALARM_TIME = 60;
export const CAR_PULSE = 1.5;
export const DISARM_TIME = 3;
export const DISARM_REACH = 1.6;
const NOTICE_RANGE = 40;

const RESIDENTIAL = new Set(['HOUSE', 'FARMHOUSE', 'CABIN', 'TRAILER', 'APARTMENTS', 'MOTEL', 'TEST_HOUSE']);
const SECURE = new Set(['POLICE_STATION', 'MILITARY_HQ', 'RADIO_STATION', 'CLINIC', 'PHARMACY']);
const BARE = new Set(['BARN', 'CHURCH', 'BARRACKS']);

/** Share of buildings of this kind fitted with an alarm. */
export function alarmChance(kind: string): number {
  if (RESIDENTIAL.has(kind)) return 0.13;
  if (SECURE.has(kind)) return 0.8;
  if (BARE.has(kind)) return 0.05;
  return 0.45;
}

/** Stateless seeded hash in [0, 1): alarm fitting never touches the sim RNG. */
function hash01(a: number, b: number, salt: number): number {
  let h = (a ^ Math.imul(b + 1, 0x9e3779b1) ^ salt) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function buildingHasAlarm(state: GameState, buildingId: number): boolean {
  if (buildingId <= 0) return false;
  const kind = state.buildings.find((b) => b.id === buildingId)?.kind ?? 'HOUSE';
  return hash01(state.seed, buildingId, 0xa1a2) < alarmChance(kind);
}

export function carHasAlarm(state: GameState, v: VehicleState): boolean {
  return v.type !== 'ARMY_TRUCK' && hash01(state.seed, v.id, 0xca12) < 0.45;
}

/** Building on either side of an edge (0 = none). */
export function edgeBuilding(state: GameState, ref: EdgeRef): number {
  const w = state.world;
  const ox = ref.edge === 'W' ? ref.x - 1 : ref.x;
  const oy = ref.edge === 'N' ? ref.y - 1 : ref.y;
  return w.get('buildingId', ref.x, ref.y, ref.z) || w.get('buildingId', ox, oy, ref.z);
}

/** The alarm panel: the inside tile of the building's ground-floor front door, else of the broken edge. */
export function alarmPanel(state: GameState, buildingId: number, ref: EdgeRef): Vec3 {
  const w = state.world;
  const b = state.buildings.find((it) => it.id === buildingId);
  if (b) {
    const r = b.rect;
    for (let x = r.x0; x < r.x1; x++) {
      if (edgeStructure(w, x, r.y1, 0, 'N') === 'DOOR') return { x, y: r.y1 - 1, z: 0 };
      if (edgeStructure(w, x, r.y0, 0, 'N') === 'DOOR') return { x, y: r.y0, z: 0 };
    }
    for (let y = r.y0; y < r.y1; y++) {
      if (edgeStructure(w, r.x1, y, 0, 'W') === 'DOOR') return { x: r.x1 - 1, y, z: 0 };
      if (edgeStructure(w, r.x0, y, 0, 'W') === 'DOOR') return { x: r.x0, y, z: 0 };
    }
  }
  const inside = w.get('buildingId', ref.x, ref.y, ref.z) === buildingId;
  if (inside) return { x: ref.x, y: ref.y, z: ref.z };
  return { x: ref.edge === 'W' ? ref.x - 1 : ref.x, y: ref.edge === 'N' ? ref.y - 1 : ref.y, z: ref.z };
}

function notify(ctx: SimContext, a: { x: number; y: number }, text: string, tone: 'warn' | 'danger' | 'good'): void {
  const p = ctx.state.player.actor.pos;
  if (dist(p.x, p.y, a.x, a.y) <= NOTICE_RANGE) message(ctx, text, tone);
}

/** A window / door of an alarmed, powered building was broken or pried: start the entry delay. */
export function triggerBuildingAlarm(ctx: SimContext, ref: EdgeRef): boolean {
  const s = ctx.state;
  const id = edgeBuilding(s, ref);
  if (!id || !buildingHasAlarm(s, id)) return false;
  if (s.escape?.spentBuildings.includes(id)) return false;
  const panel = alarmPanel(s, id, ref);
  if (!isPowered(s, panel.x + 0.5, panel.y + 0.5, panel.z)) return false;
  const esc = escapeOf(s);
  esc.spentBuildings.push(id);
  const remaining = s.rng.range(BUILDING_ALARM_MIN, BUILDING_ALARM_MAX);
  esc.alarms.push({ id: allocId(s), kind: 'BUILDING', ownerId: id, x: panel.x + 0.5, y: panel.y + 0.5, z: panel.z, delay: ENTRY_DELAY, remaining, pulse: 0 });
  notify(ctx, panel, 'An alarm panel starts beeping! Disarm it by the front door with a Screwdriver before the siren goes off.', 'warn');
  return true;
}

/** Set off a parked car's alarm (once per car, needs a live battery). */
export function triggerCarAlarm(ctx: SimContext, v: VehicleState): boolean {
  const s = ctx.state;
  if (v.alarmSpent || v.driverId !== null || !carHasAlarm(s, v) || v.parts.battery.condition < 10) return false;
  v.alarmSpent = true;
  escapeOf(s).alarms.push({ id: allocId(s), kind: 'CAR', ownerId: v.id, x: v.x, y: v.y, z: v.z, delay: 0, remaining: CAR_ALARM_TIME, pulse: 0 });
  notify(ctx, v, 'WHOOP-WHOOP! A car alarm blares.', 'danger');
  return true;
}

/** Silence a car's alarm (hotwired or driven off). */
export function stopCarAlarm(state: GameState, v: VehicleState): void {
  const esc = state.escape;
  if (esc) esc.alarms = esc.alarms.filter((a) => a.kind !== 'CAR' || a.ownerId !== v.id);
}

/** Beep through the entry delay, then pulse the siren until it runs out. */
export function updateAlarms(ctx: SimContext, dt: number): void {
  const esc = ctx.state.escape;
  if (!esc || esc.alarms.length === 0) return;
  for (const a of esc.alarms) {
    if (a.kind === 'CAR') {
      const v = ctx.state.vehicles?.find((it) => it.id === a.ownerId);
      if (!v || v.driverId !== null) { a.remaining = 0; continue; }
      a.x = v.x; a.y = v.y; a.z = v.z;
    }
    a.pulse -= dt;
    const at = { x: a.x, y: a.y, z: a.z };
    if (a.delay > 0) {
      a.delay -= dt;
      if (a.pulse <= 0) { a.pulse = 1; emitSound(ctx, at, 'ALARM_BEEP', -1); }
      if (a.delay <= 0) { a.pulse = 0; notify(ctx, a, 'The burglar alarm is wailing! Everything nearby heard that.', 'danger'); }
      continue;
    }
    a.remaining -= dt;
    if (a.pulse <= 0 && a.remaining > 0) {
      a.pulse = a.kind === 'CAR' ? CAR_PULSE : BUILDING_PULSE;
      emitSound(ctx, at, a.kind === 'CAR' ? 'CAR_ALARM' : 'BURGLAR_ALARM', -1);
    }
  }
  esc.alarms = esc.alarms.filter((a) => a.remaining > 0);
}

/** Active building alarm whose panel is within reach of the player. */
export function panelInReach(state: GameState, p: PlayerState): AlarmState | null {
  const a = p.actor;
  return state.escape?.alarms.find((al) => al.kind === 'BUILDING' && al.z === viewLevel(a) &&
    dist(a.pos.x, a.pos.y, al.x, al.y) <= DISARM_REACH) ?? null;
}

export function startDisarm(ctx: SimContext, p: PlayerState): boolean {
  const al = panelInReach(ctx.state, p);
  if (!al) { message(ctx, 'No ringing alarm panel within reach.', 'info'); return false; }
  if (countOf(p.inventory.items, 'Screwdriver') < 1) { message(ctx, 'You need a Screwdriver to open the alarm panel.', 'warn'); return false; }
  startAction(p, { kind: 'DISARM', duration: DISARM_TIME, tile: { x: al.x, y: al.y, z: al.z } });
  message(ctx, 'You pry the panel cover off and trace the wires…');
  return true;
}

export function disarmChance(p: PlayerState): number {
  return Math.min(0.95, 0.55 + 0.08 * skillLevel(p.skills, 'Mechanics'));
}

export function finishDisarm(ctx: SimContext, p: PlayerState, act: TimedAction): void {
  const esc = ctx.state.escape;
  const t = act.tile;
  const al = t && esc?.alarms.find((a) => a.kind === 'BUILDING' && Math.abs(a.x - t.x) < 0.01 && Math.abs(a.y - t.y) < 0.01 && a.z === t.z);
  if (!esc || !al) return;
  if (ctx.state.rng.chance(disarmChance(p))) {
    esc.alarms = esc.alarms.filter((a) => a !== al);
    grantXp(p.skills, 'Mechanics', 10);
    message(ctx, al.delay > 0 ? 'Snip. The panel goes dark before the siren starts.' : 'Snip. The siren dies away.', 'good');
    return;
  }
  grantXp(p.skills, 'Mechanics', 3);
  if (al.delay > 0) { al.delay = 0; al.pulse = 0; }
  message(ctx, 'Wrong wire! The alarm keeps going — try again.', 'danger');
}

/** Break a parked car's window: you can get in (ignition still needs a key or hotwiring), alarm may go off. */
export function smashCarWindow(ctx: SimContext, p: PlayerState, v: VehicleState, armed = p.equipped !== null): boolean {
  const a = p.actor;
  if (v.windowSmashed || v.driverId !== null || v.z !== viewLevel(a) || dist(a.pos.x, a.pos.y, v.x, v.y) > 2.6) return false;
  v.windowSmashed = true;
  emitSound(ctx, { x: v.x, y: v.y, z: v.z }, 'WINDOW_SMASH', a.id);
  if (!armed && ctx.state.rng.chance(0.4)) {
    inflictWound(p.body, BodyRegionId.HandRight, 'LACERATION', ctx.state.rng);
    message(ctx, 'You punch through the car window and slice your hand!', 'danger');
  } else message(ctx, 'The car window shatters. The doors are open now.', 'warn');
  triggerCarAlarm(ctx, v);
  return true;
}

/** A melee swing that hit nothing, aimed at a locked parked car within reach, smashes its window. */
export function swingAtParkedCar(ctx: SimContext, p: PlayerState, reach: number): boolean {
  const a = p.actor;
  const z = viewLevel(a);
  if (countOf(p.inventory.items, 'CarKey') > 0) return false;
  const v = ctx.state.vehicles?.find((it) => {
    if (it.z !== z || it.driverId !== null || it.windowSmashed || !it.keyRequired || it.hotwired) return false;
    const dx = it.x - a.pos.x;
    const dy = it.y - a.pos.y;
    const d = Math.hypot(dx, dy);
    return d <= reach + 1.2 && d > 1e-6 && (dx * a.facing.x + dy * a.facing.y) / d > 0.64;
  });
  return v ? smashCarWindow(ctx, p, v) : false;
}

/** Key, hotwire or keyless: a smashed window opens the doors but never the ignition. */
export function ignitionUnlocked(p: PlayerState, v: VehicleState): boolean {
  return !v.keyRequired || v.hotwired || countOf(p.inventory.items, 'CarKey') > 0;
}
