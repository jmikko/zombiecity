import type { WorldGrid } from '../sim/world/chunk_manager';
import type { EdgeStructure } from '../sim/world/tile_flags';
import { isLowWall } from '../data/materials';
import { wallDecorOf } from './art/variants';
import { pickGraffiti, type GraffitiWorld } from './art/graffiti';
import { decorCode, graffitiCode } from './tex_codes';
import { desaturate } from './color';
import type { RotatedEdge } from './view_rotation';

export type { GraffitiWorld };

/** What is painted or hung on the camera-facing face of a wall: baked texture code + colour (white = untinted). */
export interface WallMark { code: number; color: number; }

const NO_TINT = 0xffffff;

/**
 * Interior decor (paintings, clocks ...) wins over graffiti; graffiti needs a full-height plain
 * wall (see art/graffiti.pickGraffiti). FOG desaturates the spray like the rest of the scene.
 */
export function wallMarkOf(
  marks: GraffitiWorld | undefined, world: WorldGrid, x: number, y: number, z: number, edge: 'N' | 'W',
  s: EdgeStructure, mat: number, re: RotatedEdge, side: number, fog: boolean,
): WallMark | null {
  if (s !== 'WALL') return null;
  if (side === 1) {
    const d = wallDecorOf(x, y, edge);
    if (d >= 0) return { code: decorCode(re.edge, d), color: NO_TINT };
  }
  if (!marks) return null;
  const faceIsSelf = re.faceX === x && re.faceY === y;
  const backX = faceIsSelf ? (edge === 'W' ? x - 1 : x) : x;
  const backY = faceIsSelf ? (edge === 'N' ? y - 1 : y) : y;
  const interior = side === 1;
  const buildingId = interior ? world.get('buildingId', re.faceX, re.faceY, z) : world.get('buildingId', backX, backY, z);
  const m = pickGraffiti({
    x, y, z, edge, faceX: re.faceX, faceY: re.faceY, structure: s, low: isLowWall(mat), faceInterior: interior, buildingId,
  }, marks);
  if (!m) return null;
  return { code: graffitiCode(re.edge, m.variant), color: fog ? desaturate(m.color, 0.85) : m.color };
}

/** Channel-wise product of two 0xRRGGBB colours (spray colour x wall light). */
export function mulTint(a: number, b: number): number {
  if (b === NO_TINT) return a;
  const ch = (s: number): number => Math.round((((a >> s) & 255) * ((b >> s) & 255)) / 255);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
