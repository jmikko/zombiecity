/**
 * Pure animation-frame selection for procedural characters (no Pixi).
 * World facing -> one of 8 directions (5 drawn, 3 mirrored on screen),
 * actor state -> pose id + frame index.
 */

export type PoseId =
  | 'idle' | 'walk' | 'run' | 'sneak' | 'aim_gun' | 'aim_pistol' | 'ready' | 'swing' | 'carry'
  | 'lie' | 'dead' | 'zwalk' | 'zlunge' | 'scream' | 'crawl';

export const FRAME_COUNTS: Readonly<Record<PoseId, number>> = {
  idle: 1, walk: 8, run: 8, sneak: 8, aim_gun: 1, aim_pistol: 1, ready: 1, swing: 4, carry: 8,
  lie: 1, dead: 1, zwalk: 8, zlunge: 3, scream: 1, crawl: 8,
};

/** World facing vector -> direction index 0..7 (0 = +x/East, counting toward +y/South). */
export function dir8(fx: number, fy: number): number {
  const a = Math.atan2(fy, fx);
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}

/**
 * Directions 2, 3, 4 are screen mirrors of 0, 7, 6 (swapping world x and y
 * negates screen x), so only {0, 1, 5, 6, 7} are drawn.
 */
export function canonicalDir(d: number): { dir: number; mirror: boolean } {
  switch (d) {
    case 2: return { dir: 0, mirror: true };
    case 3: return { dir: 7, mirror: true };
    case 4: return { dir: 6, mirror: true };
    default: return { dir: d, mirror: false };
  }
}

/** Advance a 0..1 gait phase by distance travelled (one cycle = two steps of `stride` tiles). */
export function advancePhase(phase: number, distance: number, cycleTiles: number): number {
  const p = phase + distance / cycleTiles;
  return p - Math.floor(p);
}

export function phaseFrame(phase: number, frames: number): number {
  return Math.min(frames - 1, Math.floor(phase * frames));
}

/** Melee swing progress 0..1 from the sim's windup/cooldown (windup = 40 % of the swing). */
export function swingProgress(windup: number, cooldown: number, knownDuration: number): { progress: number; duration: number } {
  if (windup > 0) {
    const duration = (cooldown - windup) / 0.6;
    return { progress: duration > 0 ? 1 - cooldown / duration : 0, duration };
  }
  if (knownDuration > 0 && cooldown > 0) return { progress: 1 - cooldown / knownDuration, duration: knownDuration };
  return { progress: -1, duration: 0 };
}

export interface PoseInput {
  zombie: boolean;
  crawler: boolean;
  dead: boolean;
  lying: boolean;           // asleep or knocked down
  stance: string;           // sim stance
  speed: number;            // tiles / s
  phase: number;            // gait phase 0..1
  swing: number;            // melee swing progress 0..1, or -1
  lunge: number;            // zombie attack windup progress 0..1, or -1
  firearm: 'none' | 'pistol' | 'long';
  carrying: boolean;
  screaming: boolean;
}

export interface PoseFrame { pose: PoseId; frame: number; }

const MOVING = 0.15;

export function selectPose(s: PoseInput): PoseFrame {
  if (s.dead) return { pose: 'dead', frame: 0 };
  if (s.crawler) return { pose: 'crawl', frame: phaseFrame(s.phase, FRAME_COUNTS.crawl) };
  if (s.lying) return { pose: 'lie', frame: 0 };
  const gait = (pose: PoseId): PoseFrame => (s.speed > MOVING ? { pose, frame: phaseFrame(s.phase, FRAME_COUNTS[pose]) } : { pose: 'idle', frame: 0 });
  if (s.zombie) {
    if (s.lunge >= 0) return { pose: 'zlunge', frame: Math.min(2, Math.floor(s.lunge * 3)) };
    if (s.screaming) return { pose: 'scream', frame: 0 };
    if (s.speed > 2.4) return gait('run');
    return s.speed > MOVING ? gait('zwalk') : { pose: 'zwalk', frame: 0 };
  }
  if (s.swing >= 0 && s.swing < 0.8) return { pose: 'swing', frame: s.swing < 0.2 ? 0 : s.swing < 0.4 ? 1 : s.swing < 0.6 ? 2 : 3 };
  if (s.carrying) return s.speed > MOVING ? gait('carry') : { pose: 'carry', frame: 0 };
  if (s.stance === 'AIM_STANCE') {
    if (s.firearm === 'pistol') return { pose: 'aim_pistol', frame: 0 };
    if (s.firearm === 'long') return { pose: 'aim_gun', frame: 0 };
    return { pose: 'ready', frame: 0 };
  }
  if (s.stance === 'SNEAK') return s.speed > 0.05 ? { pose: 'sneak', frame: phaseFrame(s.phase, 8) } : { pose: 'sneak', frame: 0 };
  return gait(s.speed > 3.6 ? 'run' : 'walk');
}
