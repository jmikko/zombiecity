import { Container, Graphics } from 'pixi.js';
import { DepthLayer } from '../core/iso_math';
import type { Simulation } from '../sim/sim_loop';
import { burntVariant, furnitureByKey } from '../data/furniture_registry';
import { VEHICLE_DRAWS, drawSedan } from './art/furniture_vehicles';
import type { VehicleState } from '../sim/entities/vehicle';
import { shade } from './color';
import { rotateVector, rotatedDepthKey, worldToRotatedScreen, type ViewAngle } from './view_rotation';

const CARDINAL_SCREEN_ANGLES = [Math.atan2(16, 32), Math.atan2(16, -32), Math.atan2(-16, -32), Math.atan2(-16, 32)];

export type VehicleLight = (x: number, y: number, z: number) => number;

interface VehicleView { root: Container; contact: Graphics; gfx: Graphics; }

/** Drivable vehicles: the nearest baked model rotated to the exact heading, a contact shadow, siren lights. */
export class VehicleLayer {
  private views = new Map<number, VehicleView>();
  private seen = new Set<number>();

  constructor(private containerFor: (level: number) => Container) {}

  update(sim: Simulation, viewLvl: number, lightAt: VehicleLight, angle: ViewAngle): void {
    this.seen.clear();
    const list = sim.state.vehicles ?? [];
    for (const v of list) {
      if (Math.round(v.z) > viewLvl || !sim.isVisible(v.x, v.y, Math.round(v.z))) continue;
      this.draw(v, lightAt, angle);
    }
    for (const [id, vv] of this.views) {
      if (this.seen.has(id)) continue;
      vv.root.visible = false;
      if (!list.some((v) => v.id === id)) {
        vv.root.destroy({ children: true });
        this.views.delete(id);
      }
    }
  }

  private draw(v: VehicleState, lightAt: VehicleLight, angle: ViewAngle): void {
    let vv = this.views.get(v.id);
    if (!vv) {
      const root = new Container();
      const contact = new Graphics();
      for (let i = 0; i < 8; i++) contact.ellipse(0, 0, 56 - i * 5.5, 25 - i * 2.4).fill({ color: 0x000000, alpha: 0.05 });
      const gfx = new Graphics();
      root.addChild(contact, gfx);
      vv = { root, contact, gfx };
      this.views.set(v.id, vv);
    }
    this.seen.add(v.id);
    vv.root.visible = true;

    const p = worldToRotatedScreen(v.x, v.y, v.z, angle);
    vv.root.x = p.x;
    vv.root.y = p.y;
    const frac = ((v.x - Math.floor(v.x)) + (v.y - Math.floor(v.y))) / 2;
    vv.root.zIndex = rotatedDepthKey(v.x, v.y, v.z, DepthLayer.FURNITURE, angle, frac);
    const container = this.containerFor(Math.max(0, Math.min(3, Math.round(v.z))));
    if (vv.root.parent !== container) container.addChild(vv.root);

    vv.gfx.clear();
    const model = v.type === 'POLICE_CRUISER' ? 'CAR_POLICE' : v.type === 'VAN' ? 'VAN' : (v.type === 'PICKUP' || v.type === 'ARMY_TRUCK') ? 'TRUCK' : 'CAR';
    const fKey = v.parts.body.condition <= 0 ? burntVariant(model).key : model;
    const def = furnitureByKey(fKey);
    const draw = VEHICLE_DRAWS[fKey] ?? drawSedan;
    const tint = lightAt(v.x, v.y, v.z);

    // Continuous 2.5D orientation: the nearest cardinal model, rotated by the remaining screen angle.
    const camDir = rotateVector(Math.cos(v.angle), Math.sin(v.angle), angle);
    const screenHeading = Math.atan2((camDir.u + camDir.v) * 16, (camDir.u - camDir.v) * 32);
    let bestK: ViewAngle = 0;
    let minDiff = Infinity;
    let bestDelta = 0;
    for (let k = 0; k < 4; k++) {
      const diff = Math.atan2(Math.sin(screenHeading - CARDINAL_SCREEN_ANGLES[k]!), Math.cos(screenHeading - CARDINAL_SCREEN_ANGLES[k]!));
      if (Math.abs(diff) < minDiff) { minDiff = Math.abs(diff); bestK = k as ViewAngle; bestDelta = diff; }
    }
    // Pivot around the vehicle's ground center (0, 16); the contact shadow turns with the body.
    vv.gfx.pivot.set(0, 16);
    vv.gfx.position.set(0, 0);
    vv.gfx.rotation = bestDelta;
    vv.contact.rotation = bestDelta;

    draw(vv.gfx, def, (col) => shade(col, ((tint >> 16) & 0xff) / 255), bestK);
    if (v.sirenOn) {
      const flash = Math.floor(Date.now() / 180) % 2 === 0;
      vv.gfx.circle(flash ? -4 : 4, -14, 5).fill({ color: flash ? 0xff2222 : 0x2266ff, alpha: 0.9 });
      vv.gfx.circle(flash ? -4 : 4, -14, 12).fill({ color: flash ? 0xff3333 : 0x4488ff, alpha: 0.35 });
      vv.gfx.ellipse(0, 16, 26, 13).fill({ color: flash ? 0xff1111 : 0x1144ff, alpha: 0.18 });
    }
  }

  destroy(): void {
    for (const v of this.views.values()) v.root.destroy({ children: true });
    this.views.clear();
  }
}
