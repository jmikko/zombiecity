import { FloorMat } from '../../data/materials';
import { mix32, tileHash } from '../art/variants';

/**
 * Pure wet-weather rules (no Pixi): ground wetness grows with rain duration and
 * dries afterwards (game seconds); hashed per-tile puddle sites grow with it;
 * hard surfaces darken; rain ripples spawn on puddles. Frozen / snowy ground
 * never puddles (winter snow cover stays consistent with art/flora).
 */

/** Game seconds of steady full rain to soak the ground completely. */
export const WET_FILL_SECONDS = 90 * 60;
/** Game seconds for soaked ground to dry out completely. */
export const WET_DRY_SECONDS = 4 * 3600;

/**
 * Wetness 0..1 after `dtGame` game seconds of rain intensity `rain` (0..1). Light rain
 * only soaks the ground part-way (cap 0.35 + 0.65·rain); above the cap it dries.
 */
export function stepWetness(wet: number, rain: number, dtGame: number): number {
  if (dtGame <= 0) return wet;
  const cap = rain > 0.02 ? 0.35 + 0.65 * Math.min(1, rain) : 0;
  if (wet < cap) return Math.min(cap, wet + (rain * dtGame) / WET_FILL_SECONDS);
  return Math.max(cap, wet - dtGame / WET_DRY_SECONDS);
}

/** Share of tiles of a floor material that hold a puddle when the ground is soaked. */
export function puddleChance(floorId: number): number {
  switch (floorId) {
    case FloorMat.ASPHALT: case FloorMat.ROAD_LINE: return 0.2;
    case FloorMat.DIRT: case FloorMat.PLOWED: return 0.3;
    case FloorMat.SIDEWALK: case FloorMat.CONCRETE: case FloorMat.HELIPAD: return 0.13;
    case FloorMat.GRAVEL: return 0.22;
    case FloorMat.GRASS: case FloorMat.FIELD: return 0.06;
    case FloorMat.FOREST: return 0.08;
    case FloorMat.ASH: case FloorMat.SCORCHED: return 0.18;
    default: return 0;
  }
}

/** Darkening (overlay alpha at full wetness) of rain-soaked surfaces. */
export function wetDarkening(floorId: number): number {
  switch (floorId) {
    case FloorMat.ASPHALT: case FloorMat.ROAD_LINE: return 0.32;
    case FloorMat.SIDEWALK: case FloorMat.CONCRETE: case FloorMat.BRIDGE: case FloorMat.HELIPAD: return 0.26;
    case FloorMat.GRAVEL: case FloorMat.DIRT: case FloorMat.PLOWED: return 0.22;
    case FloorMat.SAND: return 0.16;
    case FloorMat.GRASS: case FloorMat.FIELD: case FloorMat.FOREST: return 0.08;
    default: return 0;
  }
}

export const PUDDLE_VARIANTS = 4;

export interface Puddle {
  /** 0..1 size (scale grows from 0.45 to 1). */
  size: number;
  variant: number;
  /** Offset of the puddle centre within the tile, in tile units (-0.2..0.2). */
  ox: number;
  oy: number;
}

/** Puddle on tile (x, y) at wetness `wet`, or null. Sites are stable per tile; each fills at its own wetness. */
export function puddleAt(x: number, y: number, floorId: number, wet: number): Puddle | null {
  const chance = puddleChance(floorId);
  if (chance <= 0 || wet <= 0) return null;
  const h = mix32(tileHash(x, y) + 0x9e37);
  if ((h % 1000) / 1000 >= chance) return null;
  const onset = 0.15 + ((h >>> 10) % 100) / 100 * 0.45;
  const size = Math.min(1, (wet - onset) / 0.3);
  if (size <= 0) return null;
  return {
    size,
    variant: (h >>> 17) % PUDDLE_VARIANTS,
    ox: (((h >>> 20) % 64) / 63 - 0.5) * 0.4,
    oy: (((h >>> 26) % 64) / 63 - 0.5) * 0.4,
  };
}

/** Rain hitting the ground: snow instead of rain below freezing, nothing in deep winter. */
export function puddleRain(rain: number, snowing: boolean): number {
  return snowing ? 0 : rain;
}

export interface Ripple { x: number; y: number; z: number; age: number; life: number; size: number; }
export interface RippleSite { x: number; y: number; z: number; r: number; }

export const MAX_RIPPLES = 140;

/** Expanding rain rings on visible puddles: spawn rate grows with rain and puddle count. */
export class RippleField {
  readonly list: Ripple[] = [];
  private carry = 0;

  step(dt: number, rain: number, sites: readonly RippleSite[], rand: () => number): void {
    for (const r of this.list) r.age += dt;
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i]!.age >= this.list[i]!.life) this.list.splice(i, 1);
    if (rain <= 0.02 || sites.length === 0) { this.carry = 0; return; }
    this.carry += dt * rain * Math.min(90, sites.length * 2.2);
    while (this.carry >= 1 && this.list.length < MAX_RIPPLES) {
      this.carry -= 1;
      const s = sites[Math.floor(rand() * sites.length)]!;
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * s.r;
      this.list.push({ x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d, z: s.z, age: 0, life: 0.45 + rand() * 0.35, size: 0.6 + rand() * 0.6 });
    }
    if (this.carry > 1) this.carry = 1;
  }

  clear(): void {
    this.list.length = 0;
    this.carry = 0;
  }
}

/** Shared view state read by other view modules (footstep audio): current ground wetness and rain. */
export const groundWeather = { wet: 0, rain: 0 };
