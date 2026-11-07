import { SeenState } from '../../core/types';
import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, Human, NpcState, ZombieState } from '../game_state';
import { findZombie } from '../game_state';
import { ITEMS } from '../../data/items_registry';
import { WEAR_SLOTS } from '../../data/item_types';
import { addItem, addStack, type ItemStack } from '../entities/inventory';
import { spawnZombie } from '../spawn_entities';
import { pushRunLog } from '../run_log';
import { storyHash } from './story_types';

/**
 * The fallen rise. A survivor — trader, cautious loner, raider or your own
 * companion — who is killed by the dead or dies infected does not stay down:
 * after 12–30 sim seconds the body gets up as a shambler in their own clothes,
 * still carrying their gear. You can stomp it before it rises. The first time
 * you see it you recognise them; putting them down is logged and leaves
 * "Remains of <name>" with everything they had.
 */

/** Who a zombie used to be (absent for ordinary zombies). `role` picks the clothes in the view. */
export interface FormerSelf { id: number; name: string; role: string; seen?: boolean; companion?: boolean; }

export const RISE_MIN = 12;
export const RISE_SPREAD = 18;
const SEEN_SCAN_TICKS = 20;

export function infectedHuman(h: Human): boolean {
  return h.body.zombieInfected || h.vitals.zombieInfection > 0;
}

/** Will this NPC's body rise? Killed by a zombie, or dead while infected. */
export function willRise(state: GameState, h: Human, cause: string): boolean {
  if (state.mapKind === 'tutorial') return false;
  return infectedHuman(h) || cause.startsWith('Killed by a ');
}

/** Everything an NPC carries and wears, plus the rounds in their gun; empties them. */
export function gearOf(h: Human): ItemStack[] {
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

/** Turn a dead NPC's body into a prone zombie that will get up shortly. */
export function riseAsZombie(state: GameState, n: NpcState): ZombieState {
  const a = n.actor;
  const z = spawnZombie(state, 'SHAMBLER', { x: a.pos.x, y: a.pos.y, z: Math.round(a.pos.z) }, false);
  z.outfit = 'SURVIVOR';
  z.carried = gearOf(n);
  z.former = { id: a.id, name: n.name, role: n.hostile ? 'HOSTILE_RAIDER' : n.archetype, ...(n.companion ? { companion: true } : {}) };
  z.actor.facing = { ...a.facing };
  z.actor.proneTimer = RISE_MIN + (storyHash(state.seed, z.actor.id, 0x72697365) % (RISE_SPREAD * 10)) / 10;
  z.attackWindup = 0;
  z.ai.resumeMode = 'WANDER';
  z.ai.mode = 'PRONE';
  return z;
}

export function attachFallen(ctx: SimContext): void {
  ctx.bus.on('ZOMBIE_KILLED', (e) => {
    const s = ctx.state;
    const z = findZombie(s, e.zombieId);
    const f = z?.former;
    if (!f) return;
    if (e.killerId === s.player.actor.id) {
      message(ctx, f.companion ? `You put ${f.name} to rest. They deserved better.` : `You put ${f.name} down for good.`, 'info');
      pushRunLog(s, 'MILESTONE', `Put down ${f.name}, risen as one of them`);
    }
  });
}

const visible = (s: GameState, z: ZombieState): boolean =>
  s.world.seen(Math.floor(z.actor.pos.x), Math.floor(z.actor.pos.y), z.actor.level) === SeenState.VISIBLE;

/** Recognition: the first time you see a risen survivor, say who it was. */
export function updateFallen(ctx: SimContext): void {
  const s = ctx.state;
  if (s.tick % SEEN_SCAN_TICKS !== 0 || s.player.actor.dead) return;
  for (const z of s.zombies) {
    const f = z.former;
    if (!f || f.seen || z.actor.dead || f.id === s.player.actor.id) continue;
    if (f.role === 'PLAYER') {
      if (!visible(s, z)) continue;
      f.seen = true;
      message(ctx, 'That one is wearing your old clothes — the survivor you used to be. Everything you carried is still on it.', 'warn');
      continue;
    }
    if (!visible(s, z)) continue;
    f.seen = true;
    const rising = z.ai.mode === 'PRONE';
    message(ctx, f.companion
      ? (rising ? `${f.name}'s body twitches… Put them down before they get up.` : `That's ${f.name}. Or what is left of them.`)
      : (rising ? `The body of ${f.name} is stirring.` : `${f.name} is one of them now — and still wearing their gear.`), 'warn');
    if (f.companion) pushRunLog(s, 'MILESTONE', `Met ${f.name} again, risen`);
  }
}
