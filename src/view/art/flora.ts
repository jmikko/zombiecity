import { mix32, tileHash } from './variants';

/**
 * Pure flora rules (no Pixi): which tree or bush grows on a tile, how tall it
 * is and how its foliage looks in each part of the year. Unit-tested in
 * tests/view_flora.test.ts; drawn by art/tree_art.ts.
 */

export type TreeSpecies = 'OAK' | 'MAPLE' | 'BIRCH' | 'PINE' | 'SPRUCE' | 'SNAG';
export interface TreeVariant { species: TreeSpecies; scale: number; }

export const TREE_VARIANTS: readonly TreeVariant[] = [
  { species: 'OAK', scale: 1 }, { species: 'OAK', scale: 0.8 },
  { species: 'MAPLE', scale: 1 }, { species: 'MAPLE', scale: 0.84 },
  { species: 'BIRCH', scale: 0.95 },
  { species: 'PINE', scale: 1 }, { species: 'PINE', scale: 0.82 },
  { species: 'SPRUCE', scale: 1 },
  { species: 'SNAG', scale: 0.9 },
];

/** Relative odds per TREE_VARIANTS index: broadleaf in towns and fields, conifers in the woods. */
const OPEN_WEIGHTS = [3, 2, 3, 2, 2, 1, 1, 1, 0.3];
const FOREST_WEIGHTS = [1, 1, 1, 0.5, 1, 3, 2, 3, 0.5];

const BASE_HEIGHT: Record<TreeSpecies, number> = { OAK: 150, MAPLE: 172, BIRCH: 165, PINE: 205, SPRUCE: 172, SNAG: 130 };

export const BUSH_VARIANTS = 3;
export const BUSH_HEIGHT = 34;

function pick(weights: readonly number[], u: number): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let t = u * total;
  for (let i = 0; i < weights.length; i++) {
    t -= weights[i]!;
    if (t < 0) return i;
  }
  return weights.length - 1;
}

/** Deterministic tree variant (index into TREE_VARIANTS) for the tile; `forest` = forest-floor tile. */
export function treeVariantOf(x: number, y: number, forest: boolean): number {
  const u = mix32(tileHash(x, y) + 0x7a3e) / 4294967296;
  return pick(forest ? FOREST_WEIGHTS : OPEN_WEIGHTS, u);
}

export function bushVariantOf(x: number, y: number): number {
  return mix32(tileHash(x, y) + 0xb05) % BUSH_VARIANTS;
}

/** Height of a baked tree in screen px (trunk base to crown). */
export function treeHeightPx(variant: number): number {
  const v = TREE_VARIANTS[variant] ?? TREE_VARIANTS[0]!;
  return Math.round(BASE_HEIGHT[v.species] * v.scale);
}

const CROWN_HALF: Record<TreeSpecies, number> = { OAK: 0.4, MAPLE: 0.32, BIRCH: 0.22, PINE: 0.2, SPRUCE: 0.27, SNAG: 0.18 };

/** Half the crown's screen width in px (for fading trees that hide the player). */
export function treeHalfWidthPx(variant: number): number {
  const v = TREE_VARIANTS[variant] ?? TREE_VARIANTS[0]!;
  return Math.round(treeHeightPx(variant) * CROWN_HALF[v.species]);
}

export const isConifer =(s: TreeSpecies): boolean => s === 'PINE' || s === 'SPRUCE';

/**
 * Part of the year in 8 half-seasons, matching the sim's calendar (day 1 = early autumn):
 * 0/1 autumn, 2/3 winter, 4/5 spring, 6/7 summer.
 */
export const SEASON_PHASES = 8;
export function seasonPhase(day: number): number {
  const norm = (Math.max(1, Math.floor(day)) - 1) % 120;
  return Math.floor(norm / 15);
}

/** Seasonal ground overlays (baked by art/ground_cover.ts). */
export const COVER_SNOW = 0;
export const COVER_PATCHY_SNOW = 1;
export const COVER_LEAVES = 2;
export const COVER_VARIANTS = 4;

