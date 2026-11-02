import { describe, it, expect } from 'vitest';
import { quietSim, placePlayer, run, give } from './helpers/sim_helpers';
import type { SimEvents } from '../src/sim/events';
import { ParticleSim, MAX_PARTICLES } from '../src/view/fx/particles';
import { BulletHoles, DecalStore, Shake, MAX_BULLET_HOLES, MAX_DECALS, MAX_HOLES_PER_EDGE, holeKey, nextWeather, weatherAmounts, weatherIntensity } from '../src/view/fx/fx_state';
import { attachFx, drainLandings } from '../src/view/fx/fx_events';
import { artRng } from '../src/view/art/variants';
import { hashState } from '../src/sim/save_load';

function sinks(seed = 1) {
  return { particles: new ParticleSim(artRng(seed)), decals: new DecalStore(), shake: new Shake(), rand: artRng(seed + 1), holes: new BulletHoles() };
}

describe('particles', () => {
  it('fall under gravity, land, leave blood landings and expire', () => {
    const p = new ParticleSim(artRng(3));
    p.emit({ kind: 'BLOOD', x: 5, y: 5, z: 0, h: 26, count: 10, dir: 0, spread: 1, speed: [1, 2], up: [10, 40], size: [1, 1] });
    expect(p.list.length).toBe(10);
    for (let i = 0; i < 30; i++) p.step(1 / 30);
    expect(p.landings.length).toBeGreaterThan(0);
    expect(p.list.every((q) => q.h >= 0)).toBe(true);
    for (let i = 0; i < 60; i++) p.step(1 / 30);
    expect(p.list.length).toBe(0);
  });

  it('smoke rises and grows; the pool is capped', () => {
    const p = new ParticleSim(artRng(4));
    p.emit({ kind: 'SMOKE', x: 0, y: 0, z: 0, h: 20, count: 1, dir: 0, spread: 1, speed: [0, 0], up: [5, 5], size: [0.3, 0.3] });
    p.step(0.2);
    expect(p.list[0]!.h).toBeGreaterThan(20);
    expect(p.list[0]!.size).toBeGreaterThan(0.3);
    p.emit({ kind: 'DUST', x: 0, y: 0, z: 0, h: 0, count: MAX_PARTICLES + 50, dir: 0, spread: 7, speed: [0, 1], up: [0, 1], size: [1, 1] });
    expect(p.list.length).toBe(MAX_PARTICLES);
  });
});

describe('decals, shake and weather', () => {
  it('keeps at most MAX_DECALS, recycling the oldest', () => {
    const d = new DecalStore();
    for (let i = 0; i < MAX_DECALS + 25; i++) d.add({ kind: 'BLOOD_DROP', x: i, y: 0, z: 0, scale: 1, rot: 1, variant: 0 });
    expect(d.list.length).toBe(MAX_DECALS);
    expect(d.list[0]!.x).toBe(25);
  });

  it('shakes with trauma and settles back to zero', () => {
    const s = new Shake();
    s.add(0.6);
    let peak = 0;
    for (let i = 0; i < 10; i++) { const o = s.update(1 / 60); peak = Math.max(peak, Math.hypot(o.x, o.y)); }
    expect(peak).toBeGreaterThan(0.5);
    for (let i = 0; i < 120; i++) s.update(1 / 60);
    expect(s.update(1 / 60)).toEqual({ x: 0, y: 0 });
  });

  it('cycles weather modes with slowly varying, bounded intensity', () => {
    expect(nextWeather('clear')).toBe('rain');
    expect(nextWeather('storm')).toBe('clear');
    for (let t = 0; t < 600; t += 7) {
      const i = weatherIntensity(t);
      expect(i).toBeGreaterThanOrEqual(0.35);
      expect(i).toBeLessThanOrEqual(1);
      expect(Math.abs(weatherIntensity(t + 0.1) - i)).toBeLessThan(0.02);
    }
    expect(weatherAmounts('clear', 1, false)).toEqual({ rain: 0, fog: 0 });
    expect(weatherAmounts('rain', 1, true).rain).toBeLessThan(weatherAmounts('rain', 1, false).rain);
  });
});

