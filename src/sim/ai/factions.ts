import type { Vec3 } from '../../core/types';
import type { SimContext } from '../context';
import { message } from '../context';
import type { FactionJob } from './faction_jobs';
import type { SiegeState } from './raider_siege';
import { updateFactionBases, attachFactionHooks } from './faction_bases';
import { restockFactionTraders } from './faction_trade';
import { updateFactionJobs, attachJobHooks } from './faction_jobs';
import { scoutForSiege, updateSiege } from './raider_siege';

export type FactionKind = 'RAIDERS' | 'MILITIA' | 'COMMUNE';

/** A faction's home turf: the territory drawn on the map and the camp where its people stay. */
export interface FactionBase {
  name: string;
  x: number; y: number; z: number;               // camp anchor (guards stand around it)
  x0: number; y0: number; x1: number; y1: number; // territory rectangle (half-open)
}

export interface FactionState {
  id: string;
  name: string;
  kind: FactionKind;
  homePos: Vec3;
  memberCount: number;
  foodStock: number;
  stance: number; // -100..100
  scoutTimer: number; // game seconds until next scout party
  /** Home territory (null = this map has none). Planned once per game. */
  base?: FactionBase | null;
  discovered?: boolean;
  /** Guards and trader placed at the camp (true also when the new game asked for no NPCs). */
  garrisoned?: boolean;
  restockAt?: number;          // game seconds of the next trader restock
  job?: FactionJob | null;
  jobsDone?: number;
  lastAggroAt?: number;        // game seconds of the last stance hit for attacking members
  siege?: SiegeState | null;
}

export function createDefaultFactions(): FactionState[] {
  return [
    {
      id: 'raiders',
      name: 'Black Skull Raiders',
      kind: 'RAIDERS',
      homePos: { x: 80, y: 80, z: 0 },
      memberCount: 8,
      foodStock: 12,
      stance: -60,
      scoutTimer: 3 * 86400,
    },
    {
      id: 'militia',
      name: 'County Defense Militia',
      kind: 'MILITIA',
      homePos: { x: 45, y: 45, z: 0 },
      memberCount: 6,
      foodStock: 20,
      stance: 0,
      scoutTimer: 5 * 86400,
    },
    {
      id: 'commune',
      name: 'Green River Commune',
      kind: 'COMMUNE',
      homePos: { x: 20, y: 70, z: 0 },
      memberCount: 10,
      foodStock: 35,
      stance: 25,
      scoutTimer: 7 * 86400,
    },
  ];
}

/** Stance at or below this: members shoot on sight. */
export const HOSTILE_STANCE = -40;
/** Stance needed to trade with a faction's people. */
export const TRADE_STANCE = 0;
/** Stance needed to be allowed to rest at a faction's camp. */
export const REST_STANCE = 25;

export function factionById(state: { factions?: FactionState[] }, id: string | undefined): FactionState | undefined {
  return id === undefined ? undefined : state.factions?.find((f) => f.id === id);
}

export function stanceLabel(stance: number): string {
  return stance <= HOSTILE_STANCE ? 'Hostile' : stance < TRADE_STANCE ? 'Wary' : stance < REST_STANCE ? 'Neutral' : stance < 60 ? 'Friendly' : 'Allied';
}

export function adjustFactionStance(
  ctx: SimContext,
  factionId: string,
  delta: number,
  reason?: string,
): void {
  const f = ctx.state.factions?.find((it) => it.id === factionId);
  if (!f) return;
  const before = f.stance;
  f.stance = Math.max(-100, Math.min(100, f.stance + delta));
  if (reason) {
    const tone = delta > 0 ? 'good' : 'warn';
    message(ctx, `${f.name} stance: ${f.stance > before ? '+' : ''}${delta} (${f.stance}). ${reason}`, tone);
  }
}

/** Bus hooks: attacking members costs stance; kills count toward clear-the-nest jobs. */
export function attachFactions(ctx: SimContext): void {
  attachFactionHooks(ctx);
  attachJobHooks(ctx);
}

export function updateFactions(ctx: SimContext, dtGameSeconds: number): void {
  if (!ctx.state.factions) return;
  for (const f of ctx.state.factions) {
    f.scoutTimer = Math.max(0, f.scoutTimer - dtGameSeconds);
    // Every 2 days (172800 s): growth if food is sufficient
    if (ctx.state.clock.totalSeconds % 172800 < dtGameSeconds) {
      if (f.foodStock >= f.memberCount) {
        f.memberCount += 1;
        f.foodStock -= 2;
      }
    }
    // Raiders scout parties: a high-heat player base is marked for a siege.
    if (f.kind === 'RAIDERS' && f.scoutTimer <= 0) {
      f.scoutTimer = ctx.state.rng.range(3, 5) * 86400;
      if (f.stance < 0) {
        message(ctx, `${f.name} scouts have been spotted nearby!`, 'warn');
        scoutForSiege(ctx, f);
      }
    }
  }
  updateFactionBases(ctx);
  restockFactionTraders(ctx);
  updateFactionJobs(ctx);
  updateSiege(ctx);
}
