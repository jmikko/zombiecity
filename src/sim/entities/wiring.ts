import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, Human } from '../game_state';
import { countOf, removeItem } from './inventory';
import { viewLevel } from './actor';
import { damageZombie, knockDown } from '../combat/damage';
import { GENERATOR_RADIUS, isPowered } from '../world/environment';
import { getTimeOfDay } from '../../core/clock';
import { tileWalkable } from '../world/tile_flags';

export interface WireNode {
  x: number;
  y: number;
  z: number;
  isSolar?: boolean;
}

export const WIRE_REACH = 8;
export const POWER_PROPAGATION_RADIUS = 5;

export function isSolarProducing(state: GameState): boolean {
  if (!state.env.living) return true;
  const tod = getTimeOfDay(state.clock);
  return tod.hour >= 6 && tod.hour < 19 && state.env.weather.rain < 0.85;
}

/** Indices of wire nodes carrying power: solar panels in daylight, nodes near a running generator, and every node chained to those. */
export function poweredNodes(state: GameState): Set<number> {
  const nodes = state.wireNodes ?? [];
  const powered = new Set<number>();
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    if (n.isSolar && isSolarProducing(state)) { powered.add(i); continue; }
    if (state.env.generators.some((g) => g.on && g.fuel > 0 && Math.hypot(g.x + 0.5 - n.x, g.y + 0.5 - n.y) <= GENERATOR_RADIUS)) powered.add(i);
  }
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (let i = 0; i < nodes.length; i++) {
      if (!powered.has(i)) continue;
      for (let j = 0; j < nodes.length; j++) {
        if (!powered.has(j) && wireLinked(nodes[i]!, nodes[j]!)) { powered.add(j); expanded = true; }
      }
    }
  }
  return powered;
}

/** Two nodes share a cable when within WIRE_REACH tiles and at most one storey apart. */
export function wireLinked(a: WireNode, b: WireNode): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= WIRE_REACH && Math.abs(a.z - b.z) <= 1;
}

export function isWiredPowered(state: GameState, x: number, y: number, z = 0): boolean {
  if (!state.wireNodes || state.wireNodes.length === 0) return false;
  for (const idx of poweredNodes(state)) {
    const pn = state.wireNodes[idx]!;
    if (Math.hypot(pn.x + 0.5 - x, pn.y + 0.5 - y) <= POWER_PROPAGATION_RADIUS && Math.abs(pn.z - z) <= 1) return true;
  }
  return false;
}

/** A circle that has electricity: around a running generator, or a live wire node / solar panel. */
export interface PowerArea { x: number; y: number; z: number; r: number; generator: boolean }

/** Every powered circle right now (centres in world tiles). Anything inside one has electricity. */
export function powerAreas(state: GameState): PowerArea[] {
  return powerState(state).areas;
}

/** Is tile (x, y, z) inside power circle a? Generators reach every storey, wire one storey up / down. */
export function inPowerArea(a: PowerArea, x: number, y: number, z: number): boolean {
  return (a.generator || Math.abs(a.z - z) <= 1) && Math.hypot(a.x - x, a.y - y) <= a.r;
}

interface PowerCache { key: string; areas: PowerArea[]; buildings: Set<number> }
const powerCache = new WeakMap<GameState, PowerCache>();

/**
 * Power circles plus every building one of them touches: if any tile of a building
 * is inside a circle the whole building (all rooms, all floors) has electricity.
 * Cached until the tick, the wire nodes, running generators or daylight change.
 */
export function powerState(state: GameState): { areas: PowerArea[]; buildings: Set<number> } {
  const gens = state.env.generators.filter((g) => g.on && g.fuel > 0);
  const key = `${state.tick}|${state.wireNodes?.length ?? 0}|${gens.map((g) => `${g.x},${g.y},${g.z}`).join(';')}|${isSolarProducing(state)}`;
  const hit = powerCache.get(state);
  if (hit && hit.key === key) return hit;
  const areas = collectAreas(state, gens);
  const buildings = new Set<number>();
  for (const a of areas) buildingsInArea(state, a, buildings);
  const out = { key, areas, buildings };
  powerCache.set(state, out);
  return out;
}

/** Add the id of every building with any part of a tile inside circle a to `out` (returned for chaining). */
export function buildingsInArea(state: GameState, a: PowerArea, out = new Set<number>()): Set<number> {
  const w = state.world;
  for (let z = 0; z < w.levels; z++) {
    if (!a.generator && Math.abs(a.z - z) > 1) continue;
    for (let y = Math.floor(a.y - a.r); y <= Math.ceil(a.y + a.r); y++) {
      for (let x = Math.floor(a.x - a.r); x <= Math.ceil(a.x + a.r); x++) {
        // Distance from the centre to the nearest point of the tile: the circle touches it.
        if (Math.hypot(Math.max(x - a.x, 0, a.x - x - 1), Math.max(y - a.y, 0, a.y - y - 1)) > a.r) continue;
        const b = w.get('buildingId', x, y, z);
        if (b !== 0) out.add(b);
      }
    }
  }
  return out;
}

