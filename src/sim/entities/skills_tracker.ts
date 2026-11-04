import {
  SKILL_IDS, XP_THRESHOLDS, MAX_SKILL_LEVEL, levelFromXp, occupationById, traitById,
  type SkillId, type TraitEffects,
} from '../../data/skills_registry';
import { BOOK_ITEMS, BOOK_XP_MULT } from '../../data/books_registry';

/** Learn-by-doing XP ledger for one character. */
export interface SkillsState {
  xp: Record<SkillId, number>;
  occupation: string;
  traits: string[];
  readBooks?: string[];
  moodXpMult?: number;   // < 1 while unhappy (set by body_condition_update)
}

export function createSkills(occupationId: string, traits: string[] = []): SkillsState {
  const occ = occupationById(occupationId);
  const xp = {} as Record<SkillId, number>;
  for (const id of SKILL_IDS) xp[id] = XP_THRESHOLDS[occ.skills[id] ?? 0] as number;
  return { xp, occupation: occ.id, traits: traits.filter((t) => traitById(t) !== undefined), readBooks: [] };
}

export function skillLevel(s: SkillsState | null | undefined, id: SkillId): number {
  return s ? levelFromXp(s.xp[id]) : 0;
}

/** Multiplicative trait effect (defaults to 1). */
export function traitMult(s: SkillsState | null | undefined, key: Exclude<keyof TraitEffects, 'carryBonus' | 'sightBonus'>): number {
  if (!s) return 1;
  let m = 1;
  for (const t of s.traits) m *= traitById(t)?.effects[key] ?? 1;
  return m;
}

/** Additive trait effect (defaults to 0). */
export function traitBonus(s: SkillsState | null | undefined, key: 'carryBonus' | 'sightBonus'): number {
  if (!s) return 0;
  let b = 0;
  for (const t of s.traits) b += traitById(t)?.effects[key] ?? 0;
  return b;
}

export function xpMultiplier(s: SkillsState, id: SkillId): number {
  const occMult = occupationById(s.occupation).xpBoost[id] ?? 1;
  const trait = traitMult(s, 'xpMult');
  let bookMult = 1;
  if (s.readBooks && s.readBooks.length > 0) {
    const lvl = levelFromXp(s.xp[id]);
    for (const bId of s.readBooks) {
      const book = BOOK_ITEMS.find((item) => item.id === bId);
      if (book?.reading?.skill === id && book.reading.minLevel !== undefined && book.reading.maxLevel !== undefined) {
        if (lvl >= book.reading.minLevel && lvl <= book.reading.maxLevel) {
          bookMult = Math.max(bookMult, BOOK_XP_MULT);
        }
      }
    }
  }
  return occMult * trait * bookMult * (s.moodXpMult ?? 1);
}

/** Grant XP; returns the new level if this crossed a threshold, else null. */
export function grantXp(s: SkillsState, id: SkillId, baseAmount: number): number | null {
  const before = levelFromXp(s.xp[id]);
  if (before >= MAX_SKILL_LEVEL) return null;
  const cap = XP_THRESHOLDS[MAX_SKILL_LEVEL] as number;
  s.xp[id] = Math.min(cap, s.xp[id] + baseAmount * xpMultiplier(s, id));
  const after = levelFromXp(s.xp[id]);
  return after > before ? after : null;
}

/** Progress inside the current level, for XP bars. */
export function xpProgress(s: SkillsState, id: SkillId): { level: number; xp: number; into: number; span: number } {
  const xp = s.xp[id];
  const level = levelFromXp(xp);
  if (level >= MAX_SKILL_LEVEL) return { level, xp, into: 1, span: 1 };
  const lo = XP_THRESHOLDS[level] as number;
  const hi = XP_THRESHOLDS[level + 1] as number;
  return { level, xp, into: xp - lo, span: hi - lo };
}
