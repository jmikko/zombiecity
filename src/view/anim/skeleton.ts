import { FRAME_COUNTS, type PoseId } from './pose';

/**
 * Pure procedural skeletons. Joints live in the actor's local frame:
 * f = forward and r = right (tile units), z = height (px). `project` turns
 * them into screen offsets for a facing angle plus a depth (toward camera).
 */

export type Build = 'HUMAN' | 'SHAMBLER' | 'SPRINTER' | 'BRUTE' | 'SCREAMER' | 'CRAWLER' | 'RIOT' | 'BLOATER' | 'STALKER';

export interface BuildDef { sh: number; hp: number; scale: number; lean: number; head: number; limb: number; }

export const BUILDS: Readonly<Record<Build, BuildDef>> = {
  HUMAN: { sh: 0.135, hp: 0.085, scale: 1, lean: 0, head: 6, limb: 4.8 },
  SHAMBLER: { sh: 0.135, hp: 0.085, scale: 0.97, lean: 0.07, head: 6, limb: 4.6 },
  SPRINTER: { sh: 0.115, hp: 0.07, scale: 1.03, lean: 0.1, head: 5.6, limb: 3.8 },
  BRUTE: { sh: 0.2, hp: 0.13, scale: 1.16, lean: 0.05, head: 6.6, limb: 7.2 },
  SCREAMER: { sh: 0.1, hp: 0.065, scale: 1.04, lean: -0.01, head: 5.8, limb: 3.2 },
  CRAWLER: { sh: 0.12, hp: 0.08, scale: 0.95, lean: 0, head: 6, limb: 4.2 },
  RIOT: { sh: 0.16, hp: 0.1, scale: 1.05, lean: 0.04, head: 6.8, limb: 5.6 },
  BLOATER: { sh: 0.15, hp: 0.17, scale: 1.02, lean: 0.03, head: 6, limb: 5.4 },
  STALKER: { sh: 0.11, hp: 0.065, scale: 1.06, lean: 0.12, head: 5.6, limb: 3.4 },
};

export type Joint = 'head' | 'neck' | 'shL' | 'shR' | 'elL' | 'elR' | 'haL' | 'haR' | 'hipL' | 'hipR' | 'knL' | 'knR' | 'ftL' | 'ftR';
export type P3 = [number, number, number];
export type Skeleton = Record<Joint, P3>;

const lerp = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

interface Gait { stride: number; lift: number; arm: number; handZ: number; bob: number; }
const GAITS: Partial<Record<PoseId, Gait>> = {
  walk: { stride: 0.13, lift: 4, arm: 0.1, handZ: 19, bob: 1 },
  run: { stride: 0.2, lift: 7, arm: 0.15, handZ: 24, bob: 2 },
  sneak: { stride: 0.08, lift: 3, arm: 0.04, handZ: 15, bob: 0.5 },
  carry: { stride: 0.1, lift: 3, arm: 0, handZ: 47, bob: 0.5 },
  zwalk: { stride: 0.07, lift: 2, arm: 0.03, handZ: 30, bob: 1.5 },
};

function legs(b: BuildDef, k: number, hipZ: number, s: Skeleton, ph: number, g: Gait | undefined, lean: number): void {
  for (const [side, off] of [['L', 0], ['R', Math.PI]] as const) {
    const r = side === 'L' ? -b.hp : b.hp;
    const p = ph + off;
    const ff = g ? Math.sin(p) * g.stride : 0;
    const lift = g && Math.cos(p) > 0 ? Math.cos(p) * g.lift * (side === 'R' && g === GAITS.zwalk ? 0.3 : 1) : 0;
    const hip: P3 = [lean * 0.3, r, hipZ];
    const foot: P3 = [ff, r * 1.1, lift];
    const bend = hipZ < 16 * k ? 0.08 : 0.035;
    s[side === 'L' ? 'hipL' : 'hipR'] = hip;
    s[side === 'L' ? 'ftL' : 'ftR'] = foot;
    s[side === 'L' ? 'knL' : 'knR'] = [(hip[0] + foot[0]) / 2 + bend + (lift > 0 ? 0.03 : 0), r, hipZ * 0.5 + lift * 0.6];
  }
}

function arms(b: BuildDef, s: Skeleton, haL: P3, haR: P3, out = 0.03): void {
  s.haL = haL;
  s.haR = haR;
  s.elL = lerp(s.shL, haL, 0.5);
  s.elR = lerp(s.shR, haR, 0.5);
  s.elL[1] -= out;
  s.elR[1] += out;
  s.elL[2] -= 1.5;
  s.elR[2] -= 1.5;
  void b;
}

function torso(b: BuildDef, k: number, s: Skeleton, lean: number, shZ: number, headZ: number, twist = 0, headBack = 0): void {
  s.shL = [lean - twist, -b.sh, shZ];
  s.shR = [lean + twist, b.sh, shZ];
  s.neck = [lean * 1.1, 0, shZ + 2 * k];
  s.head = [lean * 1.2 - headBack, 0, headZ + headBack * 20];
}

