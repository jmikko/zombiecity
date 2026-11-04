import type { Vec3 } from '../../core/types';
import { TileFlags } from '../../core/types';
import { getTimeOfDay } from '../../core/clock';
import { FloorMat } from '../../data/materials';
import type { Simulation } from '../../sim/sim_loop';
import type { AudioEngine } from './audio_engine';
import type { SfxName } from './spatial';
import { COVER_LEAVES, COVER_VARIANTS, groundCoverOf, seasonPhase } from '../art/flora';
import { groundWeather, puddleAt } from '../fx/wet_ground';
import { gaitOf, recipeDuration, stepRecipe, surfaceFor, zombieGait, zombieStepStride, type StepRecipe, type Surface } from './footsteps';

/**
 * Surface-aware footsteps: the floor under each step (snow cover and puddles
 * from the same rules the renderer draws) picks a synth recipe. The sim emits
 * human steps; zombie footfalls near the player are made up here from movement.
 */
const NATURAL = new Set<number>([FloorMat.GRASS, FloorMat.FOREST, FloorMat.DIRT, FloorMat.FIELD, FloorMat.PLOWED]);
const ZOMBIE_STEP_RANGE = 12;
const MAX_ZOMBIE_STEPS_PER_SEC = 8;

/** Surface under a world point, as the player would see it. */
export function surfaceAt(sim: Simulation, p: Vec3): Surface {
  const w = sim.state.world;
  const x = Math.floor(p.x);
  const y = Math.floor(p.y);
  const z = Math.max(0, Math.round(p.z));
  const id = w.get('floorId', x, y, z);
  const f = w.flags(x, y, z);
  const outdoor = !(f & TileFlags.INTERIOR_TILE) && !(w.flags(x, y, z + 1) & (TileFlags.SOLID_FLOOR | TileFlags.ROOF));
  if (!outdoor) return surfaceFor(id, { snow: false, puddle: false });
  const phase = seasonPhase(getTimeOfDay(sim.state.clock).day);
  const cover = groundCoverOf(phase, NATURAL.has(id), x, y, id === FloorMat.ASPHALT || id === FloorMat.ROAD_LINE);
  const snow = cover >= 0 && Math.floor(cover / COVER_VARIANTS) !== COVER_LEAVES;
  return surfaceFor(id, { snow, puddle: !snow && puddleAt(x, y, id, groundWeather.wet) !== null });
}

export function playStep(e: AudioEngine, out: AudioNode, r: StepRecipe): void {
  const ctx = e.ctx;
  if (!ctx) return;
  const t = ctx.currentTime + 0.005;
  for (const l of r.noise) {
    const src = e.noiseSource();
    if (!src) return;
    const f = ctx.createBiquadFilter();
    f.type = l.filter;
    f.frequency.value = l.freq * (0.92 + Math.random() * 0.16);
    f.Q.value = l.q;
    const g = ctx.createGain();
    e.envelope(g.gain, t + l.delay, l.attack, l.peak, l.dur);
    src.connect(f).connect(g).connect(out);
    src.start(t + l.delay, Math.random() * 0.5);
    src.stop(t + l.delay + l.attack + l.dur + 0.05);
  }
  const th = r.thump;
  if (th) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(th.f0, t + th.delay);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, th.f1), t + th.delay + th.dur);
    const g = ctx.createGain();
    e.envelope(g.gain, t + th.delay, 0.003, th.peak, th.dur);
    o.connect(g).connect(out);
    o.start(t + th.delay);
    o.stop(t + th.delay + th.dur + 0.05);
  }
}

export type StepEmit = (name: SfxName, at: Vec3, radius: number, scale: number) => void;

export class Footsteps {
  private tracked = new Map<number, { x: number; y: number; acc: number }>();
  private budget = 0;

  /** Recipe and its length for a step sound at `at`. */
  recipe(sim: Simulation, name: SfxName, at: Vec3): { recipe: StepRecipe; duration: number } {
    const recipe = stepRecipe(surfaceAt(sim, at), gaitOf(name));
    return { recipe, duration: recipeDuration(recipe) };
  }

  /** Footfalls of moving zombies near the listener (view-only; the sim emits none for them). */
  trackZombies(sim: Simulation, dt: number, emit: StepEmit): void {
    const p = sim.state.player.actor.pos;
    this.budget = Math.min(MAX_ZOMBIE_STEPS_PER_SEC, this.budget + dt * MAX_ZOMBIE_STEPS_PER_SEC);
    const seen = new Set<number>();
    for (const z of sim.state.zombies) {
      const a = z.actor;
      if (a.dead || Math.abs(a.pos.x - p.x) > ZOMBIE_STEP_RANGE || Math.abs(a.pos.y - p.y) > ZOMBIE_STEP_RANGE) continue;
      seen.add(a.id);
      let t = this.tracked.get(a.id);
      if (!t) { this.tracked.set(a.id, (t = { x: a.pos.x, y: a.pos.y, acc: Math.random() })); continue; }
      const d = Math.hypot(a.pos.x - t.x, a.pos.y - t.y);
      t.x = a.pos.x;
      t.y = a.pos.y;
      if (d > 2) continue; // teleport / streaming
      t.acc += d;
      if (t.acc < zombieStepStride(z.type)) continue;
      t.acc = 0;
      if (this.budget < 1) continue;
      this.budget -= 1;
      const gait = zombieGait(z.type, Math.hypot(a.vel.x, a.vel.y));
      emit(gait === 'soft' ? 'stepSoft' : gait === 'heavy' ? 'stepHeavy' : 'step', a.pos, 8, 0.5);
    }
    for (const id of this.tracked.keys()) if (!seen.has(id)) this.tracked.delete(id);
  }
}
