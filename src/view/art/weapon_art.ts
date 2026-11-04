import type { GraphicsContext } from 'pixi.js';
import type { PoseId } from '../anim/pose';
import { project, type P3, type Skeleton } from '../anim/skeleton';
import { ITEMS } from '../../data/items_registry';

/** Weapons held in the right hand, drawn in the actor's local frame and projected. */

export type WeaponArt =
  | 'none' | 'bat' | 'knife' | 'hammer' | 'crowbar' | 'axe' | 'pistol' | 'shotgun'
  | 'baton' | 'machete' | 'throwable' | 'chainsaw' | 'bow' | 'crossbow' | 'spear'
  | 'sword' | 'maul' | 'rifle' | 'machinegun' | 'pan' | 'prod' | 'whip' | 'cane'
  | 'pipe' | 'block';

const BY_ITEM: Record<string, WeaponArt> = {
  BaseballBat: 'bat', CricketBat: 'bat', AluminiumBat: 'bat', SpikedBat: 'bat', HockeyStick: 'bat', PickaxeHandle: 'bat',
  KitchenKnife: 'knife', HuntingKnife: 'knife', BoningKnife: 'knife', BoxCutter: 'knife', Scalpel: 'knife', StraightRazor: 'knife', ShatteredBottle: 'knife', BowieKnife: 'knife', Wakizashi: 'knife', Gladius: 'knife',
  Katana: 'sword', Longsword: 'sword', Broadsword: 'sword', CavalrySaber: 'sword',
  Machete: 'machete', Kukri: 'machete', Parang: 'machete', LawnmowerBlade: 'machete', PruningSaw: 'machete',
  Hammer: 'hammer', ClawHammer: 'hammer', AnvilHammer: 'hammer', CricketMallet: 'hammer',
  WarMaul: 'maul', Sledgehammer: 'maul',
  Crowbar: 'crowbar', PipeWrench: 'crowbar', TireIron: 'crowbar', FirePoker: 'crowbar', MasonryChisel: 'crowbar',
  Pitchfork: 'spear', Halberd: 'spear', PikePole: 'spear', Harpoon: 'spear', RebarSpike: 'spear', BoatOar: 'spear', PoolCue: 'spear',
  FireAxe: 'axe', CrashAxe: 'axe', FellingAxe: 'axe', Hatchet: 'axe', Pulaski: 'axe', IceAxe: 'axe', TacticalTomahawk: 'axe', HedgeShears: 'axe', Billhook: 'axe', HayHook: 'knife', GardenHoe: 'axe',
  Pistol9mm: 'pistol', Snubnose22: 'pistol', MagnumRevolver: 'pistol', MachinePistol: 'pistol', FlintlockPistol: 'pistol', FlareGun: 'pistol', PepperGun: 'pistol', NailGun: 'pistol', RivetGun: 'pistol', Slingshot: 'bow',
  Shotgun: 'shotgun', CombatShotgun: 'shotgun', SawedOffShotgun: 'shotgun', PuntGun: 'shotgun',
  HuntingRifle: 'rifle', LeverActionRifle: 'rifle', MarksmanRifle: 'rifle', BullpupRifle: 'rifle', LeafBlower: 'rifle',
  LightMachineGun: 'machinegun',
  CompoundBow: 'bow', RecurveBow: 'bow', HeavyCrossbow: 'crossbow', Speargun: 'crossbow',
  HuntingBow: 'bow', Crossbow: 'crossbow', Spear: 'spear', StoneSpear: 'spear',
  Chainsaw: 'chainsaw', ConcreteSaw: 'chainsaw', RotaryLawnEdger: 'chainsaw',
  Nightstick: 'baton', RiotBaton: 'baton', TrenchClub: 'baton', RollingPin: 'baton', BilliardBallSock: 'baton',
  WalkingCane: 'cane', StunGun: 'prod', CattleProd: 'prod',
  ScaffoldingPipe: 'pipe', ExhaustPipe: 'pipe',
  CastIronSkillet: 'pan', ConcreteBlock: 'block',
  Bullwhip: 'whip', CarBatteryShockWhip: 'whip',
  Molotov: 'throwable', AlarmClock: 'throwable', Firecrackers: 'throwable', Flashbang: 'throwable', ThermiteGrenade: 'throwable', ChloramineBomb: 'throwable', PebbleBottle: 'throwable', PropaneBomb: 'throwable', SignalFlare: 'throwable',
};