/** Lying flat along the facing direction (head toward +f). */
function lying(b: BuildDef, s: Skeleton, splay: number): void {
  const pts: Record<Joint, P3> = {
    head: [0.36, 0, 5], neck: [0.27, 0, 4], shL: [0.22, -b.sh, 3], shR: [0.22, b.sh, 3],
    elL: [0.1, -b.sh - 0.04 - splay * 0.5, 2], elR: [0.1, b.sh + 0.04 + splay * 0.5, 2],
    haL: [0.0 + splay, -b.sh - 0.04 - splay, 2], haR: [0.0 + splay, b.sh + 0.04 + splay, 2],
    hipL: [-0.06, -b.hp, 3], hipR: [-0.06, b.hp, 3], knL: [-0.22, -b.hp - splay * 0.3, 3], knR: [-0.22, b.hp + splay * 0.3, 3],
    ftL: [-0.38, -b.hp - splay * 0.6, 2], ftR: [-0.38, b.hp + splay * 0.6, 2],
  };
  Object.assign(s, pts);
}

export function skeleton(build: Build, pose: PoseId, frame: number): Skeleton {
  const b = BUILDS[build];
  const k = b.scale;
  const s = {} as Skeleton;
  if (pose === 'lie' || pose === 'dead') {
    lying(b, s, pose === 'dead' ? 0.12 : 0);
    return s;
  }
  const n = FRAME_COUNTS[pose];
  const ph = (frame / n) * Math.PI * 2;
  if (pose === 'crawl') {
    const sw = Math.sin(ph) * 0.06;
    Object.assign(s, {
      head: [0.22, 0, 12], neck: [0.15, 0, 9], shL: [0.08, -b.sh, 8], shR: [0.08, b.sh, 8],
      haL: [0.3 + sw, -0.15, 2], haR: [0.3 - sw, 0.15, 2], elL: [0.2 + sw * 0.5, -0.16, 7], elR: [0.2 - sw * 0.5, 0.16, 7],
      hipL: [-0.22, -b.hp, 4], hipR: [-0.22, b.hp, 4], knL: [-0.38, -b.hp, 2], knR: [-0.38, b.hp, 2],
      ftL: [-0.54, -b.hp - 0.02, 1], ftR: [-0.52, b.hp + 0.02, 1],
    } satisfies Skeleton);
    return s;
  }
  const g = GAITS[pose];
  const sneak = pose === 'sneak';
  const zombie = pose === 'zwalk' || pose === 'zlunge' || pose === 'scream';
  let lean = b.lean + (pose === 'run' ? 0.06 : 0) + (sneak ? 0.07 : 0) + (pose === 'zlunge' ? 0.05 + frame * 0.04 : 0);
  const bob = g ? Math.abs(Math.sin(ph)) * g.bob : 0;
  const hipZ = (sneak ? 13 : 19) * k + bob;
  const shZ = (sneak ? 26 : 33) * k + bob - (zombie ? 2 : 0);
  const headZ = (sneak ? 33 : 41) * k + bob - (zombie ? 3 : 0);
  if (pose === 'swing') lean += 0.03;
  const twist = pose === 'swing' ? [0.03, 0.05, -0.05, -0.04][frame] ?? 0 : 0;
  torso(b, k, s, lean, shZ, headZ, twist, pose === 'scream' ? 0.04 : 0);
  legs(b, k, hipZ, s, ph, g, lean);
  const sw = g ? Math.sin(ph) * g.arm : 0;
  const hz = (g?.handZ ?? 19) * k;
  switch (pose) {
    case 'aim_gun': arms(b, s, [0.27, -0.01, 31 * k], [0.12, 0.06, 29 * k]); break;
    case 'aim_pistol': arms(b, s, [0.27, 0.0, 33 * k], [0.28, 0.02, 33 * k], 0.01); break;
    case 'ready': arms(b, s, [0.12, -0.06, 25 * k], [0.08, 0.13, 30 * k]); break;
    case 'swing': {
      const R: P3[] = [[-0.02, 0.17, 40], [-0.07, 0.12, 46], [0.24, -0.02, 30], [0.17, -0.12, 18]];
      const r = R[frame] ?? R[0]!;
      arms(b, s, [0.1, -0.12, 22 * k], [r[0], r[1], r[2] * k]);
      break;
    }
    case 'carry': arms(b, s, [0.05, -0.08, hz], [0.05, 0.08, hz], 0.05); break;
    case 'zwalk': arms(b, s, [0.22 + sw, -0.08, hz], [0.24 - sw, 0.09, hz - 2]); break;
    case 'zlunge': arms(b, s, [0.2 + frame * 0.08, -0.07, 32 * k], [0.2 + frame * 0.08, 0.07, 33 * k]); break;
    case 'scream': arms(b, s, [0.04, -0.22, 32 * k], [0.04, 0.22, 32 * k], 0.06); break;
    default: arms(b, s, [-sw, -b.sh - 0.02, hz], [sw, b.sh + 0.02, hz]);
  }
  return s;
}

/** Screen offset (px) and depth (toward the camera) of a local joint for facing angle `a` (radians). */
export function project(p: P3, a: number): [number, number, number] {
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const dx = p[0] * c - p[1] * sn;
  const dy = p[0] * sn + p[1] * c;
  return [(dx - dy) * 32, (dx + dy) * 16 - p[2], dx + dy];
}