function collectAreas(state: GameState, gens: GameState['env']['generators']): PowerArea[] {
  const out: PowerArea[] = gens
    .map((g) => ({ x: g.x + 0.5, y: g.y + 0.5, z: g.z, r: GENERATOR_RADIUS, generator: true }));
  for (const i of poweredNodes(state)) {
    const n = state.wireNodes[i]!;
    out.push({ x: n.x + 0.5, y: n.y + 0.5, z: n.z, r: POWER_PROPAGATION_RADIUS, generator: false });
  }
  return out;
}

/** HUD name for a placed node: what it is and whether it carries power right now. */
export function wireNodeLabel(state: GameState, index: number): string {
  const on = poweredNodes(state).has(index);
  if (state.wireNodes[index]?.isSolar) return `Solar panel (${on ? 'producing: powers 5 tiles around it, any building they touch, and wire within 8' : 'no sun right now'})`;
  return `Copper wire node (${on ? 'powered: everything within 5 tiles and any building that circle touches' : 'no power: link it within 8 tiles of a generator, solar panel or live node'})`;
}

/** The tile directly in front of the human (never the one they stand on). */
function tileInFront(h: Human): { x: number; y: number; z: number } {
  const a = h.actor;
  const own = { x: Math.floor(a.pos.x), y: Math.floor(a.pos.y) };
  for (const reach of [0.9, 1.3]) {
    const x = Math.floor(a.pos.x + a.facing.x * reach);
    const y = Math.floor(a.pos.y + a.facing.y * reach);
    if (x !== own.x || y !== own.y) return { x, y, z: viewLevel(a) };
  }
  return { ...own, z: viewLevel(a) };
}

/** Why a node cannot go on tile t (null = it can): free floor, no node already there. */
export function wirePlacementProblem(state: GameState, t: { x: number; y: number; z: number }): string | null {
  if (state.wireNodes.some((n) => n.x === t.x && n.y === t.y && n.z === t.z)) return 'one is already there';
  if (!tileWalkable(state.world, t.x, t.y, t.z) || state.world.get('furnitureId', t.x, t.y, t.z) !== 0) return 'no free floor there';
  return null;
}

/** Install a solar panel or lay a copper wire node on tile `at` (a clicked tile), or on the free tile in front. */
export function placeWireNode(ctx: SimContext, h: Human, isSolar = false, at?: { x: number; y: number; z: number }): boolean {
  const item = isSolar ? 'SolarPanel' : 'CopperWire';
  const what = isSolar ? 'solar panel' : 'copper wire node';
  if (countOf(h.inventory.items, item) < 1) {
    message(ctx, `You need ${isSolar ? 'a Solar Panel' : 'Copper Wire'} to place a ${what}.`, 'warn');
    return false;
  }
  const s = ctx.state;
  const t = at ?? tileInFront(h);
  const problem = wirePlacementProblem(s, t);
  if (problem) {
    message(ctx, `Can't place the ${what} there: ${problem}.`, 'warn');
    return false;
  }
  removeItem(h.inventory.items, item, 1);
  const node: WireNode = { x: t.x, y: t.y, z: t.z, isSolar };
  s.wireNodes.push(node);
  emitSound(ctx, h.actor.pos, 'HAMMERING', h.actor.id, 8);
  const links = s.wireNodes.filter((n) => n !== node && wireLinked(n, node)).length;
  const reach = isSolar ? 'In daylight it powers 5 tiles around it (and any building they touch) and feeds wire within 8' : 'It links to nodes within 8 tiles and powers 5 tiles around it, plus any building they touch';
  message(ctx, `Placed a ${what}${at ? '' : ' in front of you'}. ${reach}; linked to ${links} node${links === 1 ? '' : 's'}.`, 'good');
  return true;
}

export function updateElectrifiedFences(ctx: SimContext): void {
  const s = ctx.state;
  for (const item of s.containers) {
    if (item.name !== 'Electrified Fence Grid') continue;
    if (!isPowered(s, item.x + 0.5, item.y + 0.5, item.z)) continue;
    for (const z of s.zombies) {
      if (z.actor.dead || viewLevel(z.actor) !== item.z) continue;
      if (Math.hypot(z.actor.pos.x - (item.x + 0.5), z.actor.pos.y - (item.y + 0.5)) <= 0.8) {
        damageZombie(ctx, z, 3.0, -1, 1.0);
        knockDown(z);
        emitSound(ctx, z.actor.pos, 'FIRECRACKER', -1, 15);
      }
    }
  }
}
