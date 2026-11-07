import type { SimContext } from '../context';
import type { GameState, Human, ZombieState } from '../game_state';
import { allocId, findZombie } from '../game_state';
import { OUTFITS, OUTFITS_BY_BUILDING, ROLE_SHARE_INSIDE, ROLE_SHARE_NEARBY } from '../../data/outfits_registry';
import { addItem, type ItemStack } from '../entities/inventory';
import { countyPlan, sectorAt, SECTOR_SIZE } from './county/county_plan';
import { storyHash, storyRoll, type ZombieOutfit } from './story_types';
import { inRect } from './world_builder';

/**
 * Zombie outfits by location: the dead inside (or just outside) a work building
 * wear its role — scrubs at the hospital, uniforms at the police station,
 * turnout gear at the fire station, fatigues on the base, overalls on farms.
 * Outfits drive the actor art, a role-appropriate pocket drop on death and,
 * for firefighters, resistance to fire. Chosen by position hash: no RNG draws.
 */

const NEAR = 5;

export function outfitAt(state: GameState, x: number, y: number): ZombieOutfit | undefined {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const salt = (state.seed ^ 0x6f75) >>> 0;
  const roll = storyRoll(salt, tx, ty, 1);
  const pick = (roles: ZombieOutfit[]): ZombieOutfit => roles[storyHash(salt, tx, ty, 2) % roles.length] as ZombieOutfit;
  let near: ZombieOutfit[] | null = null;
  for (const b of state.buildings) {
    const roles = OUTFITS_BY_BUILDING[b.kind];
    if (!roles) continue;
    const r = b.rect;
    if (inRect(r, tx, ty)) return roll < ROLE_SHARE_INSIDE ? pick(roles) : undefined;
    if (!near && tx >= r.x0 - NEAR && tx < r.x1 + NEAR && ty >= r.y0 - NEAR && ty < r.y1 + NEAR) near = roles;
  }
  if (near && roll < ROLE_SHARE_NEARBY) return pick(near);
  if (state.stream) {
    const sp = sectorAt(countyPlan(state.seed), Math.floor(tx / SECTOR_SIZE), Math.floor(ty / SECTOR_SIZE));
    if (sp?.kind === 'MILITARY' && roll < 0.6) return 'SOLDIER';
    if (sp?.kind === 'FARM' && roll < 0.35) return 'FARMER';
    if (sp?.kind === 'PRISON' && roll < 0.65) return roll < 0.5 ? 'INMATE' : 'POLICE';
  }
  return undefined;
}

/** Fire damage multiplier for a zombie (firefighters in turnout gear burn slowly). */
export function zombieFireMult(z: ZombieState): number {
  return z.outfit ? OUTFITS[z.outfit].fireMult ?? 1 : 1;
}

/** Fire damage multiplier for a human: a worn turnout coat halves burns. */
export function humanFireMult(h: Human): number {
  return h.worn.TORSO?.itemId === 'TurnoutCoat' ? 0.5 : 1;
}

/** Pocket loot a dead zombie of this outfit leaves (deterministic per zombie id). */
export function outfitDrops(state: GameState, z: ZombieState): ItemStack[] {
  if (!z.outfit) return [];
  const def = OUTFITS[z.outfit];
  const salt = (state.seed ^ 0x64726f70) >>> 0;
  if (def.drops.length === 0 || storyRoll(salt, z.actor.id) >= def.dropChance) return [];
  let total = 0;
  for (const d of def.drops) total += d.weight;
  let r = storyRoll(salt, z.actor.id, 7) * total;
  const d = def.drops.find((it) => (r -= it.weight) < 0) ?? def.drops[def.drops.length - 1]!;
  const out: ItemStack[] = [];
  addItem(out, d.itemId, d.min + (storyHash(salt, z.actor.id, 9) % (d.max - d.min + 1)));
  return out;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** On death: a reanimated survivor drops everything it carried; a worker sometimes leaves pocket loot. */
export function attachOutfits(ctx: SimContext): void {
  ctx.bus.on('ZOMBIE_KILLED', (e) => {
    const s = ctx.state;
    const z = findZombie(s, e.zombieId);
    if (!z) return;
    const carried = z.carried ?? [];
    const items = carried.length > 0 ? carried.map((it) => ({ ...it })) : outfitDrops(s, z);
    z.carried = undefined;
    if (items.length === 0) return;
    const name = carried.length > 0 ? (z.former && z.former.role !== 'PLAYER' ? `Remains of ${z.former.name}` : 'Remains of a survivor') : `${cap(OUTFITS[z.outfit as ZombieOutfit].name)}'s pockets`;
    s.containers.push({
      id: allocId(s), x: Math.floor(z.actor.pos.x), y: Math.floor(z.actor.pos.y), z: z.actor.level, name, items, searched: false,
    });
  });
}
