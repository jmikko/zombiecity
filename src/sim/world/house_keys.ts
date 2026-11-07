import type { EdgeRef } from '../../core/types';
import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, Human } from '../game_state';
import { allocId, findZombie } from '../game_state';
import type { BuildingInfo } from './map_types';
import { EDGE_MASKS, edgeStructure, isLocked } from './tile_flags';
import { addItem, type ItemStack } from '../entities/inventory';
import { addMapNote } from './map_notes';
import { allContainers } from './story_stash';
import { compassWord, storyHash, storyOf, storyRoll } from './story_types';

/**
 * House keys. Now and then a zombie you put down has a house key in its pocket
 * with an address tag: the home of the person it used to be, a locked house
 * nearby. The house is pinned on your map and the owner's stash is inside.
 * F on that house's locked door with the key unlocks it quietly — no crowbar,
 * no noise, no alarm. Keys are `HouseKey` stacks whose `seed` is the building id.
 */

export const KEY_ITEM = 'HouseKey';
export const KEY_DROP_CHANCE = 0.14;
export const KEY_RANGE = 70;
const HOMES = new Set(['HOUSE', 'APARTMENTS', 'FARMHOUSE', 'CABIN', 'TRAILER']);
const STREETS = ['Elm', 'Maple', 'Oak', 'Cedar', 'Birch', 'Willow', 'Hickory', 'Walnut', 'Chestnut', 'Pine', 'Ash', 'Poplar', 'Sycamore', 'Spruce', 'Juniper', 'Laurel'];
const SUFFIX = ['Street', 'Avenue', 'Road', 'Lane', 'Drive', 'Court'];
const STASH: { itemId: string; min: number; max: number }[] = [
  { itemId: 'CannedBeans', min: 2, max: 4 }, { itemId: 'CannedSoup', min: 1, max: 3 }, { itemId: 'Ammo9mm', min: 8, max: 18 },
  { itemId: 'Bandage', min: 2, max: 4 }, { itemId: 'Painkillers', min: 1, max: 2 }, { itemId: 'Battery', min: 2, max: 3 },
  { itemId: 'Cigarettes', min: 1, max: 2 }, { itemId: 'Whiskey', min: 1, max: 1 }, { itemId: 'Antibiotics', min: 1, max: 1 },
];

export function addressOf(seed: number, b: BuildingInfo): string {
  const h = storyHash(seed, b.id, 0x61646472);
  return `${10 + (h % 190)} ${STREETS[(h >>> 8) % STREETS.length]} ${SUFFIX[(h >>> 16) % SUFFIX.length]}`;
}

/** A locked door on the building's ground floor (null if none). */
export function lockedDoorOf(state: GameState, b: BuildingInfo): EdgeRef | null {
  const w = state.world;
  for (let y = b.rect.y0; y <= b.rect.y1; y++) {
    for (let x = b.rect.x0; x <= b.rect.x1; x++) {
      for (const edge of ['N', 'W'] as const) {
        if (edgeStructure(w, x, y, 0, edge) === 'DOOR' && isLocked(w, x, y, 0, edge)) return { x, y, z: 0, edge };
      }
    }
  }
  return null;
}

/** The building a door edge belongs to (either side of it), or 0. */
export function doorBuilding(state: GameState, e: EdgeRef): number {
  const w = state.world;
  const a = w.get('buildingId', e.x, e.y, e.z);
  if (a) return a;
  return e.edge === 'N' ? w.get('buildingId', e.x, e.y - 1, e.z) : w.get('buildingId', e.x - 1, e.y, e.z);
}

const center = (b: BuildingInfo): { x: number; y: number } => ({ x: Math.floor((b.rect.x0 + b.rect.x1) / 2), y: Math.floor((b.rect.y0 + b.rect.y1) / 2) });

/** Nearest locked home within range that has no key out yet. */
export function keyTarget(state: GameState, x: number, y: number): BuildingInfo | null {
  const keyed = state.story?.keys ?? [];
  let best: BuildingInfo | null = null;
  let bd = KEY_RANGE;
  for (const b of state.buildings) {
    if (!HOMES.has(b.kind) || keyed.includes(b.id)) continue;
    const c = center(b);
    const d = Math.hypot(c.x - x, c.y - y);
    if (d >= bd || !lockedDoorOf(state, b)) continue;
    best = b;
    bd = d;
  }
  return best;
}

/** Put the owner's stash into the house's first container. */
function stockStash(state: GameState, b: BuildingInfo): void {
  const inside = allContainers(state).filter((c) => c.x >= b.rect.x0 && c.x <= b.rect.x1 && c.y >= b.rect.y0 && c.y <= b.rect.y1).sort((p, q) => p.id - q.id);
  const c = inside[storyHash(state.seed, b.id, 3) % Math.max(1, inside.length)];
  if (!c) return;
  for (let i = 0; i < 3; i++) {
    const it = STASH[storyHash(state.seed, b.id, 10 + i) % STASH.length]!;
    addItem(c.items, it.itemId, it.min + (storyHash(state.seed, b.id, 20 + i) % (it.max - it.min + 1)));
  }
}

export function attachHouseKeys(ctx: SimContext): void {
  ctx.bus.on('ZOMBIE_KILLED', (e) => {
    const s = ctx.state;
    if (e.killerId !== s.player.actor.id || s.mapKind === 'tutorial') return;
    const z = findZombie(s, e.zombieId);
    if (!z || z.former || storyRoll(s.seed, z.actor.id, 0x6b6579) >= KEY_DROP_CHANCE) return;
    const zp = z.actor.pos;
    const b = keyTarget(s, zp.x, zp.y);
    if (!b) return;
    (storyOf(s).keys ??= []).push(b.id);
    const key: ItemStack = { itemId: KEY_ITEM, count: 1, seed: b.id };
    const tx = Math.floor(zp.x);
    const ty = Math.floor(zp.y);
    const pockets = s.containers.find((c) => c.x === tx && c.y === ty && c.z === z.actor.level && !c.searched && c.id === s.nextId - 1);
    if (pockets) pockets.items.push(key);
    else s.containers.push({ id: allocId(s), x: tx, y: ty, z: z.actor.level, name: 'Pockets', items: [key], searched: false });
    stockStash(s, b);
    const addr = addressOf(s.seed, b);
    const c = center(b);
    addMapNote(s, { x: c.x, y: c.y, text: `Key: ${addr}`, icon: 'HOUSE', color: '#e8c050' });
    const d = Math.round(Math.hypot(c.x - zp.x, c.y - zp.y));
    message(ctx, `A house key glints in its pocket, tagged “${addr}” — a locked house ${compassWord(zp.x, zp.y, c.x, c.y)}, ${d} m away. Marked on your map.`, 'good');
  });
}

/** F on a locked door: does a carried key fit? Unlocks and opens it quietly. */
export function tryHouseKey(ctx: SimContext, h: Human, e: EdgeRef): boolean {
  const bid = doorBuilding(ctx.state, e);
  if (!bid || !h.inventory.items.some((it) => it.itemId === KEY_ITEM && it.seed === bid)) return false;
  const w = ctx.state.world;
  const m = EDGE_MASKS[e.edge];
  w.clearFlags(e.x, e.y, e.z, m.locked);
  w.addFlags(e.x, e.y, e.z, m.open);
  if (h === ctx.state.player) message(ctx, 'The key turns with a soft click. Whoever lived here kept something put away inside.', 'good');
  return true;
}
