import { mix32, tileHash } from './variants';

/**
 * Wall graffiti and scrawled warnings (PURE: no Pixi, unit-tested in tests/view_graffiti.test.ts).
 *
 * One mark at most per wall face, keyed by the edge and the tile the face looks into, so the
 * two sides of a wall differ. Only plain, full-height walls are painted (never doors, windows,
 * railings, fences or bars). Most marks are ambient (pleas, tallies, arrows, rumours); faction
 * territories carry their tags; and some are *meaningful*, read from sim facts: a building
 * fitted with a burglar alarm gets "ALARM!" in the middle of its south and north walls, a
 * building that really holds many of the dead gets "INFECTED INSIDE" / "DON'T GO IN" on its
 * sides and red crosses. Warnings sit on the ground floor, where people spray.
 */

export const GRAFFITI_IDS = [
  'DONT_GO_IN', 'DEAD_INSIDE', 'HELP_US', 'THEY_HEAR_YOU', 'NO_FOOD_HERE', 'SAFE_ZONE', 'TALLY', 'RED_X', 'ARROW',
  'ALARM', 'INFECTED_INSIDE', 'TAG_RAIDERS', 'TAG_COMMUNE', 'TAG_MILITIA',
] as const;
export type GraffitiId = (typeof GRAFFITI_IDS)[number];
export const GRAFFITI_VARIANTS = GRAFFITI_IDS.length;

/** Text marks read their words from the UI tables (`graffiti.<id>`); the rest are pure drawings. */
export const GRAFFITI_TEXT: Partial<Record<GraffitiId, string>> = {
  DONT_GO_IN: 'graffiti.dontGoIn', DEAD_INSIDE: 'graffiti.deadInside', HELP_US: 'graffiti.helpUs', THEY_HEAR_YOU: 'graffiti.theyHearYou',
  NO_FOOD_HERE: 'graffiti.noFoodHere', SAFE_ZONE: 'graffiti.safeZone', ALARM: 'graffiti.alarm', INFECTED_INSIDE: 'graffiti.infectedInside',
  TAG_RAIDERS: 'graffiti.tagRaiders', TAG_COMMUNE: 'graffiti.tagCommune', TAG_MILITIA: 'graffiti.tagMilitia',
};

export const SPRAY = { RED: 0xb3261e, BLACK: 0x221f1e, WHITE: 0xe8e4d8, YELLOW: 0xd9ae2a, GREEN: 0x4c8c3a, BLUE: 0x3a5c98 } as const;

const COLORS: Record<GraffitiId, readonly number[]> = {
  DONT_GO_IN: [SPRAY.RED, SPRAY.BLACK], DEAD_INSIDE: [SPRAY.RED, SPRAY.BLACK], HELP_US: [SPRAY.WHITE, SPRAY.BLACK, SPRAY.RED],
  THEY_HEAR_YOU: [SPRAY.BLACK, SPRAY.RED], NO_FOOD_HERE: [SPRAY.BLACK, SPRAY.WHITE], SAFE_ZONE: [SPRAY.GREEN, SPRAY.WHITE],
  TALLY: [SPRAY.BLACK, SPRAY.WHITE], RED_X: [SPRAY.RED], ARROW: [SPRAY.WHITE, SPRAY.YELLOW, SPRAY.BLACK],
  ALARM: [SPRAY.YELLOW, SPRAY.RED], INFECTED_INSIDE: [SPRAY.RED], TAG_RAIDERS: [SPRAY.RED, SPRAY.BLACK],
  TAG_COMMUNE: [SPRAY.GREEN], TAG_MILITIA: [SPRAY.BLUE, SPRAY.WHITE],
};

export type FactionTag = 'RAIDERS' | 'COMMUNE' | 'MILITIA';
const TAG_OF: Record<FactionTag, GraffitiId> = { RAIDERS: 'TAG_RAIDERS', COMMUNE: 'TAG_COMMUNE', MILITIA: 'TAG_MILITIA' };
const AMBIENT: readonly GraffitiId[] = ['HELP_US', 'THEY_HEAR_YOU', 'NO_FOOD_HERE', 'SAFE_ZONE', 'TALLY', 'ARROW'];
const DENSE_EXTRA: readonly GraffitiId[] = ['RED_X', 'DEAD_INSIDE', 'DONT_GO_IN', 'TALLY'];
const INSIDE_DENSE: readonly GraffitiId[] = ['DEAD_INSIDE', 'TALLY', 'HELP_US'];

/** Living + dormant dead inside a building from which it counts as "infected". */
export const DENSE_ZOMBIES = 5;
export const AMBIENT_OUTSIDE = 0.03;
export const AMBIENT_INSIDE = 0.012;
export const FACTION_OUTSIDE = 0.1;
export const DENSE_OUTSIDE = 0.1;
export const DENSE_INSIDE = 0.04;
/** How far from the middle of a building side the anchored warning may slide to find a plain wall. */
export const ANCHOR_REACH = 4;

export type EdgeKind = 'WALL' | 'DOOR' | 'WINDOW' | 'NONE';

export interface WallSite {
  x: number; y: number; z: number; edge: 'N' | 'W';
  /** The tile the visible face looks into. */
  faceX: number; faceY: number;
  structure: EdgeKind;
  /** Waist-high or see-through material (railing, fence, chain-link, bars). */
  low: boolean;
  faceInterior: boolean;
  /** Building the wall belongs to (the face's building inside, the one behind it outside; 0 = none). */
  buildingId: number;
}

