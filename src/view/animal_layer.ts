import { Graphics, type Container } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import type { AnimalState } from '../sim/entities/animals';
import { viewLevel } from '../sim/entities/actor';
import { DepthLayer } from '../core/iso_math';
import { rotateVector, rotatedDepthKey, worldToRotatedScreen, type ViewAngle } from './view_rotation';
import { GAITS, gaitPose, newGaitTrack, stepGait, type GaitPose, type GaitTrack } from './anim/gait';

/**
 * Wildlife: deer, rabbits, feral dogs and crows as small procedural silhouettes, depth-sorted in
 * their storey's objects. The player's dog wears a red collar (and a tag while told to stay).
 * A tracking dog works nose-down and leaves a short dotted scent trail; game it carries rides in
 * its mouth. Legs follow a gait cycle driven by the distance moved (anim/gait.ts), so they walk
 * instead of sliding. Like every dynamic actor, animals only show on VISIBLE tiles.
 */

interface Look { fur: number; dark: number; len: number; height: number; leg: number; }
const LOOKS: Record<AnimalState['type'], Look> = {
  DEER: { fur: 0x9a6a3e, dark: 0x5e3e22, len: 15, height: 22, leg: 12 },
  RABBIT: { fur: 0x8a7a66, dark: 0x5a4c3e, len: 6, height: 6, leg: 2 },
  FERAL_DOG: { fur: 0x6e5a44, dark: 0x3e3226, len: 11, height: 13, leg: 7 },
  CROW: { fur: 0x1c1c22, dark: 0x0c0c10, len: 4, height: 4, leg: 1 },
};
const COLLAR = 0xd8302a;
const TRAIL = 0xe0cf98;
const SCALE = 1.3;

export class AnimalLayer {
  private views = new Map<number, Graphics>();
  private gaits = new Map<number, GaitTrack>();
  private lastMs = -1;

  constructor(private containerFor: (level: number) => Container) {}

  update(sim: Simulation, viewLvl: number, lightAt: (x: number, y: number, z: number) => number, angle: ViewAngle = 0): void {
    const seen = new Set<number>();
    const now = performance.now();
    const dt = this.lastMs < 0 ? 0 : Math.min(0.1, (now - this.lastMs) / 1000);
    this.lastMs = now;
    const carried = (sim.state.animals ?? []).find((it) => it.owned && !it.dead)?.dogTask?.carrying ?? null;
    for (const an of sim.state.animals ?? []) {
      const a = an.actor;
      const lvl = viewLevel(a);
      const goneCrow = an.type === 'CROW' && an.dead && !an.fetched && an.id !== carried;
      if (lvl > viewLvl || an.butchered || goneCrow || an.inVehicleId != null || !sim.isVisible(a.pos.x, a.pos.y, lvl)) continue;
      seen.add(an.id);
      let g = this.views.get(an.id);
      if (!g) { g = new Graphics(); this.views.set(an.id, g); }
      g.clear();
      const cam = rotateVector(a.facing.x, a.facing.y, angle);
      const flip = cam.u - cam.v >= 0 ? 1 : -1;
      const p = worldToRotatedScreen(a.pos.x, a.pos.y, a.pos.z, angle);
      if (an.owned && an.dogOrder === 'TRACK' && an.dogTask) this.trail(g, an.dogTask.trail, p, a.pos.z, angle);
      let track = this.gaits.get(an.id);
      if (!track) { track = newGaitTrack(a.pos.x, a.pos.y); this.gaits.set(an.id, track); }
      stepGait(track, a.pos.x, a.pos.y, dt, GAITS[an.type]);
      if (an.dead) this.carcass(g, LOOKS[an.type], flip);
      else this.body(g, an, LOOKS[an.type], flip, gaitPose(GAITS[an.type], track));
      g.position.set(p.x, p.y);
      g.scale.set(SCALE);
      g.tint = lightAt(a.pos.x, a.pos.y, a.pos.z);
      g.zIndex = rotatedDepthKey(a.pos.x, a.pos.y, lvl, an.dead ? DepthLayer.CORPSE : DepthLayer.ACTOR, angle);
      const layer = this.containerFor(Math.max(0, Math.min(3, lvl)));
      if (g.parent !== layer) layer.addChild(g);
      g.visible = true;
    }
    for (const [id, g] of this.views) {
      if (seen.has(id)) continue;
      if ((sim.state.animals ?? []).some((an) => an.id === id)) { g.visible = false; continue; }
      g.destroy();
      this.views.delete(id);
      this.gaits.delete(id);
    }
  }

