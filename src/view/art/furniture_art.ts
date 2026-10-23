import { Rectangle, type Graphics } from 'pixi.js';
import type { FurnitureDef } from '../../data/furniture_registry';
import { box, type Paint } from './iso_draw';
import { ext, footShadow } from './furniture_kit';
import { HOME_DRAWS } from './furniture_home';
import { MISC_DRAWS } from './furniture_misc';
import { RURAL_DRAWS } from './furniture_rural';

/** Furniture silhouettes baked per registry entry (one texture per id and tone). */

export function furnitureFrame(def: FurnitureDef): Rectangle {
  return new Rectangle(-36, -def.height - 40, 72, def.height + 80);
}

/** Registry keys with a dedicated silhouette (the rest fall back to a plain box). */
export const FURNITURE_ART_KEYS = new Set([...Object.keys(HOME_DRAWS), ...Object.keys(MISC_DRAWS), ...Object.keys(RURAL_DRAWS)]);

export function drawFurniture(g: Graphics, def: FurnitureDef, p: Paint): void {
  const draw = HOME_DRAWS[def.key] ?? MISC_DRAWS[def.key] ?? RURAL_DRAWS[def.key];
  if (!def.outdoor) footShadow(g, ext(0.1, 0.9, 0.1, 0.9));
  if (draw) draw(g, def, p);
  else box(g, 0.12, def.height, def.color, p);
}
