import type { Vec2, Vec3 } from '../../core/types';
import type { SoundType } from '../../sim/events';
import type { WorldGrid } from '../../sim/world/chunk_manager';
import { spatialize } from '../audio/spatial';
import { worldToCamera, type ViewAngle } from '../view_rotation';
import { t } from '../../i18n';

/**
 * PURE accessibility logic for visual sound cues and captions (no DOM, no Pixi):
 * which sounds are shown, their on-screen bearing, strength and caption text.
 * Audibility reuses the audio router (`spatialize`), so a cue appears exactly
 * when the sound would be heard.
 */

export type CueCategory =
  | 'zombie' | 'gunshot' | 'glass' | 'alarm' | 'footsteps' | 'vehicle' | 'horde' | 'siren' | 'impact' | 'fire';

/** Category of each simulated sound (null = never cued). */
export const CUE_CATEGORY: Record<SoundType, CueCategory | null> = {
  SNEAK_STEP: 'footsteps', WALK_STEP: 'footsteps', SPRINT_STEP: 'footsteps',
  MELEE_HIT: 'impact', WINDOW_SMASH: 'glass', GUNSHOT_9MM: 'gunshot', SHOTGUN: 'gunshot',
  RUMMAGE: 'impact', HAMMERING: 'impact', BASH: 'impact', SHRIEK: 'zombie', DOOR: 'impact',
  FURNITURE: 'impact', PRY: 'impact', LOCKPICK: 'impact', ALARM: 'alarm', FIRECRACKER: 'gunshot',
  FIRE: 'fire', BELL: 'alarm', BLOAT: 'zombie', GENERATOR: 'vehicle', CAR_ENGINE: 'vehicle',
  SIREN: 'siren', META_EVENT: null, // the META_EVENT bus event names siren vs helicopter
  WHISTLE: 'footsteps', WHISPER: null,
  BURGLAR_ALARM: 'alarm', CAR_ALARM: 'alarm', ALARM_BEEP: 'alarm',
  DRY_FIRE: 'impact', BOW_SHOT: null, DOG_BARK: 'alarm',
};

/** Caption wording for each simulated sound. */
export const SOUND_CAPTION: Record<SoundType, string> = {
  SNEAK_STEP: 'Soft footsteps', WALK_STEP: 'Footsteps', SPRINT_STEP: 'Running footsteps', MELEE_HIT: 'Thud',
  WINDOW_SMASH: 'Glass shatters', GUNSHOT_9MM: 'Gunshot', SHOTGUN: 'Shotgun blast', RUMMAGE: 'Rummaging',
  HAMMERING: 'Hammering', BASH: 'Banging', SHRIEK: 'Shriek', DOOR: 'Door', FURNITURE: 'Furniture scrapes',
  PRY: 'Prying', LOCKPICK: 'Lock clicks', ALARM: 'Alarm ringing', FIRECRACKER: 'Firecrackers', FIRE: 'Fire crackles',
  BELL: 'Bell tolls', BLOAT: 'Wet burst', GENERATOR: 'Generator hum', CAR_ENGINE: 'Engine', SIREN: 'Siren wails',
  META_EVENT: 'Distant siren', WHISTLE: 'Whistle', WHISPER: 'Whisper',
  BURGLAR_ALARM: 'Burglar alarm', CAR_ALARM: 'Car alarm', ALARM_BEEP: 'Alarm panel beeping',
  DRY_FIRE: 'Gun clicks', BOW_SHOT: 'Bowstring twang', DOG_BARK: 'Dog barks',
};

/** Glyph drawn on each cue (colour is never the only signal). */
export const CUE_ICON: Record<CueCategory, string> = {
  zombie: '☠', gunshot: '✹', glass: '◇', alarm: '♪', footsteps: '··', vehicle: '⛟', horde: '☠☠', siren: '◉', impact: '✕', fire: '♨',
};

