import type { Stance, Vec2, Vec3 } from '../../core/types';
import { normalize } from '../../core/vec';

export type ActorKind = 'PLAYER' | 'ZOMBIE' | 'NPC';

/**
 * Base spatial entity shared by the player, NPCs and zombies.
 *  - pos.x / pos.y: continuous tile units; pos.z: elevation in floors
 *    (integral except while on a staircase, where it is interpolated).
 *  - level: the integer floor used for collision while not on stairs.
 */
export interface Actor {
  id: number;
  kind: ActorKind;
  pos: Vec3;
  level: number;
  stairRun: number;      // index into WorldGrid.stairs, -1 when not on stairs
  facing: Vec2;          // unit vector
  stance: Stance;
  radius: number;
  vel: Vec2;             // tiles / sim second actually moved last tick
  push: Vec2;            // knockback impulse (tiles / sim second), decays
  proneTimer: number;    // > 0 while knocked down (sim seconds)
  dead: boolean;
}

export const ACTOR_RADIUS = 0.3;

export function createActor(id: number, kind: ActorKind, pos: Vec3, radius = ACTOR_RADIUS): Actor {
  return {
    id,
    kind,
    pos: { ...pos },
    level: Math.round(pos.z),
    stairRun: -1,
    facing: { x: 0, y: 1 },
    stance: 'STAND',
    radius,
    vel: { x: 0, y: 0 },
    push: { x: 0, y: 0 },
    proneTimer: 0,
    dead: false,
  };
}

/** Floor level the actor perceives / is rendered on (rounds elevation on stairs). */
export function viewLevel(a: Actor): number {
  return Math.round(a.pos.z);
}

export function tileOf(a: Actor): { x: number; y: number; z: number } {
  return { x: Math.floor(a.pos.x), y: Math.floor(a.pos.y), z: viewLevel(a) };
}

export function faceToward(a: Actor, tx: number, ty: number): void {
  const n = normalize(tx - a.pos.x, ty - a.pos.y);
  if (n.x !== 0 || n.y !== 0) a.facing = n;
}

export function facingAngle(a: Actor): number {
  return Math.atan2(a.facing.y, a.facing.x);
}

export function isProne(a: Actor): boolean {
  return a.proneTimer > 0 || a.stance === 'PRONE';
}

/** True when both actors are on the same perceptual floor. */
export function sameLevel(a: Actor, b: Actor): boolean {
  return viewLevel(a) === viewLevel(b);
}
