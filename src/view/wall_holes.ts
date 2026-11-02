import { holeKey, type BulletHoles } from './fx/fx_state';

export type { BulletHoles };
import type { TextureBank } from './textures';
import type { SpritePool } from './sprite_pool';
import { holeCode } from './tex_codes';
import { worldToRotatedScreen, type RotatedEdge, type ViewAngle } from './view_rotation';

/** How far off the edge line a hole sits: just in front of the wall face (half-thickness 0.04). */
const FACE_OFFSET = 0.05;

/**
 * Bullet holes on the camera-facing side of wall edge (x, y, z, edge): only holes shot from the
 * tile that face looks into show (the other side is behind the wall). Same tint and fade as the wall.
 */
export function putBulletHoles(
  pool: SpritePool, bank: TextureBank, holes: BulletHoles, x: number, y: number, z: number, edge: 'N' | 'W',
  re: RotatedEdge, angle: ViewAngle, tint: number, alpha: number, zIndex: number,
): void {
  const list = holes.at(holeKey(x, y, z, edge));
  if (!list) return;
  for (const h of list) {
    if (h.fromX !== re.faceX || h.fromY !== re.faceY) continue;
    const e = bank.at(holeCode(re.edge, h.variant));
    if (!e) continue;
    const off = edge === 'N' ? (h.fromY === y ? FACE_OFFSET : -FACE_OFFSET) : (h.fromX === x ? FACE_OFFSET : -FACE_OFFSET);
    const p = edge === 'N' ? worldToRotatedScreen(x + h.along, y + off, z, angle) : worldToRotatedScreen(x + off, y + h.along, z, angle);
    pool.put(e, p.x, p.y - h.h, tint, alpha, zIndex);
  }
}
