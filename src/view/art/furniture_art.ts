import { Rectangle, type Graphics } from 'pixi.js';
import type { FurnitureDef } from '../../data/furniture_registry';
import { shade } from '../color';
import { box, diamond, type Paint } from './iso_draw';

/** Furniture silhouettes baked per registry entry. */

export function furnitureFrame(def: FurnitureDef): Rectangle {
  return new Rectangle(-34, -def.height - 30, 68, def.height + 64);
}

export function drawFurniture(g: Graphics, def: FurnitureDef, p: Paint): void {
  const h = def.height;
  g.poly(diamond(0.12)).fill({ color: 0x000000, alpha: 0.18 });
  if (def.key === 'TREE') {
    g.poly(diamond(0.42, 0)).fill(p(0x4a3420));
    g.rect(-3, -h + 30, 6, h - 14).fill(p(0x5a3e24));
    g.circle(0, -h + 26, 22).fill(p(def.color));
    g.circle(-8, -h + 18, 12).fill(p(shade(def.color, 1.2)));
    g.circle(9, -h + 30, 13).fill(p(shade(def.color, 0.85)));
    return;
  }
  if (def.key === 'BUSH') {
    g.ellipse(0, 12, 20, 11).fill(p(def.color));
    g.ellipse(-5, 8, 10, 6).fill(p(shade(def.color, 1.2)));
    return;
  }
  box(g, def.key === 'TOILET' ? 0.28 : 0.12, h, def.color, p);
  if (def.key === 'STOVE') {
    for (const [x, y] of [[-6, -h + 13], [6, -h + 13], [0, -h + 18], [0, -h + 8]]) g.circle(x as number, y as number, 3).stroke({ width: 1.2, color: p(0x222222) });
  } else if (def.container) {
    g.moveTo(-12, -h + 22).lineTo(12, -h + 34).stroke({ width: 1, color: p(shade(def.color, 0.5)) });
  }
}