/** Categories captioned at any distance; the rest only when close or loud. */
const ALWAYS_CAPTION: ReadonlySet<CueCategory> = new Set<CueCategory>(['gunshot', 'glass', 'alarm', 'horde', 'siren', 'zombie']);

export interface CueSpec { category: CueCategory; label: string; origin: Vec3; radius: number; }

export type Closeness = 'close' | 'near' | '' | 'distant';
export type Relative = 'ahead' | 'behind' | 'left' | 'right';

export interface Cue {
  category: CueCategory;
  label: string;
  /** Screen-space bearing in radians (0 = right, +π/2 = down), honouring the view rotation. */
  angle: number;
  /** 0..1 perceived loudness. */
  strength: number;
  distance: number;
  compass: string;
  relative: Relative;
  closeness: Closeness;
  floor: '' | 'above' | 'below';
}

export interface CueOptions { viewAngle: ViewAngle; world?: WorldGrid; }

const COMPASS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];

/** 8-way compass name of a world offset (x = East, y = South). */
export function compassName(dx: number, dy: number): string {
  const a = Math.atan2(dy, dx); // 0 = east, +π/2 = south
  const i = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return COMPASS[i] as string;
}

/** Where a sound is relative to the way the character faces. */
export function relativeTo(facing: Vec2, dx: number, dy: number): Relative {
  const fl = Math.hypot(facing.x, facing.y) || 1;
  const fx = facing.x / fl;
  const fy = facing.y / fl;
  const d = Math.hypot(dx, dy) || 1;
  const ahead = (dx * fx + dy * fy) / d;
  if (ahead >= Math.SQRT1_2) return 'ahead';
  if (ahead <= -Math.SQRT1_2) return 'behind';
  return -dx * fy + dy * fx > 0 ? 'right' : 'left';
}

/** Screen bearing of a world offset under the current view rotation. */
export function screenBearing(dx: number, dy: number, viewAngle: ViewAngle): number {
  const c = worldToCamera(dx, dy, viewAngle);
  return Math.atan2((c.u + c.v) * 16, (c.u - c.v) * 32);
}

export function closenessOf(d: number): Closeness {
  return d < 6 ? 'close' : d < 15 ? 'near' : d < 40 ? '' : 'distant';
}

/** A visible cue for a sound, or null when the listener cannot hear it. */
export function cueFor(listener: Vec3, facing: Vec2, spec: CueSpec, opts: CueOptions): Cue | null {
  const sp = spatialize(listener, spec.origin, spec.radius, { viewAngle: opts.viewAngle, world: opts.world });
  if (!sp) return null;
  const dx = spec.origin.x - listener.x;
  const dy = spec.origin.y - listener.y;
  const distance = Math.hypot(dx, dy);
  const dz = Math.round(spec.origin.z) - Math.round(listener.z);
  return {
    category: spec.category,
    label: spec.label,
    angle: screenBearing(dx, dy, opts.viewAngle),
    strength: Math.max(0.15, Math.min(1, Math.sqrt(sp.gain))),
    distance,
    compass: distance < 0.75 ? 'here' : compassName(dx, dy),
    relative: relativeTo(facing, dx, dy),
    closeness: closenessOf(distance),
    floor: dz > 0 ? 'above' : dz < 0 ? 'below' : '',
  };
}

/** "[Glass shatters — north-east]", "[Zombie groan — close, behind]". */
export function captionText(c: Cue): string {
  const where = c.closeness === 'close' ? c.relative : c.compass;
  const parts = [c.closeness, where, c.floor].filter((p) => p !== '').map((p) => t(`cue.where.${p}`));
  return t('cue.caption', { label: c.label, where: parts.join(', ') });
}

/** Whether a cue is notable enough to caption. */
export function shouldCaption(c: Cue): boolean {
  if (ALWAYS_CAPTION.has(c.category)) return true;
  return c.closeness === 'close' || c.strength >= 0.6;
}

