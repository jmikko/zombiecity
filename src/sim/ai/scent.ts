import { dist } from '../../core/vec';
import type { SimContext } from '../context';
import type { GameState } from '../game_state';
import { isBleeding } from '../entities/body_health';
import { viewLevel } from '../entities/actor';
import { isSnowing } from '../world/seasons';
import { outdoorTemperature } from '../world/environment';
import { gutsMasked } from '../entities/guts';

/**
 * Invisible scent trail dropped by the player.
 * Scent nodes linger for 90 sim-seconds (×2 if bleeding, ×0.5 in heavy rain).
 * Zombies within 2 tiles of a scent node follow the newest scent when target is lost.
 */

export interface ScentNode {
  x: number;
  y: number;
  z: number;
  age: number;      // sim seconds
  maxAge: number;   // sim seconds
}

export const MAX_SCENT_NODES = 64;
export const SCENT_SPACING = 1.0;
export const BASE_SCENT_LIFETIME = 90;
export const SCENT_SENSE_RANGE = 2.0;

export function updateScent(ctx: SimContext, dtSim: number): void {
  const s = ctx.state;
  s.scentTrail ??= [];

  // Age existing nodes
  for (const n of s.scentTrail) n.age += dtSim;
  s.scentTrail = s.scentTrail.filter((n) => n.age < n.maxAge);

  const p = s.player;
  if (p.actor.dead || gutsMasked(p)) return;

  const pz = viewLevel(p.actor);
  const last = s.scentTrail[s.scentTrail.length - 1];
  const shouldDrop = !last || last.z !== pz || dist(p.actor.pos.x, p.actor.pos.y, last.x, last.y) >= SCENT_SPACING;

  if (shouldDrop) {
    const bleeding = isBleeding(p.body);
    const snowing = s.env.living && isSnowing(s.env, outdoorTemperature(s.env, s.clock));
    const raining = !snowing && s.env.weather.rain > 0.2;
    const maxAge = BASE_SCENT_LIFETIME * (bleeding ? 2 : 1) * (snowing ? 2 : raining ? 0.5 : 1);

    s.scentTrail.push({
      x: p.actor.pos.x,
      y: p.actor.pos.y,
      z: pz,
      age: 0,
      maxAge,
    });

    if (s.scentTrail.length > MAX_SCENT_NODES) {
      s.scentTrail.shift();
    }
  }
}

/** Find the newest scent node within range of a location on the same floor. */
export function findScentNear(state: GameState, x: number, y: number, z: number, range = SCENT_SENSE_RANGE): ScentNode | null {
  if (!state.scentTrail || state.scentTrail.length === 0) return null;
  let newest: ScentNode | null = null;

  for (const n of state.scentTrail) {
    if (n.z !== z) continue;
    if (dist(x, y, n.x, n.y) <= range) {
      if (!newest || n.age < newest.age) {
        newest = n;
      }
    }
  }

  return newest;
}
