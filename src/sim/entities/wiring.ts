import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { GameState, Human } from '../game_state';
import { countOf, removeItem } from './inventory';
import { viewLevel } from './actor';
import { damageZombie, knockDown } from '../combat/damage';
import { GENERATOR_RADIUS, isPowered } from '../world/environment';
import { getTimeOfDay } from '../../core/clock';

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

export function isWiredPowered(state: GameState, x: number, y: number, z = 0): boolean {
  if (!state.wireNodes || state.wireNodes.length === 0) return false;
  const nodes = state.wireNodes;
  const powered = new Set<number>();

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    if (n.isSolar && isSolarProducing(state)) {
      powered.add(i);
      continue;
    }
    for (const g of state.env.generators) {
      if (g.on && g.fuel > 0 && Math.hypot(g.x + 0.5 - n.x, g.y + 0.5 - n.y) <= GENERATOR_RADIUS) {
        powered.add(i);
        break;
      }
    }
  }

  let expanded = true;
  while (expanded) {
    expanded = false;
    for (let i = 0; i < nodes.length; i++) {
      if (!powered.has(i)) continue;
      const ni = nodes[i]!;
      for (let j = 0; j < nodes.length; j++) {
        if (powered.has(j)) continue;
        const nj = nodes[j]!;
        if (Math.hypot(ni.x - nj.x, ni.y - nj.y) <= WIRE_REACH && Math.abs(ni.z - nj.z) <= 1) {
          powered.add(j);
          expanded = true;
        }
      }
    }
  }

  for (const idx of powered) {
    const pn = nodes[idx]!;
    if (Math.hypot(pn.x - x, pn.y - y) <= POWER_PROPAGATION_RADIUS && Math.abs(pn.z - z) <= 1) {
      return true;
    }
  }
  return false;
}

export function placeWireNode(ctx: SimContext, h: Human, isSolar = false): boolean {
  const item = isSolar ? 'SolarPanel' : 'CopperWire';
  if (countOf(h.inventory.items, item) < 1) {
    message(ctx, `You need ${item} to place an electrical node.`, 'warn');
    return false;
  }
  const a = h.actor;
  const tx = Math.floor(a.pos.x + a.facing.x * 0.8);
  const ty = Math.floor(a.pos.y + a.facing.y * 0.8);
  const tz = viewLevel(a);

  removeItem(h.inventory.items, item, 1);
  ctx.state.wireNodes.push({ x: tx, y: ty, z: tz, isSolar });
  emitSound(ctx, a.pos, 'HAMMERING', a.id, 8);
  message(ctx, `Installed ${isSolar ? 'Solar Panel' : 'Copper Wire line'}.`, 'good');
  return true;
}

export function updateElectrifiedFences(ctx: SimContext): void {
  const s = ctx.state;
  for (const item of s.containers) {
    if (item.name !== 'Electrified Fence Grid') continue;
    if (!isPowered(s, item.x, item.y)) continue;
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
