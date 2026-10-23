import type { Vec3 } from '../../core/types';
import type { SimContext } from '../context';
import { message } from '../context';

export type FactionKind = 'RAIDERS' | 'MILITIA' | 'COMMUNE';

export interface FactionState {
  id: string;
  name: string;
  kind: FactionKind;
  homePos: Vec3;
  memberCount: number;
  foodStock: number;
  stance: number; // -100..100
  scoutTimer: number; // game seconds until next scout party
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
    // Raiders scout parties
    if (f.kind === 'RAIDERS' && f.scoutTimer <= 0) {
      f.scoutTimer = ctx.state.rng.range(3, 5) * 86400;
      if (f.stance < 0) {
        message(ctx, `${f.name} scouts have been spotted nearby!`, 'warn');
      }
    }
  }
}
