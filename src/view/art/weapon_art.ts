import type { GraphicsContext } from 'pixi.js';
import type { PoseId } from '../anim/pose';
import { project, type P3, type Skeleton } from '../anim/skeleton';
import { ITEMS } from '../../data/items_registry';

/** Weapons held in the right hand, drawn in the actor's local frame and projected. */

export type WeaponArt = 'none' | 'bat' | 'knife' | 'hammer' | 'crowbar' | 'axe' | 'pistol' | 'shotgun' | 'baton' | 'machete' | 'throwable';

const BY_ITEM: Record<string, WeaponArt> = {
  BaseballBat: 'bat', KitchenKnife: 'knife', Hammer: 'hammer', Crowbar: 'crowbar', FireAxe: 'axe', Pistol9mm: 'pistol', Shotgun: 'shotgun',
  Nightstick: 'baton', Machete: 'machete', Molotov: 'throwable', AlarmClock: 'throwable', Firecrackers: 'throwable',
};

export function weaponArtFor(itemId: string | null): WeaponArt {
  if (!itemId) return 'none';
  if (BY_ITEM[itemId]) return BY_ITEM[itemId];
  const it = ITEMS.get(itemId);
  if (!it) return 'none';
  if (it.throwable) return 'throwable';
  if (it.weapon) {
    if (it.weapon.kind === 'FIREARM') {
      return (it.weapon.pellets || it.weapon.range > 20 || (it.weapon.magazine ?? 0) > 15) ? 'shotgun' : 'pistol';
    }
    if (it.weapon.kind === 'BLADE') {
      return it.weapon.damage >= 2.0 ? 'axe' : it.weapon.damage >= 1.2 ? 'machete' : 'knife';
    }
    if (it.weapon.kind === 'BLUNT') {
      return it.weapon.range >= 1.3 ? 'bat' : it.weapon.damage >= 1.2 ? 'crowbar' : 'baton';
    }
  }
  return 'none';
}

const LENGTH: Record<WeaponArt, number> = {
  none: 0, bat: 0.36, knife: 0.12, hammer: 0.2, crowbar: 0.3, axe: 0.38, pistol: 0.1, shotgun: 0.42, baton: 0.28, machete: 0.3, throwable: 0.06,
};
const Z = 32; // px of height per tile unit, so directions mix f/r/z sensibly

/** Unit direction (local f, r, z-in-tiles) the weapon points to for a pose. */
function direction(s: Skeleton, pose: PoseId, kind: WeaponArt): P3 {
  if (pose === 'aim_pistol' || pose === 'aim_gun') return [1, 0, 0.05];
  if (pose === 'swing' || pose === 'ready') {
    const h = s.haR;
    const sh = s.shR;
    const d: P3 = [h[0] - sh[0], h[1] - sh[1], (h[2] - sh[2]) / Z + (pose === 'ready' ? 0.5 : 0)];
    const l = Math.hypot(...d) || 1;
    return [d[0] / l, d[1] / l, d[2] / l];
  }
  if (kind === 'shotgun') return [0.55, -0.45, 0.7];
  if (kind === 'pistol') return [0.6, 0, -0.8];
  return [0.35, 0.05, -0.93];
}

export function drawWeapon(c: GraphicsContext, s: Skeleton, pose: PoseId, kind: WeaponArt, a: number): void {
  if (kind === 'none') return;
  const len = LENGTH[kind];
  const d = direction(s, pose, kind);
  const h = s.haR;
  const at = (t: number): [number, number] => {
    const p = project([h[0] + d[0] * t, h[1] + d[1] * t, h[2] + d[2] * t * Z], a);
    return [p[0], p[1]];
  };
  const seg = (t0: number, t1: number, width: number, color: number): void => {
    const [x0, y0] = at(t0);
    const [x1, y1] = at(t1);
    c.moveTo(x0, y0).lineTo(x1, y1).stroke({ width, color, cap: 'round' });
  };
  switch (kind) {
    case 'bat':
      seg(-0.03, 0.08, 2.4, 0xd0c8b8); // white grip tape
      seg(0.08, len, 3.8, 0xb88e52); // wood barrel
      seg(0.12, len - 0.04, 1.4, 0xdfb478); // wood highlight
      break;
    case 'knife':
      seg(-0.02, 0.04, 2.4, 0x1a1a1a);
      seg(0.04, len, 2.0, 0xd8dde2);
      seg(0.06, len, 0.8, 0xffffff); // blade edge highlight
      break;
    case 'hammer': {
      seg(-0.03, len, 2.0, 0x8a6238);
      const [x, y] = at(len);
      c.rect(x - 3.5, y - 2, 7, 4).fill(0x3e4248);
      c.rect(x - 3, y - 2, 6, 1.2).fill(0x6e7480);
      break;
    }
    case 'crowbar':
      seg(-0.02, len, 2.2, 0x9e2a22);
      seg(len - 0.05, len + 0.03, 2.2, 0x9e2a22);
      seg(len + 0.01, len + 0.04, 2.2, 0xc8cdd4); // silver prying edge
      seg(-0.03, -0.01, 2.2, 0xc8cdd4); // silver heel chisel
      break;
    case 'axe': {
      seg(-0.04, len, 2.4, 0x9a7040);
      const [x0, y0] = at(len - 0.1);
      const [x1, y1] = at(len);
      c.poly([x0, y0, x1, y1, x1 + 5, y1 + 3, x0 + 5, y0 - 2]).fill(0xb02a22).stroke({ width: 0.8, color: 0x2a1010 });
      c.moveTo(x0 + 5, y0 - 2).lineTo(x1 + 5, y1 + 3).stroke({ width: 1.2, color: 0xe0e6ec }); // steel cutting edge
      break;
    }
    case 'pistol': {
      seg(0, len, 3.2, 0x222428);
      seg(0.02, len, 1.0, 0x5a5e68); // top slide glint
      const [x, y] = at(0.01);
      c.rect(x - 1.2, y, 2.4, 4).fill(0x181a1c);
      break;
    }
    case 'baton':
      seg(-0.02, len, 2.8, 0x1c1c1e);
      seg(-0.02, 0.06, 3.2, 0x323236); // textured grip
      break;
    case 'machete':
      seg(-0.03, 0.05, 2.4, 0x2a2018);
      seg(0.05, len, 3.0, 0xb8bcc2);
      seg(0.07, len, 1.0, 0xf0f4f8); // cutting edge
      break;
    case 'throwable': {
      const [x, y] = at(0.03);
      c.roundRect(x - 2.5, y - 4, 5, 7, 1.5).fill(0x5a7a4a).stroke({ width: 0.8, color: 0x1a1a1a });
      break;
    }
    case 'shotgun':
      seg(-0.16, 0.02, 3.6, 0x6e4828); // stock
      seg(0.02, len, 2.6, 0x222428); // barrel
      seg(0.04, len, 0.8, 0x545864); // barrel highlight
      break;
  }
}

/** Is the weapon hand nearer the camera than the chest (draw weapon over the body)? */
export function weaponInFront(s: Skeleton, a: number): boolean {
  const hand = project(s.haR, a)[2];
  const chest = project([(s.shL[0] + s.shR[0]) / 2, 0, s.shL[2]], a)[2];
  return hand >= chest - 0.01;
}
