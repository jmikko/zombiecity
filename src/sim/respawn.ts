import { TileFlags, type Vec3 } from '../core/types';
import type { SimContext } from './context';
import type { GameState, Human, PlayerState } from './game_state';
import { allocId } from './game_state';
import { ITEMS } from '../data/items_registry';
import { WEAR_SLOTS } from '../data/item_types';
import { addItem, addStack, type ItemStack } from './entities/inventory';
import { createPlayer, spawnZombie } from './spawn_entities';
import { knockDown } from './combat/damage';
import { createStats } from './stats';
import { tileWalkable } from './world/tile_flags';
import { revealHomeAndBlock } from './world/world_builder';
import { storyHash } from './world/story_types';

/**
 * Death and reanimation. When the player dies, everything they carried and
 * wore goes with the body: an infected body rises again ~1–2 game minutes
 * later as a zombie in the player's clothes that drops the whole kit when put
 * down; a clean body is a lootable "Body of …" container. In sandbox,
 * `respawnSurvivor` starts a fresh survivor in a safe house nearby in the
 * same, still-running world.
 */

const HOMES = ['HOUSE', 'APARTMENTS', 'FARMHOUSE', 'CABIN', 'TRAILER', 'MOTEL'];
export const RESPAWN_MIN_DIST = 20;
export const RESPAWN_MAX_DIST = 160;

/** Everything a human carries: inventory, worn gear, rounds in the gun. Empties the human. */
export function stripHuman(h: Human): ItemStack[] {
  const out: ItemStack[] = [];
  for (const s of h.inventory.items) addStack(out, s);
  for (const slot of WEAR_SLOTS) {
    const w = h.worn[slot];
    if (w) addStack(out, w);
  }
  const ammo = h.equipped ? ITEMS.get(h.equipped)?.weapon?.ammoItem : undefined;
  if (ammo && h.loadedAmmo > 0) addItem(out, ammo, h.loadedAmmo);
  h.inventory.items = [];
  h.worn = {};
  h.loadedAmmo = 0;
  return out;
}

export function isInfected(h: Human): boolean {
  return h.body.zombieInfected || h.vitals.zombieInfection > 0;
}

/** The player's death: their gear goes to the corpse, which reanimates if infected. */
export function onPlayerDeath(ctx: SimContext): void {
  const s = ctx.state;
  const p = s.player;
  if (s.mapKind === 'tutorial') return;
  const items = stripHuman(p);
  const pos = p.actor.pos;
  if (isInfected(p)) {
    const z = spawnZombie(s, 'SHAMBLER', { x: pos.x, y: pos.y, z: p.actor.level }, false);
    z.outfit = 'SURVIVOR';
    z.carried = items;
    z.former = { id: p.actor.id, name: p.name, role: 'PLAYER' };
    knockDown(z);
    z.ai.resumeMode = 'WANDER';
    z.actor.facing = { ...p.actor.facing };
    z.actor.proneTimer = 1 + (storyHash(s.seed, z.actor.id) % 100) / 100;  // 1–2 sim s = 1–2 game minutes
    return;
  }
  if (items.length > 0) {
    s.containers.push({ id: allocId(s), x: Math.floor(pos.x), y: Math.floor(pos.y), z: p.actor.level, name: 'Body of a fallen survivor', items, searched: false });
  }
}

export function attachDeath(ctx: SimContext): void {
  ctx.bus.on('ACTOR_DIED', (e) => {
    if (e.actorId === ctx.state.player.actor.id) onPlayerDeath(ctx);
  });
}

function freeInside(state: GameState, b: GameState['buildings'][number]): Vec3 | null {
  const w = state.world;
  const r = b.rect;
  for (let y = r.y0 + 1; y < r.y1 - 1; y++) {
    for (let x = r.x0 + 1; x < r.x1 - 1; x++) {
      if (!w.has(x, y, 0, TileFlags.INTERIOR_TILE) || w.has(x, y, 0, TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN)) continue;
      if (tileWalkable(w, x, y, 0) && w.get('furnitureId', x, y, 0) === 0) return { x: x + 0.5, y: y + 0.5, z: 0 };
    }
  }
  return null;
}

/** A safe house near (x, y): a home with no living zombie inside, nearest first beyond the minimum distance. */
export function findSafeHouse(state: GameState, x: number, y: number): { pos: Vec3; buildingId: number } | null {
  const occupied = (b: GameState['buildings'][number]): boolean => state.zombies.some((z) => !z.actor.dead &&
    z.actor.pos.x >= b.rect.x0 - 2 && z.actor.pos.x < b.rect.x1 + 2 && z.actor.pos.y >= b.rect.y0 - 2 && z.actor.pos.y < b.rect.y1 + 2);
  const cands = state.buildings
    .map((b) => ({ b, d: Math.hypot((b.rect.x0 + b.rect.x1) / 2 - x, (b.rect.y0 + b.rect.y1) / 2 - y) }))
    .filter((c) => HOMES.includes(c.b.kind) && c.d >= RESPAWN_MIN_DIST && c.d <= RESPAWN_MAX_DIST && !occupied(c.b))
    .sort((p, q) => p.d - q.d || p.b.id - q.b.id);
  for (const c of cands) {
    const pos = freeInside(state, c.b);
    if (pos) return { pos, buildingId: c.b.id };
  }
  return null;
}

export interface RespawnOptions { occupation?: string; traits?: string[]; }

/**
 * Pure (headless) sandbox continue: replace the dead player with a new survivor in a
 * safe house near the death spot. The world — zombies, loot, the reanimated body — is kept;
 * stats restart. Returns the new player, or null if the player is alive.
 */
export function respawnSurvivor(state: GameState, opts: RespawnOptions = {}): PlayerState | null {
  const old = state.player;
  if (!old.actor.dead) return null;
  const o = old.actor.pos;
  const home = findSafeHouse(state, o.x, o.y);
  let pos: Vec3 = home?.pos ?? { x: o.x, y: o.y, z: 0 };
  // No safe house: the nearest walkable ground tile at least RESPAWN_MIN_DIST away (ring search).
  for (let r = RESPAWN_MIN_DIST; !home && r < RESPAWN_MIN_DIST + 30; r++) {
    const ox = Math.floor(o.x);
    const oy = Math.floor(o.y);
    const t = [[ox + r, oy], [ox - r, oy], [ox, oy + r], [ox, oy - r]].find(([tx, ty]) => tileWalkable(state.world, tx as number, ty as number, 0));
    if (t) { pos = { x: (t[0] as number) + 0.5, y: (t[1] as number) + 0.5, z: 0 }; break; }
  }
  const p = createPlayer(state, pos, opts.occupation ?? 'unemployed', opts.traits ?? []);
  p.actor.facing = { x: -0.7071, y: -0.7071 };
  state.player = p;
  state.gameOver = null;
  state.stats = { ...createStats(pos.x, pos.y), startedAt: state.clock.totalSeconds };
  for (const n of state.npcs) if (n.companion) { n.companion = false; n.order = 'STAY'; }
  revealHomeAndBlock(state.world, pos, home?.buildingId ?? 0);
  return p;
}