export const CUE_LIFETIME = 1.5;
const MAX_CUES = 16;
const MERGE_ANGLE = 0.35;
const MERGE_AGE = 0.6;

export interface ActiveCue extends Cue { born: number; }

/** Live cues: nearby repeats of the same category refresh instead of stacking. */
export class CueTracker {
  list: ActiveCue[] = [];

  push(c: Cue, now: number): void {
    const same = this.list.find((a) => a.category === c.category && now - a.born < MERGE_AGE && angleGap(a.angle, c.angle) < MERGE_ANGLE);
    if (same) {
      Object.assign(same, c, { strength: Math.max(same.strength, c.strength), born: now });
      return;
    }
    this.list.push({ ...c, born: now });
    if (this.list.length > MAX_CUES) {
      this.list.sort((a, b) => cueAlpha(b, now) * b.strength - cueAlpha(a, now) * a.strength);
      this.list.length = MAX_CUES;
    }
  }

  /** Prunes expired cues and returns the live ones. */
  active(now: number): ActiveCue[] {
    this.list = this.list.filter((a) => now - a.born < CUE_LIFETIME);
    return this.list;
  }

  clear(): void {
    this.list.length = 0;
  }
}

/** 1 → 0 over the cue lifetime (holds full for the first 0.3 s). */
export function cueAlpha(c: { born: number }, now: number): number {
  const age = now - c.born;
  if (age < 0.3) return 1;
  return Math.max(0, 1 - (age - 0.3) / (CUE_LIFETIME - 0.3));
}

export function angleGap(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

export const CAPTION_LIFETIME = 3.5;
export const CAPTION_MIN_GAP = 0.4;
export const MAX_CAPTIONS = 3;

export interface CaptionLine { text: string; born: number; count: number; category: CueCategory; }

const MAX_PENDING = 3;

/**
 * Caption lines, de-duplicated (repeats refresh and count up) and rate-limited:
 * at most one new line per CAPTION_MIN_GAP; a short queue holds the overflow,
 * anything beyond it is dropped.
 */
export class CaptionLog {
  lines: CaptionLine[] = [];
  private pending: CaptionLine[] = [];
  private lastAt = -Infinity;

  /** Returns false when the caption was dropped (queue full). */
  offer(text: string, category: CueCategory, now: number): boolean {
    const same = this.lines.find((l) => l.text === text && now - l.born < CAPTION_LIFETIME) ?? this.pending.find((l) => l.text === text);
    if (same) {
      same.born = Math.max(same.born, now);
      same.count++;
      return true;
    }
    if (now - this.lastAt >= CAPTION_MIN_GAP && this.pending.length === 0) {
      this.show({ text, born: now, count: 1, category }, now);
      return true;
    }
    if (this.pending.length >= MAX_PENDING) return false;
    this.pending.push({ text, born: now, count: 1, category });
    return true;
  }

  visible(now: number): CaptionLine[] {
    if (this.pending.length && now - this.lastAt >= CAPTION_MIN_GAP) this.show(this.pending.shift() as CaptionLine, now);
    this.lines = this.lines.filter((l) => now - l.born < CAPTION_LIFETIME);
    return this.lines;
  }

  private show(line: CaptionLine, now: number): void {
    this.lastAt = now;
    line.born = now;
    this.lines.push(line);
    while (this.lines.length > MAX_CAPTIONS) this.lines.shift();
  }

  clear(): void {
    this.lines.length = 0;
    this.pending.length = 0;
    this.lastAt = -Infinity;
  }
}

/** Zombie groans mirror the SoundDirector's random voice rate (per second). */
export const GROAN_RATE = 0.12;

export function groanChance(agitated: boolean, dt: number): number {
  return GROAN_RATE * (agitated ? 3.0 : 1.2) * dt;
}

export function groanRadius(type: string): number {
  return type === 'BRUTE' ? 22 : type === 'SCREAMER' ? 26 : 18;
}
