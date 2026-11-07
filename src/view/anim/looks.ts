import { actorHash } from '../art/variants';
import type { Build } from './skeleton';
import { OUTFITS } from '../../data/outfits_registry';
import type { ZombieOutfit } from '../../sim/world/story_types';

/** Pure per-actor appearance: build, hair style and clothing colours from an id hash. */

export interface Appearance {
  build: Build;
  zombie: boolean;
  hair: number;     // 0 short, 1 long, 2 bald, 3 cap
  stains: number;   // zombie blood pattern 0..2
  tear: number;     // zombie torn-clothing pattern 0 (none)..3
  missing: number;  // zombie injury variant: 0 none, 1 left arm torn off, 2 jaw gone
  pants: number;
  shirt: number;
  skin: number;
  hairColor: number;
  marker: number | null;
}

const SHIRTS = [0x7a3a34, 0x3e5a7a, 0x4f6a3e, 0x8a7a4a, 0x5a4a6a, 0x9a9a92, 0x2e3a4a, 0xa0603a];
const PANTS = [0x2e3a52, 0x3a3a3c, 0x4a3e2e, 0x5a5a50, 0x24303e];
const SKIN = [0xe0b48a, 0xc8936a, 0x9a6a48, 0xf0c8a0, 0x6e4a32];
const HAIR = [0x2a1e14, 0x5a3a20, 0x8a6a3a, 0x1a1a1a, 0x9a9590, 0xb08040];

export const PLAYER_SHIRT = 0x3d6fb5;
export const NPC_SHIRTS: Record<string, { shirt: number; marker: number }> = {
  FRIENDLY_TRADER: { shirt: 0x3f9a5a, marker: 0x9cf0b0 },
  CAUTIOUS_NEUTRAL: { shirt: 0xb59a3d, marker: 0xf0e09c },
  HOSTILE_RAIDER: { shirt: 0xa8352f, marker: 0xff9c9c },
};

const pick = (arr: number[], h: number): number => arr[h % arr.length] as number;

/** Mix a colour toward grey-brown grime (zombie clothing). */
export function grime(c: number, amount: number): number {
  const mix = (v: number, t: number): number => Math.round(v + (t - v) * amount);
  return (mix((c >> 16) & 255, 0x5a) << 16) | (mix((c >> 8) & 255, 0x52) << 8) | mix(c & 255, 0x44);
}

const CHAR_BROWN = 0x5a3a22;
const CHAR_BLACK = 0x1a1410;

/** Fire-charred colour: lightly scorched bodies turn brown, fully burnt ones near black (scorch 0..1). */
export function charColor(c: number, scorch: number): number {
  if (scorch <= 0) return c;
  const s = Math.min(1, scorch);
  const ch = (v: number, k: number): number => {
    const target = ((CHAR_BROWN >> k) & 255) + (((CHAR_BLACK >> k) & 255) - ((CHAR_BROWN >> k) & 255)) * s;
    const from = (v >> k) & 255;
    return Math.round(from + (target - from) * Math.min(1, s * 1.4));
  };
  return (ch(c, 16) << 16) | (ch(c, 8) << 8) | ch(c, 0);
}

export function humanLook(id: number, shirt: number | null, marker: number | null): Appearance {
  const h = actorHash(id);
  return {
    build: 'HUMAN', zombie: false, hair: (h >>> 3) % 4, stains: 0, tear: 0, missing: 0,
    shirt: shirt ?? pick(SHIRTS, h >>> 5), pants: pick(PANTS, h >>> 9), skin: pick(SKIN, h >>> 13), hairColor: pick(HAIR, h >>> 17), marker,
  };
}

const BUILD_OF: Record<string, Build> = {
  SHAMBLER: 'SHAMBLER', SPRINTER: 'SPRINTER', BRUTE: 'BRUTE', SCREAMER: 'SCREAMER', CRAWLER: 'CRAWLER', RIOT: 'RIOT', BLOATER: 'BLOATER', STALKER: 'STALKER',
};

/** Stages of decay a zombie's skin drifts toward (grey-green, pallid, jaundiced, bruised, dark rot). */
export const DECAY_TONES = [0x8a9a86, 0xb4b8a8, 0xaaa47c, 0x8c8098, 0x6e7a5a, 0x9aa37e];

/** Linear mix of two 0xRRGGBB colours. */
export function mixColor(a: number, b: number, t: number): number {
  const ch = (k: number): number => Math.round(((a >> k) & 255) + (((b >> k) & 255) - ((a >> k) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Missing-limb variants: ~12 % lost the left arm, ~10 % the jaw (riot helmets protect both). */
export function zombieMissing(h: number, type: string): number {
  if (type === 'RIOT') return 0;
  const r = (h >>> 19) % 100;
  return r < 12 ? 1 : r < 22 ? 2 : 0;
}

export function zombieLook(id: number, type: string, skinColor: number, outfit?: string): Appearance {
  const look = zombieBaseLook(id, type, skinColor);
  const o = outfit ? OUTFITS[outfit as ZombieOutfit] : undefined;
  if (!o || type === 'RIOT') return look;
  // Work clothes from where it turned: scrubs, uniforms, turnout gear, fatigues, overalls.
  return { ...look, shirt: grime(o.shirt, 0.3), pants: grime(o.pants, 0.25), hair: o.hair ?? look.hair, hairColor: o.hairColor !== undefined ? grime(o.hairColor, 0.2) : look.hairColor };
}

/** A risen survivor: their own face, hair and clothes (bloodied), with a corpse's skin. */
export function risenLook(formerId: number, shirt: number | null, type: string): Appearance {
  const h = humanLook(formerId, shirt, null);
  const z = zombieBaseLook(formerId, type, 0x9aa37e);
  return { ...z, hair: h.hair, hairColor: grime(h.hairColor, 0.2), shirt: grime(h.shirt, 0.22), pants: grime(h.pants, 0.18), skin: mixColor(h.skin, z.skin, 0.6), missing: 0 };
}

function zombieBaseLook(id: number, type: string, skinColor: number): Appearance {
  const h = actorHash(id);
  const tear = (h >>> 11) % 4;
  const decayed = mixColor(skinColor, pick(DECAY_TONES, h >>> 23), 0.35 + ((h >>> 27) % 4) * 0.12);
  if (type === 'RIOT') {
    // Riot cop: dark armoured uniform and a helmet (cap-style hair layer).
    return { build: 'RIOT', zombie: true, hair: 3, stains: (h >>> 7) % 3, tear: 0, missing: 0, shirt: 0x2f3d58, pants: 0x222a38, skin: grime(decayed, 0.15), hairColor: 0x1c2230, marker: null };
  }
  const skin = type === 'BLOATER' ? mixColor(0x8f9a4a, decayed, 0.25) : decayed;
  return {
    build: BUILD_OF[type] ?? 'SHAMBLER', zombie: true, hair: (h >>> 3) % 3, stains: (h >>> 7) % 3, tear, missing: zombieMissing(h, type),
    shirt: grime(pick(SHIRTS, h >>> 5), 0.45), pants: grime(pick(PANTS, h >>> 9), 0.35),
    skin: grime(skin, 0.15), hairColor: grime(pick(HAIR, h >>> 17), 0.4), marker: null,
  };
}