/**
 * Ground cover for an outdoor tile in a phase: kind * COVER_VARIANTS + variant, or -1.
 * Winter snow lies everywhere (patchy early, full late) except roads, which stay slushy so
 * the street layout still reads; fallen leaves only on natural ground.
 */
export function groundCoverOf(phase: number, natural: boolean, x: number, y: number, road = false): number {
  const h = mix32(tileHash(x, y) + 0x5c0f);
  const variant = h % COVER_VARIANTS;
  if (phase === 3 && !road) return COVER_SNOW * COVER_VARIANTS + variant;
  if (phase === 3) return (h >>> 8) % 100 < 45 ? COVER_PATCHY_SNOW * COVER_VARIANTS + variant : -1;
  if (phase === 2) return (h >>> 8) % 100 < 70 ? COVER_PATCHY_SNOW * COVER_VARIANTS + variant : -1;
  const leafOdds = phase === 1 ? 55 : phase === 0 ? 12 : 0;
  return natural && (h >>> 8) % 100 < leafOdds ? COVER_LEAVES * COVER_VARIANTS + variant : -1;
}

export interface FoliagePalette {
  leaves: readonly number[];
  /** 0 = bare branches, 1 = full crown. */
  density: number;
  /** Small accent dots (blossom, berries, last leaves); 0 = none. */
  accent: number;
  snow: number;
}

const BROADLEAF: readonly FoliagePalette[] = [
  { leaves: [0x5a7a32, 0x66863a, 0x557236, 0x7d8a2e, 0xb08e34], density: 1, accent: 0xd2a63a, snow: 0 },
  { leaves: [0xc8642a, 0xd88e2e, 0xa8432a, 0xe0b040, 0x9a5a2a], density: 0.72, accent: 0xb83a22, snow: 0 },
  { leaves: [0x7a4a2a, 0x8a5a30], density: 0.08, accent: 0, snow: 0 },
  { leaves: [0x7a4a2a], density: 0, accent: 0, snow: 0.8 },
  { leaves: [0x9cc45a, 0xb4d470, 0x86b44e], density: 0.5, accent: 0xf2d6e2, snow: 0 },
  { leaves: [0x6aa040, 0x7eb44c, 0x5a9038], density: 0.95, accent: 0xf4f0e8, snow: 0 },
  { leaves: [0x4a7f32, 0x5a9038, 0x3f6e2c], density: 1, accent: 0, snow: 0 },
  { leaves: [0x52782e, 0x6a8a34, 0x46702c], density: 1, accent: 0, snow: 0 },
];

const BIRCH: readonly FoliagePalette[] = BROADLEAF.map((p, i) =>
  i === 0 ? { ...p, leaves: [0x8aa048, 0x96a84a, 0xc0b040] }
    : i === 1 ? { ...p, leaves: [0xe0c040, 0xd8a830, 0xeacb5a], accent: 0xe8d070 }
      : p);

const CONIFER: readonly FoliagePalette[] = Array.from({ length: SEASON_PHASES }, (_, i) => ({
  leaves: i === 4 || i === 5 ? [0x3a6e3c, 0x4a7e44, 0x2f5a34] : [0x2f5a34, 0x3a6a3c, 0x26482c],
  density: 1,
  accent: 0,
  snow: i === 2 ? 0.45 : i === 3 ? 0.9 : 0,
}));

export function foliageFor(species: TreeSpecies, phase: number): FoliagePalette {
  const i = ((phase % SEASON_PHASES) + SEASON_PHASES) % SEASON_PHASES;
  if (isConifer(species)) return CONIFER[i]!;
  if (species === 'SNAG') return { leaves: [0x6a5a48], density: 0, accent: 0, snow: BROADLEAF[i]!.snow };
  return (species === 'BIRCH' ? BIRCH : BROADLEAF)[i]!;
}
