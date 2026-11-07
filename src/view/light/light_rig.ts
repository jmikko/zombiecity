import type { Simulation } from '../../sim/sim_loop';
import { flashlightActive, BEAM_CONE_DEG, BEAM_RANGE, FLASHLIGHT_LIGHT } from '../../sim/entities/rest_and_light';
import { visionRange, VISION_CONE_DEG, AWARENESS_RADIUS } from '../../sim/world/fov';
import { lineOfSight } from '../../sim/world/raycast';
import { traitBonus } from '../../sim/entities/skills_tracker';
import { headlightsActive } from '../../sim/entities/vehicle_extras';
import { gradeColor, lampLevel, sunShadow, type LightRig, type PointLight } from './light_math';

const DEG = Math.PI / 180;
const MAX_FIRE_LIGHTS = 40;
const FIRE_LIGHT_RANGE = 40;

export interface MuzzleFlash { x: number; y: number; z: number; t: number; }

/**
 * The frame's light rig: daylight grade, the player's vision cone, the
 * flashlight / headlight beam, fires, campfires, running generators and the
 * last muzzle flash. Beam and point lights are stopped by walls and closed
 * doors (`blocked`, the sim's thin-wall line of sight), so light never leaks
 * through into the next room.
 */
export function buildRig(sim: Simulation, ambient: number, hour: number, lvl: number, flicker: number, muzzle: MuzzleFlash | null, flashScale: number): LightRig {
  const p = sim.state.player;
  const a = p.actor;
  const inVeh = p.inVehicleId !== null ? sim.state.vehicles?.find((v) => v.id === p.inVehicleId) : null;
  const headlights = !!(inVeh && headlightsActive(inVeh));
  const on = flashlightActive(p) || headlights;
  const light = on ? Math.max(ambient, FLASHLIGHT_LIGHT) : ambient;
  const fx = headlights && inVeh ? Math.cos(inVeh.angle) : a.facing.x;
  const fy = headlights && inVeh ? Math.sin(inVeh.angle) : a.facing.y;
  const bx = headlights && inVeh ? inVeh.x : a.pos.x;
  const by = headlights && inVeh ? inVeh.y : a.pos.y;
  const pointLights: PointLight[] = [];
  // The nearest few dozen fires light the scene; a wildfire's far edge does not.
  let fireLights = 0;
  for (const f of sim.state.fires) {
    if (fireLights < MAX_FIRE_LIGHTS && f.z === lvl && Math.abs(f.x - a.pos.x) + Math.abs(f.y - a.pos.y) < FIRE_LIGHT_RANGE) {
      fireLights++;
      pointLights.push({ x: f.x + 0.5, y: f.y + 0.5, z: f.z, radius: 4.5, color: [1.0, 0.55, 0.18], intensity: 0.85 });
    }
  }
  for (const c of sim.state.env.campfires) {
    if (c.remaining > 0 && Math.round(c.z) === lvl) {
      pointLights.push({ x: c.x + 0.5, y: c.y + 0.5, z: c.z, radius: 5.5, color: [1.0, 0.62, 0.22], intensity: 0.9 });
    }
  }
  for (const g of sim.state.env.generators) {
    if (g.on && Math.round(g.z) === lvl) {
      pointLights.push({ x: g.x + 0.5, y: g.y + 0.5, z: g.z, radius: 3.5, color: [0.95, 0.9, 0.5], intensity: 0.6 });
    }
  }
  if (muzzle && Math.round(muzzle.z) === lvl) {
    pointLights.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, radius: 6.0, color: [1.0, 0.95, 0.75], intensity: 1.2 * flashScale, flash: true });
  }
  const sun = sunShadow(hour, ambient);
  const world = sim.state.world;
  return {
    ambient,
    lamp: lampLevel(ambient),
    grade: gradeColor(hour, ambient),
    eye: { x: bx, y: by, z: lvl, fx, fy },
    range: visionRange(light, traitBonus(p.skills, 'sightBonus')),
    coneHalf: (VISION_CONE_DEG / 2) * DEG,
    awareness: AWARENESS_RADIUS,
    beam: on ? { x: bx, y: by, z: lvl, fx, fy, range: headlights ? 20 : BEAM_RANGE, half: (headlights ? 40 : BEAM_CONE_DEG / 2) * DEG, intensity: headlights ? 1.0 : flicker } : null,
    pointLights: pointLights.length ? pointLights : undefined,
    sun: { dx: sun.dx, dy: sun.dy, k: sun.alpha / 0.32 },
    blocked: (x0, y0, x1, y1, z) => !lineOfSight(world, x0, y0, x1, y1, z),
  };
}