export interface BuildingFacts { zombies: number; alarmed: boolean; rect: { x0: number; y0: number; x1: number; y1: number }; }

export interface GraffitiWorld {
  seed: number;
  facts(buildingId: number): BuildingFacts | null;
  factionAt(x: number, y: number): FactionTag | null;
  /** Full-height plain wall on this edge (no opening, not low)? */
  plainWall(x: number, y: number, z: number, edge: 'N' | 'W'): boolean;
}

export interface GraffitiMark { id: GraffitiId; variant: number; color: number; }

export function graffitiHash(seed: number, x: number, y: number, z: number, edge: 'N' | 'W', faceX: number, faceY: number): number {
  const face = (faceX - x) * 3 + (faceY - y) + 4;
  return mix32(tileHash(x, y) ^ mix32((seed >>> 0) + z * 0x9e3779b1 + (edge === 'N' ? 0x67a1 : 0x2f9b) + face * 0x01000193));
}

type Side = 'N' | 'S' | 'E' | 'W';

/** Which side of the building rect an exterior face sits on (null = not on the perimeter, seen from outside). */
export function perimeterSide(site: WallSite, r: BuildingFacts['rect']): Side | null {
  if (site.edge === 'N' && site.x >= r.x0 && site.x < r.x1) {
    if (site.y === r.y1 && site.faceY === r.y1) return 'S';
    if (site.y === r.y0 && site.faceY === r.y0 - 1) return 'N';
  }
  if (site.edge === 'W' && site.y >= r.y0 && site.y < r.y1) {
    if (site.x === r.x1 && site.faceX === r.x1) return 'E';
    if (site.x === r.x0 && site.faceX === r.x0 - 1) return 'W';
  }
  return null;
}

/** The anchored wall of a side: the plain wall nearest the middle (scanning mid, +1, -1, +2, ...). */
export function isAnchor(site: WallSite, side: Side, r: BuildingFacts['rect'], world: GraffitiWorld): boolean {
  const horizontal = side === 'N' || side === 'S';
  const lo = horizontal ? r.x0 : r.y0;
  const hi = horizontal ? r.x1 : r.y1;
  const mid = Math.floor((lo + hi - 1) / 2);
  const along = horizontal ? site.x : site.y;
  for (let k = 0; k <= ANCHOR_REACH * 2; k++) {
    const a = mid + (k % 2 === 1 ? (k + 1) / 2 : -k / 2);
    if (a < lo || a >= hi) continue;
    const ex = horizontal ? a : site.x;
    const ey = horizontal ? site.y : a;
    if (world.plainWall(ex, ey, site.z, site.edge)) return a === along;
  }
  return false;
}

function anchoredWarning(f: BuildingFacts, side: Side): GraffitiId | null {
  const dense = f.zombies >= DENSE_ZOMBIES;
  if (f.alarmed && (side === 'S' || side === 'N')) return 'ALARM';
  if (dense) return side === 'S' || side === 'W' ? 'INFECTED_INSIDE' : side === 'E' ? 'DONT_GO_IN' : 'DEAD_INSIDE';
  return null;
}

function mark(id: GraffitiId, h: number, interior: boolean): GraffitiMark {
  const cols = COLORS[id];
  let color = cols[(h >>> 20) % cols.length] as number;
  if (interior && color === SPRAY.WHITE) color = SPRAY.BLACK;
  return { id, variant: GRAFFITI_IDS.indexOf(id), color };
}

const pickFrom = (list: readonly GraffitiId[], h: number): GraffitiId => list[(h >>> 12) % list.length] as GraffitiId;

export function pickGraffiti(site: WallSite, world: GraffitiWorld): GraffitiMark | null {
  if (site.structure !== 'WALL' || site.low) return null;
  const h = graffitiHash(world.seed, site.x, site.y, site.z, site.edge, site.faceX, site.faceY);
  const roll = (h % 10007) / 10007;
  const facts = site.buildingId > 0 ? world.facts(site.buildingId) : null;
  const dense = !!facts && facts.zombies >= DENSE_ZOMBIES;
  if (!site.faceInterior) {
    if (site.z !== 0) return null;
    const side = facts ? perimeterSide(site, facts.rect) : null;
    if (facts && side) {
      const warn = anchoredWarning(facts, side);
      if (warn && isAnchor(site, side, facts.rect, world)) return mark(warn, h, false);
      if (dense && roll < DENSE_OUTSIDE) return mark(pickFrom(DENSE_EXTRA, h), h, false);
    }
    const tag = world.factionAt(site.faceX + 0.5, site.faceY + 0.5);
    if (tag && roll >= 1 - FACTION_OUTSIDE) return mark(TAG_OF[tag], h, false);
    return roll < AMBIENT_OUTSIDE ? mark(pickFrom(AMBIENT, h), h, false) : null;
  }
  if (dense && roll < DENSE_INSIDE) return mark(pickFrom(INSIDE_DENSE, h), h, true);
  return roll >= 1 - AMBIENT_INSIDE ? mark(pickFrom(AMBIENT, h), h, true) : null;
}

/** Split a message into at most two lines near the middle space (short texts stay on one line). */
export function graffitiLines(text: string, maxLine = 8): string[] {
  if (text.length <= maxLine || !text.includes(' ')) return [text];
  const mid = text.length / 2;
  let best = -1;
  for (let i = 0; i < text.length; i++) if (text[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return [text.slice(0, best), text.slice(best + 1)];
}
