import type { EdgeRef, Vec3 } from '../../core/types';
import { TileFlags } from '../../core/types';
import type { GameState } from '../game_state';
import { dist } from '../../core/vec';
import { viewLevel } from './actor';
import { findBarricadeTarget, INTERACT_REACH, type Interactable } from './interactions';
import { canBarricade, isBroken, nearbyOpenings, plankCount } from '../world/construction';
import { edgeMidpoint, edgeStructure, isEdgeOpen, isLocked, MAX_PLANKS } from '../world/tile_flags';
import { canVault, isVaultableEdge } from './vault';
import { furnitureDef } from '../../data/furniture_registry';
import { isBed, MIN_FATIGUE_TO_SLEEP } from './rest_and_light';
import { isBleeding } from './body_health';
import { isMovable, liftableInFront } from './carpentry';
import { canPlumbSink, findFacedSink, isPlumbedSink, isSinkFurniture } from './plumbing';
import { furnitureUse } from './utilities';
import {
  action, cmdRun, disable, interactAction, keyRun, playerDist, why, withFacing, TOO_FAR,
  type ContextAction, type ContextKey,
} from './context_base';
import { actorActions, inVehicleActions, tileWorkActions, vehicleActions } from './context_targets';

export type { ContextAction, ContextKey, ContextRun } from './context_base';

/**
 * Right-click context actions: everything the player can do with the thing on / at a
 * tile, with a why-not reason for what they cannot do yet. Pure: it asks the same
 * checks the hotkeys use (findInteractable, canBarricade, placementProblem, …),
 * probing with the player turned toward the target and restoring the facing after.
 * The view runs an action by facing `face` for the tick and pressing `key` / sending
 * `command`; nothing here walks the player anywhere.
 */

const sameEdge = (a: EdgeRef | undefined, b: EdgeRef): boolean => !!a && a.x === b.x && a.y === b.y && a.z === b.z && a.edge === b.edge;

const BARRICADE_WHY: Record<string, string> = {
  NO_HAMMER: 'needs a Hammer', NO_NAILS: 'needs 2 Nails', NO_PLANK: 'needs a Wooden Plank',
  FULL: 'fully barricaded', OPEN: 'close it first', NO_OPENING: 'nothing to barricade',
};

export type EdgeKind = 'DOOR' | 'WINDOW' | 'FENCE';

/** Is this edge something the right-click menu offers actions for (door, window, low fence)? */
export function interactiveEdgeKind(world: GameState['world'], ref: EdgeRef): EdgeKind | null {
  const s = edgeStructure(world, ref.x, ref.y, ref.z, ref.edge);
  if (s === 'DOOR' || s === 'WINDOW') return s;
  return isVaultableEdge(world, ref.x, ref.y, ref.z, ref.edge) ? 'FENCE' : null;
}

/** Door / window / low fence on the tile edge nearest the cursor (within 0.6 tiles). */
function edgeAt(state: GameState, at: Vec3): { ref: EdgeRef; kind: 'DOOR' | 'WINDOW' | 'FENCE' } | null {
  const x = Math.floor(at.x);
  const y = Math.floor(at.y);
  const refs: EdgeRef[] = [
    { x, y, z: at.z, edge: 'N' }, { x, y, z: at.z, edge: 'W' }, { x, y: y + 1, z: at.z, edge: 'N' }, { x: x + 1, y, z: at.z, edge: 'W' },
  ];
  let best: { ref: EdgeRef; kind: 'DOOR' | 'WINDOW' | 'FENCE'; d: number } | null = null;
  for (const ref of refs) {
    const kind = interactiveEdgeKind(state.world, ref);
    if (!kind) continue;
    const m = edgeMidpoint(ref);
    const d = dist(at.x, at.y, m.x, m.y);
    if (d <= 0.6 && (!best || d < best.d)) best = { ref, kind, d };
  }
  return best;
}

function edgeActions(state: GameState, ref: EdgeRef, kind: 'DOOR' | 'WINDOW' | 'FENCE'): ContextAction[] {
  const w = state.world;
  const p = state.player;
  const face = edgeMidpoint(ref);
  if (kind === 'FENCE') {
    const f = interactAction(state, 'Low fence', face, (t) => t.kind === 'LOW_FENCE' && sameEdge(t.edge, ref), 'Vault fence');
    const v = canVault(p);
    return [f.enabled && !v.ok ? disable(f, why(v.reason, 'busy')) : f];
  }
  const noun = kind === 'DOOR' ? 'door' : 'window';
  const broken = isBroken(w, ref);
  const open = isEdgeOpen(w, ref.x, ref.y, ref.z, ref.edge);
  const locked = kind === 'DOOR' && isLocked(w, ref.x, ref.y, ref.z, ref.edge);
  const planks = plankCount(w, ref);
  const status = broken ? 'broken' : [open ? 'open' : locked ? 'locked' : 'closed', planks ? `${planks}/${MAX_PLANKS} planks` : ''].filter(Boolean).join(', ');
  const target = `${kind === 'DOOR' ? 'Door' : 'Window'} (${status})`;
  const out: ContextAction[] = [];
  if (!broken) {
    const fallback = locked ? 'Force the locked door' : `${open ? 'Close' : 'Open'} ${noun}`;
    const f = interactAction(state, target, face, (t) => sameEdge(t.edge, ref), fallback);
    out.push(planks > 0 ? disable(f, 'barricaded: the planks must be broken first', fallback) : f);
  }
  const faced = withFacing(state, face, () => findBarricadeTarget(state, p));
  const check = canBarricade(w, ref, p.inventory.items);
  const bWhy = playerDist(state, face) > INTERACT_REACH ? TOO_FAR : !sameEdge(faced ?? undefined, ref) ? 'another opening is closer: step closer'
    : check !== 'OK' ? BARRICADE_WHY[check] ?? check : null;
  if (!broken || planks > 0) out.push(action(target, 'barricade', `Barricade (${planks}/${MAX_PLANKS})`, face, keyRun('barricade'), bWhy));
  if (kind === 'DOOR' && !broken) {
    const first = withFacing(state, face, () => nearbyOpenings(w, p.actor.pos.x, p.actor.pos.y, ref.z, 1.5, p.actor.facing.x, p.actor.facing.y)
      .find((o) => o.kind === 'DOOR' && !isBroken(w, o.ref)));
    const inside = w.has(Math.floor(p.actor.pos.x), Math.floor(p.actor.pos.y), viewLevel(p.actor), TileFlags.INTERIOR_TILE);
    const lWhy = playerDist(state, face) > 1.5 ? TOO_FAR : !first || !sameEdge(first.ref, ref) ? 'another door is closer: step closer'
      : open ? 'close the door first' : !inside ? 'locks only work from inside' : null;
    out.push(action(target, 'lock', locked ? 'Unlock door' : 'Lock door', face, keyRun('lock'), lWhy));
  }
  return out;
}

