import { Rectangle, type Graphics } from 'pixi.js';
import type { FurnitureDef } from '../../data/furniture_registry';
import type { ViewAngle } from '../view_rotation';
import { box, type Paint } from './iso_draw';
import { ext, footShadow } from './furniture_kit';
import { HOME_DRAWS, PLUMBED_PIPE_TOP } from './furniture_home';
import { MISC_DRAWS } from './furniture_misc';
import { RURAL_DRAWS } from './furniture_rural';
import { VEHICLE_DRAWS } from './furniture_vehicles';
import { WORLD_DRAWS } from './furniture_world';
import { COMPOUND_DRAWS } from './compound_art';

/** Furniture silhouettes baked per registry entry (one texture per id and tone). */

export function furnitureFrame(def: FurnitureDef): Rectangle {
  if (def.vehicle) {
    return new Rectangle(-68, -def.height - 28, 136, def.height + 76);
  }
  const top = def.key === 'SINK_PLUMBED' ? PLUMBED_PIPE_TOP + 8 : def.height + 40;
  return new Rectangle(-36, -top, 72, top + 40);
}

/** Registry keys with a dedicated silhouette (the rest fall back to a plain box). */
export const FURNITURE_ART_KEYS = new Set([
  ...Object.keys(HOME_DRAWS),
  ...Object.keys(MISC_DRAWS),
  ...Object.keys(RURAL_DRAWS),
  ...Object.keys(VEHICLE_DRAWS),
  ...Object.keys(WORLD_DRAWS),
  ...Object.keys(COMPOUND_DRAWS),
]);

export function drawFurniture(g: Graphics, def: FurnitureDef, p: Paint, angle: ViewAngle = 0): void {
  const draw = VEHICLE_DRAWS[def.key] ?? HOME_DRAWS[def.key] ?? MISC_DRAWS[def.key] ?? RURAL_DRAWS[def.key] ?? WORLD_DRAWS[def.key] ?? COMPOUND_DRAWS[def.key];
  if (!def.outdoor) footShadow(g, ext(0.1, 0.9, 0.1, 0.9));
  if (draw) draw(g, def, p, angle);
  else box(g, 0.12, def.height, def.color, p);
}
