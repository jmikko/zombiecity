import type { GameState } from './game_state';
import type { PlayerIntent } from './intent';
import { findPath, isNode, HUMAN_PATH } from './ai/pathfinder';
import { edgeBetween, edgeStructure, isEdgeOpen, barricadeHp } from './world/tile_flags';

/**
 * Path following for SurvivorBot: A* (human rules: opens doors, never bashes) to a tile, then
 * steers tile centre to tile centre, opening closed doors it meets and reporting when stuck.
 */

export type NavStatus = 'MOVING' | 'ARRIVED' | 'STUCK';

export interface Tile { x: number; y: number; z: number; }

const tileOf = (s: GameState): Tile => {
  const a = s.player.actor;
  return { x: Math.floor(a.pos.x), y: Math.floor(a.pos.y), z: a.level };
};

/** A full (not partial) path from the player to `g`, or null. */
export function pathTo(s: GameState, g: Tile): number[] | null {
  const t = tileOf(s);
  if (t.x === g.x && t.y === g.y && t.z === g.z) return [];
  if (!isNode(s.world, g.x, g.y, g.z)) return null;
  const p = findPath(s.world, t.x, t.y, t.z, g.x, g.y, g.z, HUMAN_PATH);
  if (!p || p.length < 3) return null;
  const n = p.length;
  return p[n - 3] === g.x && p[n - 2] === g.y && p[n - 1] === g.z ? p : null;
}

export class Navigator {
  goal: Tile | null = null;
  private path: number[] = [];
  private idx = 0;
  private best = Infinity;
  private stall = 0;

  /** Plans a route; false when the goal is unreachable. */
  go(s: GameState, g: Tile): boolean {
    const p = pathTo(s, g);
    if (!p) { this.goal = null; return false; }
    this.goal = g;
    this.path = p;
    this.idx = 0;
    this.best = Infinity;
    this.stall = 0;
    return true;
  }

  clear(): void { this.goal = null; this.path = []; }

  get remaining(): number { return Math.max(0, (this.path.length - this.idx) / 3); }

  /** Writes movement into the intent. */
  step(s: GameState, i: PlayerIntent, sprint = false): NavStatus {
    if (!this.goal) return 'ARRIVED';
    const a = s.player.actor;
    while (this.idx < this.path.length) {
      const nx = this.path[this.idx] + 0.5;
      const ny = this.path[this.idx + 1] + 0.5;
      const close = Math.hypot(nx - a.pos.x, ny - a.pos.y) < 0.3 && Math.abs(a.pos.z - this.path[this.idx + 2]) < 0.6;
      if (!close) break;
      this.idx += 3;
      this.best = Infinity;
      this.stall = 0;
    }
    if (this.idx >= this.path.length) { this.goal = null; return 'ARRIVED'; }
    const nx = this.path[this.idx] + 0.5;
    const ny = this.path[this.idx + 1] + 0.5;
    const d = Math.hypot(nx - a.pos.x, ny - a.pos.y);
    if (d < this.best - 0.02) { this.best = d; this.stall = 0; } else this.stall++;
    if (this.stall > 150) { this.goal = null; return 'STUCK'; }
    i.moveX = (nx - a.pos.x) / Math.max(d, 1e-6);
    i.moveY = (ny - a.pos.y) / Math.max(d, 1e-6);
    i.aimAt = { x: nx, y: ny };
    i.sprint = sprint;
    // A closed door on the next crossing: stop, face it and open it (F).
    const cx = Math.floor(a.pos.x);
    const cy = Math.floor(a.pos.y);
    const e = edgeBetween(cx, cy, this.path[this.idx], this.path[this.idx + 1], a.level);
    if (e && edgeStructure(s.world, e.x, e.y, e.z, e.edge) === 'DOOR' && !isEdgeOpen(s.world, e.x, e.y, e.z, e.edge)
      && barricadeHp(s.world, e.x, e.y, e.z, e.edge) === 0) {
      i.interact = this.stall % 40 === 5;
      if (d < 1.1) { i.moveX = 0; i.moveY = 0; }
    } else if (this.stall > 60 && this.stall % 30 === 0) {
      i.moveX += (this.stall % 60 === 0 ? 0.6 : -0.6) * i.moveY;  // sidestep corners / furniture
    }
    return 'MOVING';
  }
}
