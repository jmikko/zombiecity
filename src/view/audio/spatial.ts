import type { Vec3 } from '../../core/types';
import type { SoundType } from '../../sim/events';

/** Pure audio routing rules (no Web Audio here, so they are unit-testable). */

export type SfxName =
  | 'step' | 'stepHeavy' | 'stepSoft' | 'gunshot' | 'shotgun' | 'hit' | 'glass' | 'door' | 'rummage'
  | 'hammer' | 'bash' | 'shriek' | 'scrape' | 'groan' | 'hurt' | 'siren' | 'helicopter' | 'horde'
  | 'click' | 'whoosh' | 'chime' | 'alarm' | 'crack' | 'fire' | 'bell' | 'pry' | 'splat' | 'hum' | 'rain';

/** Which recipe plays for each simulated sound (null = handled elsewhere / silent). */
export const SFX_FOR: Record<SoundType, SfxName | null> = {
  SNEAK_STEP: 'stepSoft',
  WALK_STEP: 'step',
  SPRINT_STEP: 'stepHeavy',
  MELEE_HIT: 'hit',
  WINDOW_SMASH: 'glass',
  GUNSHOT_9MM: 'gunshot',
  SHOTGUN: 'shotgun',
  RUMMAGE: 'rummage',
  HAMMERING: 'hammer',
  BASH: 'bash',
  SHRIEK: 'shriek',
  DOOR: 'door',
  FURNITURE: 'scrape',
  PRY: 'pry',
  LOCKPICK: 'click',
  ALARM: 'alarm',
  FIRECRACKER: 'crack',
  FIRE: 'fire',
  BELL: 'bell',
  BLOAT: 'splat',
  GENERATOR: 'hum',
  SIREN: 'siren',
  META_EVENT: null,          // the META_EVENT bus event picks siren vs helicopter
};

export interface Spatial { gain: number; pan: number; }

/**
 * Loudness and stereo position of a sound for a listener. Audible distance
 * follows the sim's sound radius (clamped to 8..60 tiles); each floor of
 * separation costs 40 %. Pan follows screen x, i.e. world (x - y).
 */
export function spatialize(listener: Vec3, src: Vec3, radius: number): Spatial | null {
  const dx = src.x - listener.x;
  const dy = src.y - listener.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const maxD = Math.max(8, Math.min(60, radius * 1.2));
  if (d > maxD) return null;
  const floors = Math.abs(Math.round(src.z) - Math.round(listener.z));
  const gain = Math.pow(1 - d / maxD, 1.5) * Math.pow(0.6, floors);
  if (gain < 0.01) return null;
  const pan = Math.max(-1, Math.min(1, (dx - dy) / 12));
  return { gain, pan };
}
