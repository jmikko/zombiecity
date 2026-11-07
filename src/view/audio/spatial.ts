import type { Vec2, Vec3 } from '../../core/types';
import type { SoundType } from '../../sim/events';
import type { WorldGrid } from '../../sim/world/chunk_manager';
import { countBlockingEdges } from '../../sim/world/raycast';
import { worldToCamera, type ViewAngle } from '../view_rotation';

/** Pure audio routing rules (no Web Audio here, so they are unit-testable). */

export type SfxName =
  | 'step' | 'stepHeavy' | 'stepSoft' | 'gunshot' | 'shotgun' | 'hit' | 'glass' | 'door' | 'rummage'
  | 'hammer' | 'bash' | 'shriek' | 'scrape' | 'groan' | 'hurt' | 'siren' | 'helicopter' | 'horde'
  | 'click' | 'whoosh' | 'chime' | 'alarm' | 'crack' | 'fire' | 'bell' | 'pry' | 'splat' | 'hum' | 'rain'
  | 'whistle' | 'whisper' | 'burglarAlarm' | 'carAlarm' | 'bark' | 'heartbeat';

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
  DRY_FIRE: 'click',
  BOW_SHOT: 'whoosh',
  DOG_BARK: 'bark',
  GENERATOR: 'hum',
  CAR_ENGINE: null,
  SIREN: 'siren',
  META_EVENT: null, // the META_EVENT bus event picks siren vs helicopter
  WHISTLE: 'whistle',
  WHISPER: 'whisper',
  BURGLAR_ALARM: 'burglarAlarm',
  CAR_ALARM: 'carAlarm',
  ALARM_BEEP: 'click',
};

export interface Spatial {
  gain: number;
  pan: number;
  x: number;
  y: number;
  z: number;
  cutoff: number;
}

export interface SpatializeOptions {
  viewAngle?: ViewAngle;
  facing?: Vec2;
  orientation?: 'screen' | 'character';
  world?: WorldGrid;
}

/**
 * Loudness and 3D position of a sound for a headphone listener.
 * - x: Left (-) to Right (+)
 * - y: Elevation, Below (-) to Above (+)
 * - z: Front (-) to Behind (+) [Web Audio standard listener frame]
 * - cutoff: Lowpass filter frequency for wall and floor occlusion
 */
export function spatialize(
  listener: Vec3,
  src: Vec3,
  radius: number,
  opts?: SpatializeOptions,
): Spatial | null {
  const dx = src.x - listener.x;
  const dy = src.y - listener.y;
  const dz = src.z - listener.z;
  const d = Math.sqrt(dx * dx + dy * dy);
  const maxD = Math.max(8, Math.min(60, radius * 1.2));
  if (d > maxD) return null;

  const floors = Math.abs(Math.round(src.z) - Math.round(listener.z));
  let gain = Math.pow(1 - d / maxD, 1.5) * Math.pow(0.6, floors);

  let cutoff = 20000;
  if (opts?.world) {
    const lx = Math.floor(listener.x);
    const ly = Math.floor(listener.y);
    const sx = Math.floor(src.x);
    const sy = Math.floor(src.y);
    const lz = Math.round(listener.z);
    const walls = countBlockingEdges(opts.world, lx, ly, sx, sy, lz, 5);
    if (walls > 0) {
      gain *= Math.pow(0.72, walls);
      cutoff = Math.max(350, Math.round(2200 * Math.pow(0.55, walls - 1)));
    }
  }

  if (floors > 0) {
    cutoff = Math.min(cutoff, Math.max(300, Math.round(1800 * Math.pow(0.65, floors))));
  }

  if (gain < 0.005) return null;

  let x3d: number;
  let z3d: number;
  let pan: number;

  if (opts?.orientation === 'character' && opts.facing) {
    const flen = Math.hypot(opts.facing.x, opts.facing.y) || 1;
    const fx = opts.facing.x / flen;
    const fy = opts.facing.y / flen;
    // Forward vector is (fx, fy), Right vector is (-fy, fx)
    const ahead = dx * fx + dy * fy;
    const right = -dx * fy + dy * fx;
    x3d = right;
    z3d = -ahead; // -Z is forward in Web Audio
    pan = Math.max(-1, Math.min(1, right / 12));
  } else {
    const angle = opts?.viewAngle ?? 0;
    const c = worldToCamera(dx, dy, angle);
    // On screen: (u - v) * 32 is screen X (right), (u + v) * 16 is screen Y (down = behind)
    x3d = (c.u - c.v) * 0.7071;
    z3d = (c.u + c.v) * 0.7071; // u + v < 0 is up on screen = ahead = -Z
    pan = Math.max(-1, Math.min(1, (c.u - c.v) / 12));
  }

  const y3d = dz * 3.0;

  // Psychoacoustic Pinna Head-Shadow Modeling (Front vs. Back Discrimination):
  // The human pinna (outer ear flap) faces forward. Sounds originating from behind
  // (the rear acoustic cone where z3d > |x3d|) are physically shadowed by the ear cartilage,
  // resulting in steep high-frequency rolloff (muffling above 850 Hz) and level reduction (-22%).
  // Sounds ahead or to the sides retain full high-frequency presence (up to 20 kHz).
  const horizDist = Math.hypot(x3d, z3d);
  if (horizDist > 0.01 && z3d > Math.abs(x3d)) {
    const rearRatio = Math.min(1, (z3d - Math.abs(x3d)) / (horizDist * 0.5));
    const pinnaCutoff = Math.round(20000 * (1 - rearRatio) + 850 * rearRatio);
    cutoff = Math.min(cutoff, pinnaCutoff);
    gain *= 1.0 - 0.22 * rearRatio;
  }

  return { gain, pan, x: x3d, y: y3d, z: z3d, cutoff };
}