function containerActions(state: GameState, at: Vec3, x: number, y: number): ContextAction[] {
  const trunks = new Set((state.vehicles ?? []).map((v) => v.trunkContainerId));
  return state.containers
    .filter((c) => c.x === x && c.y === y && c.z === at.z && !trunks.has(c.id))
    .map((c) => interactAction(state, c.name, { x: x + 0.5, y: y + 0.5 }, (t) => t.containerId === c.id, `${c.searched ? 'Open' : 'Search'} ${c.name}`));
}

function furnitureActions(state: GameState, at: Vec3, x: number, y: number, hasContainer: boolean): ContextAction[] {
  const p = state.player;
  const fid = state.world.get('furnitureId', x, y, at.z);
  const def = furnitureDef(fid);
  if (!def || def.vehicle) return [];
  const face = { x: x + 0.5, y: y + 0.5 };
  const out: ContextAction[] = [];
  const onTile = (t: Interactable): boolean => !!t.tile && t.tile.x === x && t.tile.y === y && t.tile.z === at.z;
  if (isBed(fid)) {
    const f = interactAction(state, def.name, face, (t) => t.kind === 'BED', 'Sleep in bed');
    const no = p.vitals.fatigue < MIN_FATIGUE_TO_SLEEP ? 'not tired enough' : isBleeding(p.body) ? 'treat your bleeding first' : p.carrying ? 'put the furniture down first' : null;
    out.push(f.enabled && no ? disable(f, no) : f);
  } else if (!hasContainer && (def.key === 'BELL' || furnitureUse(state, p, x, y, at.z))) {
    out.push(interactAction(state, def.name, face, onTile, def.key === 'BELL' ? 'Ring the bell' : `Use ${def.name.toLowerCase()}`));
  }
  if (isSinkFurniture(fid) && !isPlumbedSink(state, x, y, at.z)) {
    const faced = withFacing(state, face, () => findFacedSink(state, p));
    const chk = canPlumbSink(state, p, { x, y, z: at.z });
    const no = playerDist(state, face) > 1.7 ? TOO_FAR : !faced || faced.x !== x || faced.y !== y ? 'face the sink up close'
      : chk.ok ? null : why(chk.reason, 'cannot plumb');
    out.push(action(def.name, 'plumb', 'Plumb sink to the rain barrel above', face, cmdRun({ type: 'PLUMB_SINK' }), no));
  }
  if (isMovable(fid) && !p.carrying) {
    const t = withFacing(state, face, () => liftableInFront(state, p));
    const no = p.action ? 'finish what you are doing first' : t && t.x === x && t.y === y ? null : playerDist(state, face) > 1.6 ? TOO_FAR : 'something else is in front: step closer';
    out.push(action(def.name, 'lift', `Lift ${def.name.toLowerCase()}${hasContainer ? ' (contents too)' : ''}`, face, keyRun('grab'), no));
  }
  return out;
}

/** Everything the player can do with what is at `at` (fractional world x/y on storey z). */
export function contextActions(state: GameState, at: Vec3): ContextAction[] {
  const p = state.player;
  if (p.actor.dead || p.sleeping) return [];
  if (p.inVehicleId !== null) return inVehicleActions(state);
  if (at.z !== viewLevel(p.actor)) return [];
  const x = Math.floor(at.x);
  const y = Math.floor(at.y);
  const out: ContextAction[] = [];
  const veh = vehicleActions(state, at);
  out.push(...veh);
  out.push(...actorActions(state, at));
  const edge = edgeAt(state, at);
  if (edge) out.push(...edgeActions(state, edge.ref, edge.kind));
  if (!veh.length) {
    const cont = containerActions(state, at, x, y);
    out.push(...cont, ...furnitureActions(state, at, x, y, cont.length > 0));
  }
  out.push(...tileWorkActions(state, at, x, y));
  return p.action ? out.map((it) => (it.enabled && it.run.kind !== 'TRADE' ? disable(it, 'busy: finish what you are doing first') : it)) : out;
}

/** The hover hint: only what the bound hotkeys do right now (one entry per key). */
export function hotkeyActions(actions: readonly ContextAction[]): ContextAction[] {
  const seen = new Set<ContextKey>();
  return actions.filter((a) => a.enabled && a.key && !seen.has(a.key) && (seen.add(a.key), true));
}
