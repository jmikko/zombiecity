import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, NpcState } from '../game_state';
import { findZombie } from '../game_state';
import { addItem, removeItem, type ItemStack } from '../entities/inventory';
import { ITEMS } from '../../data/items_registry';
import { dist } from '../../core/vec';
import { nearestNode } from './pathfinder';
import { spawnZombie } from '../spawn_entities';
import { canTrade } from './npc_trade';
import { adjustFactionStance, factionById, type FactionKind, type FactionState } from './factions';
import { spawnFactionMember } from './faction_bases';

/**
 * Simple faction jobs handed out by a faction's people (T → "Ask for work"):
 * deliver food / medicine, clear the zombies around a spot, or find a missing
 * member. Kinds cycle deterministically; places come from the sim RNG.
 * One job per faction; turn it in with the same button for stance + items.
 */

export type FactionJobKind = 'DELIVER' | 'CLEAR' | 'FIND';
export type JobGoods = 'FOOD' | 'MEDICINE';

export interface FactionJob {
  kind: FactionJobKind;
  factionId: string;
  title: string;
  goods?: JobGoods;
  count?: number;
  x?: number; y?: number; z?: number;
  kills?: number;
  needKills?: number;
  npcId?: number;
  found?: boolean;
  rewardStance: number;
  reward: ItemStack[];
  issuedAt: number;
}

export const CLEAR_RADIUS = 12;
export const CLEAR_KILLS = 5;
export const FIND_REACH = 3;
const KINDS: FactionJobKind[] = ['DELIVER', 'CLEAR', 'FIND'];
const REWARDS: Record<FactionKind, ItemStack[]> = {
  COMMUNE: [{ itemId: 'Bread', count: 2 }, { itemId: 'SeedsTomato', count: 2 }, { itemId: 'Bandage', count: 1 }],
  MILITIA: [{ itemId: 'Ammo9mm', count: 12 }, { itemId: 'Bandage', count: 2 }],
  RAIDERS: [{ itemId: 'Cigarettes', count: 2 }],
};

const goodsOf = (id: string): JobGoods | null => {
  const c = ITEMS.get(id)?.category;
  return c === 'FOOD' ? 'FOOD' : c === 'MEDICAL' ? 'MEDICINE' : null;
};

export function goodsCount(items: readonly ItemStack[], goods: JobGoods): number {
  return items.reduce((n, s) => n + (goodsOf(s.itemId) === goods ? s.count : 0), 0);
}

/** Where a job happens: a walkable ground tile 25–45 tiles from the faction camp. */
function jobSpot(state: GameState, f: FactionState): [number, number, number] | null {
  const b = f.base;
  if (!b) return null;
  for (let i = 0; i < 12; i++) {
    const ang = state.rng.range(0, Math.PI * 2);
    const r = state.rng.range(25, 45);
    const x = Math.floor(b.x + Math.cos(ang) * r);
    const y = Math.floor(b.y + Math.sin(ang) * r);
    if (!state.world.inBounds(x, y, 0)) continue;
    const node = nearestNode(state.world, x, y, 0, 4);
    if (node) return node;
  }
  return null;
}

function newJob(ctx: SimContext, f: FactionState): FactionJob {
  const s = ctx.state;
  const kind = KINDS[(f.jobsDone ?? 0) % KINDS.length] as FactionJobKind;
  const base = { factionId: f.id, reward: REWARDS[f.kind].map((r) => ({ ...r })), issuedAt: s.clock.totalSeconds };
  const spot = kind === 'DELIVER' ? null : jobSpot(s, f);
  if (kind === 'CLEAR' && spot) {
    for (let i = 0; i < CLEAR_KILLS + 1; i++) {
      spawnZombie(s, 'SHAMBLER', { x: spot[0] + 0.5 + s.rng.range(-3, 3), y: spot[1] + 0.5 + s.rng.range(-3, 3), z: spot[2] }, true);
    }
    return { ...base, kind, title: `Clear the infected nesting ${Math.round(dist(spot[0], spot[1], f.homePos.x, f.homePos.y))} tiles from camp`,
      x: spot[0] + 0.5, y: spot[1] + 0.5, z: spot[2], kills: 0, needKills: CLEAR_KILLS, rewardStance: 15 };
  }
  if (kind === 'FIND' && spot) {
    const n = spawnFactionMember(s, f, 'CAUTIOUS_NEUTRAL', `Missing ${f.kind === 'MILITIA' ? 'Militia' : 'Commune'} member`, spot);
    n.home = { x: spot[0] + 0.5, y: spot[1] + 0.5, z: spot[2] };
    return { ...base, kind, title: `Find ${n.name.split(' (')[0]}, who never came back from a supply run`,
      x: n.home.x, y: n.home.y, z: n.home.z, npcId: n.actor.id, found: false, rewardStance: 18 };
  }
  const goods: JobGoods = f.kind === 'MILITIA' ? 'MEDICINE' : 'FOOD';
  const count = s.rng.int(3, 5);
  return { ...base, kind: 'DELIVER', title: `Bring ${count} ${goods === 'FOOD' ? 'food items' : 'medical supplies'}`, goods, count, rewardStance: 12 };
}

