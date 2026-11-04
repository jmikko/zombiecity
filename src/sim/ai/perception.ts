import type { GameState, Human, ZombieState } from '../game_state';
import { livingHumans } from '../game_state';
import type { SoundEvent } from '../events';
import { ZOMBIES, LIGHT_SEEKER_RANGE_MULT } from '../../data/zombies_registry';
import { viewLevel } from '../entities/actor';
import { lineOfSight, countBlockingEdges } from '../world/raycast';
import { ambientLight } from '../../core/clock';
import { targetLight, flashlightActive } from '../entities/rest_and_light';
import { angleTo, degToRad } from '../../core/vec';
import { TileFlags } from '../../core/types';
import { weatherSightMult, weatherHearingMult, isPowered } from '../world/environment';
import { hiddenFrom } from '../entities/hiding';
import { gutsSightMult, gutsProximityMult } from '../entities/guts';

/** Zombie senses: directional sight cone and occluded hearing. */

export const PROXIMITY_SENSE = 1.2;
const DORMANT_SIGHT_MULT = 0.5;
const DORMANT_HEARING_MULT = 0.6;

export function zombieSightRange(state: GameState, z: ZombieState, target: Human): number {
  const def = ZOMBIES[z.type];
  const t = target.actor;
  const indoors = state.world.has(Math.floor(t.pos.x), Math.floor(t.pos.y), viewLevel(t), TileFlags.INTERIOR_TILE);
  let lit = targetLight(state, target.actor.id, ambientLight(state.clock));
  if (indoors && isPowered(state, t.pos.x, t.pos.y, Math.round(t.pos.z))) lit = Math.max(lit, 0.75);
  const light = 0.35 + 0.65 * lit;
  let r = def.sightRange * light * weatherSightMult(state.env) * gutsSightMult(state, target);
  if (t.stance === 'SNEAK') r *= 0.55;
  if (indoors) r *= 0.85;
  if (z.ai.mode === 'DORMANT') r *= DORMANT_SIGHT_MULT;
  if (def.lightSeeker && seesBeam(state, target)) r *= LIGHT_SEEKER_RANGE_MULT;
  return r;
}

/** A lit flashlight carried by this human. */
function seesBeam(state: GameState, target: Human): boolean {
  return target === state.player && flashlightActive(state.player);
}

/** Can this zombie currently see the human? */
export function zombieCanSee(state: GameState, z: ZombieState, target: Human): boolean {
  const a = z.actor;
  const t = target.actor;
  if (t.dead || viewLevel(a) !== viewLevel(t) || hiddenFrom(state, z, target)) return false;
  const dx = t.pos.x - a.pos.x;
  const dy = t.pos.y - a.pos.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const sneaking = t.stance === 'SNEAK';
  const ang = angleTo(a.facing, dx, dy);
  const behind = ang > Math.PI / 2;
  const proximity = sneaking && behind ? false : d <= (sneaking ? PROXIMITY_SENSE * 0.6 : PROXIMITY_SENSE) * gutsProximityMult(state, target);
  if (!proximity) {
    if (d > zombieSightRange(state, z, target)) return false;
    const omni = ZOMBIES[z.type].lightSeeker && seesBeam(state, target);
    if (!omni && ang > degToRad(ZOMBIES[z.type].sightConeDeg / 2)) return false;
  }
  return lineOfSight(state.world, a.pos.x, a.pos.y, t.pos.x, t.pos.y, viewLevel(a));
}

/** Nearest visible living human, or null. */
export function findVisibleTarget(state: GameState, z: ZombieState): Human | null {
  let best: Human | null = null;
  let bestD = Infinity;
  for (const h of livingHumans(state)) {
    const dx = h.actor.pos.x - z.actor.pos.x;
    const dy = h.actor.pos.y - z.actor.pos.y;
    const d = dx * dx + dy * dy;
    if (d >= bestD || d > 30 * 30) continue;
    if (zombieCanSee(state, z, h)) { best = h; bestD = d; }
  }
  return best;
}

/** Radius at which this zombie hears the sound, after walls and floors. */
export function effectiveHearing(state: GameState, z: ZombieState, s: SoundEvent): number {
  const def = ZOMBIES[z.type];
  let r = s.radius * def.hearing * weatherHearingMult(state.env);
  // A whistle or whisper is a deliberate call: dormant zombies hear it at full range.
  const lure = s.sourceType === 'WHISTLE' || s.sourceType === 'WHISPER';
  if (z.ai.mode === 'DORMANT' && !lure) r *= DORMANT_HEARING_MULT;
  if (s.sourceType === 'SHRIEK' || s.sourceType === 'META_EVENT') return s.radius;
  const lvl = viewLevel(z.actor);
  const dz = Math.abs(lvl - s.origin.z);
  const walls = countBlockingEdges(state.world, z.actor.pos.x, z.actor.pos.y, s.origin.x, s.origin.y, lvl, 4);
  return r * Math.pow(0.65, walls) * Math.pow(0.6, dz);
}

export function hearsSound(state: GameState, z: ZombieState, s: SoundEvent): boolean {
  const dx = s.origin.x - z.actor.pos.x;
  const dy = s.origin.y - z.actor.pos.y;
  const d2 = dx * dx + dy * dy;
  const max = s.radius * ZOMBIES[z.type].hearing;
  if (d2 > max * max && s.sourceType !== 'SHRIEK' && s.sourceType !== 'META_EVENT') return false;
  if (d2 > s.radius * s.radius * 4) return false;
  const r = effectiveHearing(state, z, s);
  return d2 <= r * r;
}
