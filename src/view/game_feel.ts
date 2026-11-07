import type { Simulation } from '../sim/sim_loop';
import type { GameState } from '../sim/game_state';
import { viewLevel } from '../sim/entities/actor';

/**
 * PURE game-feel helpers (no Pixi, no DOM): hit-stop and the "something is
 * close" heartbeat. View-only — they never feed back into the simulation,
 * which still steps exactly the same ticks with the same intents.
 *
 *  - Hit-stop: the sim clock holds for a few frames when your blow lands
 *    (longer on a kill or a stomp), so hits feel heavy.
 *  - Unseen threat: a zombie hunting you within a few tiles that you cannot
 *    see raises a 0..1 tension level that drives a heartbeat and a vignette.
 */

export const HIT_STOP = { hit: 0.04, kill: 0.075, stomp: 0.09, shotKill: 0.05 } as const;
/** Never hold longer than this in one go (chained hits don't stack up). */
export const HIT_STOP_MAX = 0.12;

export class HitStop {
  private left = 0;
  enabled = true;

  attach(sim: Simulation): void {
    this.left = 0;
    const me = (id: number): boolean => id === sim.state.player.actor.id;
    sim.bus.on('MELEE_HIT', (e) => { if (me(e.attackerId)) this.add(e.killed ? HIT_STOP.kill : HIT_STOP.hit); });
    sim.bus.on('STOMP', (e) => { if (me(e.attackerId)) this.add(HIT_STOP.stomp); });
    sim.bus.on('SHOT_HIT', (e) => { if (me(e.shooterId) && e.killed) this.add(HIT_STOP.shotKill); });
  }

  add(s: number): void {
    if (this.enabled) this.left = Math.min(HIT_STOP_MAX, Math.max(this.left, s));
  }

  /** Time scale for this frame: 0 while holding, else 1. Consumes `dt` of the hold. */
  scale(dt: number): number {
    if (this.left <= 0) return 1;
    this.left -= dt;
    return 0;
  }

  get holding(): boolean {
    return this.left > 0;
  }
}

export const THREAT_RANGE = 5;
const HUNTING = new Set(['PURSUE', 'ATTACK', 'INVESTIGATE_SOUND', 'BASH']);

/**
 * 0..1: how close the nearest unseen zombie that is after you (or investigating
 * near you) is. 1 = right beside you, 0 = none within THREAT_RANGE.
 */
export function unseenThreat(state: GameState, isVisible: (x: number, y: number, z: number) => boolean): number {
  const p = state.player;
  if (p.actor.dead || p.sleeping) return 0;
  const lvl = viewLevel(p.actor);
  let best = THREAT_RANGE;
  for (const z of state.zombies) {
    if (z.actor.dead || !HUNTING.has(z.ai.mode)) continue;
    if (viewLevel(z.actor) !== lvl) continue;
    const d = Math.hypot(z.actor.pos.x - p.actor.pos.x, z.actor.pos.y - p.actor.pos.y);
    if (d >= best || isVisible(z.actor.pos.x, z.actor.pos.y, lvl)) continue;
    best = d;
  }
  return best >= THREAT_RANGE ? 0 : 1 - best / THREAT_RANGE;
}

/** Seconds between heartbeats at tension `k` (0..1): ~1.1 s calm → 0.45 s right beside you. */
export const heartbeatInterval = (k: number): number => 1.1 - 0.65 * Math.min(1, Math.max(0, k));

/** Smooth a tension value toward its target (fast attack, slow release). */
export function easeTension(cur: number, target: number, dt: number): number {
  const rate = target > cur ? 6 : 1.2;
  return cur + (target - cur) * Math.min(1, rate * dt);
}