export function jobComplete(state: GameState, job: FactionJob): boolean {
  if (job.kind === 'DELIVER') return goodsCount(state.player.inventory.items, job.goods ?? 'FOOD') >= (job.count ?? 1);
  if (job.kind === 'CLEAR') return (job.kills ?? 0) >= (job.needKills ?? CLEAR_KILLS);
  return job.found === true;
}

export function jobProgress(state: GameState, job: FactionJob): string {
  if (job.kind === 'DELIVER') return `${Math.min(job.count ?? 0, goodsCount(state.player.inventory.items, job.goods ?? 'FOOD'))} / ${job.count} carried`;
  if (job.kind === 'CLEAR') return `${job.kills ?? 0} / ${job.needKills} killed`;
  return job.found ? 'found — report back' : 'still missing';
}

/** Talk-panel button: ask a faction member for work, or turn the current job in. */
export function factionJobAction(ctx: SimContext, npcId: number): boolean {
  const s = ctx.state;
  const n = s.npcs.find((it) => it.actor.id === npcId);
  const f = factionById(s, n?.factionId);
  if (!n || !f || n.companion || !canTrade(s, n) || f.kind === 'RAIDERS') {
    message(ctx, 'Nobody here has work for you.', 'warn');
    return false;
  }
  const job = f.job;
  if (!job) {
    f.job = newJob(ctx, f);
    message(ctx, `${n.name}: "${f.job.title}. Do that and the ${f.name} won't forget it."`, 'info');
    return true;
  }
  if (!jobComplete(s, job)) {
    message(ctx, `${n.name}: "Still waiting on that job: ${job.title} (${jobProgress(s, job)})."`, 'warn');
    return false;
  }
  if (job.kind === 'DELIVER') payGoods(s.player.inventory.items, job.goods ?? 'FOOD', job.count ?? 1, f);
  for (const r of job.reward) addItem(s.player.inventory.items, r.itemId, r.count);
  f.job = null;
  f.jobsDone = (f.jobsDone ?? 0) + 1;
  adjustFactionStance(ctx, f.id, job.rewardStance, `Job done: ${job.title}.`);
  message(ctx, `${n.name}: "Good work. Take these." (${job.reward.map((r) => `${r.count}× ${ITEMS.get(r.itemId)?.name ?? r.itemId}`).join(', ')})`, 'good');
  return true;
}

function payGoods(items: ItemStack[], goods: JobGoods, count: number, f: FactionState): void {
  let left = count;
  for (const st of [...items]) {
    if (left <= 0) break;
    if (goodsOf(st.itemId) !== goods) continue;
    const k = Math.min(left, st.count);
    removeItem(items, st.itemId, k);
    left -= k;
  }
  if (goods === 'FOOD') f.foodStock += count;
}

function findNpc(state: GameState, id: number): NpcState | undefined {
  const live = state.npcs.find((n) => n.actor.id === id);
  if (live || !state.stream) return live;
  for (const c of Object.values(state.stream.frozen)) { const n = c.npcs.find((it) => it.actor.id === id); if (n) return n; }
  return undefined;
}

/** Missing members are found when you reach them (then walk home); they can also die. */
export function updateFactionJobs(ctx: SimContext): void {
  const s = ctx.state;
  if (s.tick % 30 !== 0 || !s.factions) return;
  for (const f of s.factions) {
    const job = f.job;
    if (!job || job.kind !== 'FIND' || job.found || job.npcId === undefined) continue;
    const n = findNpc(s, job.npcId);
    if (!n || n.actor.dead) {
      f.job = null;
      adjustFactionStance(ctx, f.id, -5, `${job.title.replace(/^Find /, '').split(',')[0]} is dead. The job is off.`);
      continue;
    }
    const p = s.player.actor;
    if (dist(p.pos.x, p.pos.y, n.actor.pos.x, n.actor.pos.y) <= FIND_REACH) {
      job.found = true;
      n.home = { ...f.homePos };
      message(ctx, `${n.name}: "Thank God! Tell them I'm heading home." Report back to the ${f.name}.`, 'good');
    }
  }
}

/** Kills near a CLEAR job's spot count toward it. */
export function attachJobHooks(ctx: SimContext): void {
  ctx.bus.on('ZOMBIE_KILLED', (e) => {
    const z = findZombie(ctx.state, e.zombieId);
    if (!z || !ctx.state.factions) return;
    for (const f of ctx.state.factions) {
      const j = f.job;
      if (!j || j.kind !== 'CLEAR' || j.x === undefined || j.y === undefined || jobComplete(ctx.state, j)) continue;
      if (dist(z.actor.pos.x, z.actor.pos.y, j.x, j.y) > CLEAR_RADIUS) continue;
      j.kills = (j.kills ?? 0) + 1;
      if (jobComplete(ctx.state, j)) message(ctx, `The nest is cleared. Report back to the ${f.name}.`, 'good');
    }
  });
}