  private body(g: Graphics, an: AnimalState, k: Look, flip: number, gait: GaitPose): void {
    const fly = an.type === 'CROW' && an.state === 'FLEE' ? 18 : 0;
    const lift = fly + gait.bob * (GAITS[an.type].kind === 'HOP' ? k.height * 0.7 : k.leg);
    g.ellipse(0, 0, k.len * 0.8, k.len * 0.3).fill({ color: 0x000000, alpha: 0.22 });
    const top = k.height - k.leg;
    if (!fly) this.legs(g, k, flip, gait, lift);
    g.ellipse(0, -k.leg - top / 2 - lift, k.len * 0.6, top / 2 + 1).fill(k.fur);
    const sniff = an.type === 'FERAL_DOG' && an.owned && (an.dogOrder === 'TRACK' || !!an.dogTask?.sniffing);
    const hx = flip * k.len * (sniff ? 0.78 : 0.62);
    const hy = -k.height - lift + (sniff ? 6 : 0);          // nose to the ground
    g.circle(hx, hy, Math.max(1.6, k.len * 0.3)).fill(k.fur);
    if (an.type === 'CROW') {
      g.poly([hx + flip * 1.5, hy, hx + flip * 4, hy + 0.8, hx + flip * 1.5, hy + 1.6]).fill(0x3a3428);
      if (fly) for (const s of [-1, 1]) g.poly([0, -fly - 2, s * 7, -fly - 7, s * 4, -fly]).fill(k.fur);
      return;
    }
    g.ellipse(hx + flip * k.len * 0.25, hy + 1, k.len * 0.18, k.len * 0.12).fill(k.dark);  // snout
    if (an.type === 'DEER') {
      for (const s of [-2, 2]) g.moveTo(hx + s, hy - 3).lineTo(hx + s * 2, hy - 9).stroke({ width: 1.2, color: 0xd8c8a8 });
    }
    if (an.type === 'RABBIT') g.ellipse(hx - flip, hy - 4, 0.9, 3).fill(k.fur);
    if (an.type === 'FERAL_DOG') {
      const ty = -k.height + 3 - lift;
      g.moveTo(-flip * k.len * 0.6, ty).lineTo(-flip * k.len * (0.95 - Math.abs(gait.tail) * 0.06), ty - 4 + gait.tail * 1.6).stroke({ width: 1.5, color: k.dark });
      g.poly([hx - 2, hy - 2, hx - 1, hy - 6, hx + 1, hy - 2]).fill(k.dark);                  // ear
      if (an.owned) {
        g.moveTo(hx - flip * 3, hy + 1).lineTo(hx - flip * 1, hy + 3.5).stroke({ width: 2.8, color: COLLAR });
        if (an.stay) g.circle(hx - flip * 1.5, hy + 5, 1.3).fill(0xf0d060);
      } else if ((an.tame ?? 0) > 0) {
        g.circle(hx, hy - 9, 1.5).fill({ color: 0xf0d060, alpha: 0.8 });                      // warming to you
      }
    }
  }

  /** Four legs from the hips to the feet; a lifted leg bends at the knee (hind legs at the hock, backwards). */
  private legs(g: Graphics, k: Look, flip: number, gait: GaitPose, lift: number): void {
    const width = Math.max(1, k.len / 8);
    const reach = k.len * 0.2;
    gait.legs.forEach((leg, i) => {
      const hipX = flip * [-0.55, -0.35, 0.35, 0.55][i]! * k.len;
      const hipY = -k.leg - lift;
      const footX = hipX + flip * leg.swing * reach;
      const footY = -leg.lift * k.leg * 0.35;
      const bend = leg.lift * k.leg * 0.25 * (i < 2 ? -1 : 1) * flip;
      const kneeX = (hipX + footX) / 2 + bend;
      const kneeY = (hipY + footY) / 2;
      g.moveTo(hipX, hipY).lineTo(kneeX, kneeY).lineTo(footX, footY).stroke({ width, color: k.dark, join: 'round', cap: 'round' });
    });
  }

  /** Fading paw dots along the dog's recent path (oldest faintest), drawn under it. */
  private trail(g: Graphics, pts: readonly number[], at: { x: number; y: number }, z: number, angle: ViewAngle): void {
    const n = pts.length / 2;
    for (let i = 0; i < n; i++) {
      const q = worldToRotatedScreen(pts[i * 2] as number, pts[i * 2 + 1] as number, z, angle);
      g.circle((q.x - at.x) / SCALE, (q.y - at.y) / SCALE, 1.1).fill({ color: TRAIL, alpha: 0.15 + 0.5 * (i / n) });
    }
  }

  private carcass(g: Graphics, k: Look, flip: number): void {
    g.ellipse(0, -2, k.len * 0.75, Math.max(2, k.height * 0.18)).fill(k.dark);
    g.circle(flip * k.len * 0.7, -2, Math.max(1.4, k.len * 0.22)).fill(k.dark);
    g.ellipse(0, 1, k.len * 0.6, 2).fill({ color: 0x5a0e0e, alpha: 0.5 });
  }

  destroy(): void {
    for (const g of this.views.values()) g.destroy();
    this.views.clear();
    this.gaits.clear();
  }
}