export function weaponArtFor(itemId: string | null): WeaponArt {
  if (!itemId) return 'none';
  if (BY_ITEM[itemId]) return BY_ITEM[itemId];
  const it = ITEMS.get(itemId);
  if (!it) return 'none';
  if (it.throwable) return 'throwable';
  if (it.weapon) {
    if (it.id.includes('Saw') || it.id === 'Chainsaw') return 'chainsaw';
    if (it.weapon.kind === 'FIREARM') {
      return (it.weapon.pellets || it.weapon.range > 20 || (it.weapon.magazine ?? 0) > 15) ? 'shotgun' : 'pistol';
    }
    if (it.weapon.kind === 'BLADE') {
      return it.name.includes('Axe') || it.name.includes('Hatchet') ? 'axe' : it.weapon.damage >= 1.2 ? 'machete' : 'knife';
    }
    if (it.weapon.kind === 'BLUNT') {
      return it.weapon.range >= 1.3 ? 'bat' : it.weapon.damage >= 1.2 ? 'crowbar' : 'baton';
    }
  }
  return 'none';
}

const LENGTH: Record<WeaponArt, number> = {
  none: 0, bat: 0.36, knife: 0.12, hammer: 0.2, crowbar: 0.3, axe: 0.38,
  pistol: 0.1, shotgun: 0.42, baton: 0.28, machete: 0.3, throwable: 0.06,
  chainsaw: 0.44, bow: 0.40, crossbow: 0.36, spear: 0.58, sword: 0.45,
  maul: 0.42, rifle: 0.48, machinegun: 0.50, pan: 0.22, prod: 0.35,
  whip: 0.48, cane: 0.40, pipe: 0.46, block: 0.20,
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
  if (kind === 'shotgun' || kind === 'rifle' || kind === 'machinegun' || kind === 'crossbow' || kind === 'bow') {
    return [0.55, -0.45, 0.7];
  }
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
    case 'chainsaw':
      seg(-0.06, 0.08, 4.8, 0xdf5418); // safety orange motor body
      seg(-0.04, 0.02, 2.0, 0x222224); // black top handle
      seg(0.08, len, 3.4, 0xb8c0c8); // steel guide bar
      seg(0.1, len - 0.02, 1.2, 0x444a52); // bar track groove
      seg(0.08, len, 0.8, 0xeef2f8); // saw teeth edge glint
      break;
    case 'bow': {
      const [x0, y0] = at(0);
      const [x1, y1] = at(len * 0.5);
      c.moveTo(x0, y0).lineTo(x1 - 5, y1 - 8).stroke({ width: 2.2, color: 0x3d4538 });
      c.moveTo(x0, y0).lineTo(x1 + 5, y1 + 8).stroke({ width: 2.2, color: 0x3d4538 });
      c.moveTo(x1 - 5, y1 - 8).lineTo(x0 - 2, y0).lineTo(x1 + 5, y1 + 8).stroke({ width: 0.9, color: 0xeef2f6 });
      break;
    }
    case 'crossbow': {
      seg(-0.08, len, 2.8, 0x5a3e26);
      const [px, py] = at(len * 0.7);
      c.moveTo(px - 7, py - 4).lineTo(px + 7, py + 4).stroke({ width: 2.5, color: 0x8a929a });
      c.moveTo(px - 7, py - 4).lineTo(at(0)[0], at(0)[1]).lineTo(px + 7, py + 4).stroke({ width: 0.9, color: 0xeef2f6 });
      break;
    }
    case 'spear': {
      seg(-0.16, len, 2.2, 0x825a32);
      const [x, y] = at(len);
      c.poly([x - 2, y, x + 2, y, x, y - 6]).fill(0xd0d8e2).stroke({ width: 0.8, color: 0x3a4048 });
      break;
    }
    case 'sword': {
      seg(-0.06, 0.04, 2.6, 0x1a1a1a);
      const [gx, gy] = at(0.04);
      c.rect(gx - 3.5, gy - 1.2, 7, 2.4).fill(0x8a9098);
      seg(0.04, len, 2.4, 0xd0d8e2);
      seg(0.06, len - 0.02, 0.8, 0xffffff);
      break;
    }
    case 'maul': {
      seg(-0.12, len, 2.5, 0x6e4828);
      const [mx, my] = at(len);
      c.rect(mx - 4, my - 3.5, 8, 7).fill(0x383c42).stroke({ width: 0.8, color: 0x1e2024 });
      c.rect(mx - 3.5, my - 3, 7, 1.5).fill(0x7a828e);
      break;
    }
    case 'rifle': {
      seg(-0.18, 0.04, 3.4, 0x5a361c);
      seg(0.04, len, 2.2, 0x222428);
      seg(0.06, len, 0.8, 0x545864);
      const [rx, ry] = at(0.02);
      c.rect(rx - 1.5, ry - 3.2, 4, 1.8).fill(0x1a1c20);
      break;
    }
    case 'machinegun': {
      seg(-0.16, 0.04, 3.8, 0x2e3034);
      seg(0.04, len, 3.2, 0x202226);
      seg(0.06, len - 0.04, 1.0, 0x505660);
      const [bx, by] = at(0.02);
      c.rect(bx - 2.5, by + 1, 5, 4.5).fill(0x4a5838);
      break;
    }
    case 'pan': {
      seg(-0.02, 0.08, 2.4, 0x1e1e20);
      const [px, py] = at(len);
      c.circle(px, py, 5.5).fill(0x18181a).stroke({ width: 1.2, color: 0x484850 });
      break;
    }
    case 'prod': {
      seg(-0.02, len, 2.6, 0xaa241c);
      const [tx, ty] = at(len);
      c.moveTo(tx - 2, ty).lineTo(tx - 2, ty - 3).stroke({ width: 1.2, color: 0xd0d8e2 });
      c.moveTo(tx + 2, ty).lineTo(tx + 2, ty - 3).stroke({ width: 1.2, color: 0xd0d8e2 });
      c.moveTo(tx - 1.5, ty - 2).lineTo(tx + 1.5, ty - 2).stroke({ width: 1.0, color: 0x60d8ff });
      break;
    }
    case 'whip': {
      seg(-0.02, 0.08, 3.0, 0x3d2414);
      const [w0, h0] = at(0.08);
      const [w1, h1] = at(len * 0.5);
      const [w2, h2] = at(len);
      c.moveTo(w0, h0).bezierCurveTo(w1 - 4, h1 + 4, w1 + 4, h1 - 4, w2, h2).stroke({ width: 1.5, color: 0x4a2e18 });
      break;
    }
    case 'cane': {
      seg(0, len, 2.2, 0x402014);
      const [cx, cy] = at(0);
      c.arc(cx - 1.5, cy, 3, Math.PI, 0).stroke({ width: 2.2, color: 0x402014 });
      const [fx, fy] = at(len);
      c.circle(fx, fy, 1.5).fill(0xd4af37);
      break;
    }
    case 'pipe': {
      seg(-0.04, len, 3.4, 0x6e747c);
      seg(-0.02, len - 0.02, 1.2, 0xb0b8c0);
      const [px, py] = at(len);
      c.rect(px - 2.5, py - 2.5, 5, 5).fill(0x50545c);
      break;
    }
    case 'block': {
      const [bx, by] = at(0.08);
      c.rect(bx - 5.5, by - 4, 11, 8).fill(0x8c9096).stroke({ width: 1.2, color: 0x3a3c40 });
      break;
    }
  }
}

/** Is the weapon hand nearer the camera than the chest (draw weapon over the body)? */
export function weaponInFront(s: Skeleton, a: number): boolean {
  const hand = project(s.haR, a)[2];
  const chest = project([(s.shL[0] + s.shR[0]) / 2, 0, s.shL[2]], a)[2];
  return hand >= chest - 0.01;
}