describe('bus-driven effects', () => {
  it('turns visible combat events into blood, flashes, decals and shake', () => {
    const sim = quietSim();
    placePlayer(sim, 14.5, 21.5);
    sim.refreshFov();
    const fx = sinks();
    attachFx(sim, fx);
    const a = sim.state.player.actor;
    sim.bus.emit('SHOT_FIRED', { shooterId: a.id, origin: { ...a.pos }, angle: 0, range: 10 });
    expect(fx.particles.list.some((p) => p.kind === 'FLASH')).toBe(true);
    expect(fx.particles.list.some((p) => p.kind === 'SMOKE')).toBe(true);
    expect(fx.shake.trauma).toBeGreaterThan(0);
    sim.bus.emit('WOUND_INFLICTED', { victimId: a.id, region: 'ARM_L' as never, type: 'SCRATCH', infectious: false });
    expect(fx.particles.list.some((p) => p.kind === 'BLOOD')).toBe(true);
    sim.bus.emit('FURNITURE_CHANGED', { x: 14, y: 21, z: 0, kind: 'BROKEN' });
    expect(fx.decals.list.some((d) => d.kind === 'DEBRIS')).toBe(true);
    for (let i = 0; i < 40; i++) fx.particles.step(1 / 30);
    drainLandings(fx.particles, fx.decals, () => 0);
    expect(fx.decals.list.some((d) => d.kind === 'BLOOD_DROP')).toBe(true);
  });

  it('spawns no particles for events out of sight, but still records decals', () => {
    const sim = quietSim();
    placePlayer(sim, 2.5, 2.5);
    sim.refreshFov();
    const fx = sinks();
    attachFx(sim, fx);
    sim.bus.emit('EDGE_BROKEN', { edge: { x: 14, y: 18, z: 0, edge: 'N' }, kind: 'WINDOW' });
    expect(fx.particles.list.length).toBe(0);
    expect(fx.decals.list.filter((d) => d.kind === 'GLASS').length).toBeGreaterThan(0);
  });

  it('a shot that hits nobody leaves a bullet hole on the side of the wall it came from', () => {
    const sim = quietSim();
    placePlayer(sim, 12.5, 20.5);
    give(sim, 'Pistol9mm');
    const p = sim.state.player;
    p.equipped = 'Pistol9mm';
    p.loadedAmmo = 15;
    sim.refreshFov();
    const fx = sinks();
    attachFx(sim, fx);
    const impacts: SimEvents['BULLET_IMPACT'][] = [];
    sim.bus.on('BULLET_IMPACT', (e) => impacts.push(e));
    run(sim, 60, { aim: true, aimAt: { x: 12.5, y: 10 } });             // settle aim at the south wall
    run(sim, 30, (t) => ({ aim: true, attack: t === 0, aimAt: { x: 12.5, y: 10 } }));
    expect(impacts.length).toBe(1);
    const e = impacts[0]!;
    expect(e.edge).toMatchObject({ y: 18, z: 0, edge: 'N' });
    expect([e.fromX, e.fromY]).toEqual([e.edge.x, 18]);                  // shot from the yard, south of the wall
    const list = fx.holes.at(holeKey(e.edge.x, 18, 0, 'N'))!;
    expect(list.length).toBe(1);
    expect(list[0]!.along).toBeCloseTo(e.x - e.edge.x, 5);
    expect(fx.particles.list.some((q) => q.kind === 'DUST' || q.kind === 'SPLINTER')).toBe(true);
  });

  it('keeps bullet holes capped per wall and overall', () => {
    const holes = new BulletHoles();
    const hole = { along: 0.5, h: 30, fromX: 0, fromY: 0, variant: 0 };
    for (let i = 0; i < MAX_HOLES_PER_EDGE + 5; i++) holes.add(holeKey(1, 1, 0, 'N'), hole);
    expect(holes.at(holeKey(1, 1, 0, 'N'))!.length).toBe(MAX_HOLES_PER_EDGE);
    for (let i = 0; i < MAX_BULLET_HOLES; i++) holes.add(holeKey(i % 1000, 2 + Math.floor(i / 1000), 0, 'W'), hole);
    expect(holes.count).toBe(MAX_BULLET_HOLES);
    expect(holes.at(holeKey(1, 1, 0, 'N'))).toBeUndefined();            // the oldest went first
  });

  it('listening never changes the simulation (hash-identical runs)', () => {
    const a = quietSim();
    const b = quietSim();
    attachFx(b, sinks());
    const walk = (t: number) => ({ moveX: t % 120 < 60 ? 1 : -1, moveY: 0, attack: t % 50 === 0 });
    run(a, 400, walk);
    run(b, 400, walk);
    expect(hashState(b.state)).toBe(hashState(a.state));
  });
});
