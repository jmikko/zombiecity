import { describe, it, expect } from 'vitest';
import {
  pickGraffiti, graffitiLines, GRAFFITI_IDS, GRAFFITI_TEXT, AMBIENT_OUTSIDE, AMBIENT_INSIDE, DENSE_ZOMBIES,
  type BuildingFacts, type FactionTag, type GraffitiId, type GraffitiWorld, type WallSite,
} from '../src/view/art/graffiti';
import { mulTint } from '../src/view/wall_marks';
import { EN } from '../src/i18n/en';

const RECT = { x0: 100, y0: 200, x1: 112, y1: 210 };

function world(opts: { facts?: Partial<BuildingFacts>; faction?: FactionTag | null; seed?: number; windows?: Set<string> } = {}): GraffitiWorld {
  const facts: BuildingFacts = { zombies: 0, alarmed: false, rect: RECT, ...opts.facts };
  return {
    seed: opts.seed ?? 7,
    facts: (id) => (id === 1 ? facts : null),
    factionAt: () => opts.faction ?? null,
    plainWall: (x, y, _z, edge) => !opts.windows?.has(`${x},${y},${edge}`),
  };
}

/** Exterior faces of building 1 on its south side (edge N on row y1, face looking south). */
const southSide = (): WallSite[] => {
  const out: WallSite[] = [];
  for (let x = RECT.x0; x < RECT.x1; x++) out.push({ x, y: RECT.y1, z: 0, edge: 'N', faceX: x, faceY: RECT.y1, structure: 'WALL', low: false, faceInterior: false, buildingId: 1 });
  return out;
};
const eastSide = (): WallSite[] => {
  const out: WallSite[] = [];
  for (let y = RECT.y0; y < RECT.y1; y++) out.push({ x: RECT.x1, y, z: 0, edge: 'W', faceX: RECT.x1, faceY: y, structure: 'WALL', low: false, faceInterior: false, buildingId: 1 });
  return out;
};

/** Many free-standing / unrelated wall faces scattered over the map. */
function scatter(n: number, interior: boolean, buildingId = 0): WallSite[] {
  const out: WallSite[] = [];
  for (let i = 0; i < n; i++) {
    const x = (i * 37) % 997;
    const y = Math.floor(i / 7) * 3 + (i % 5);
    const edge = i % 2 === 0 ? 'N' : 'W';
    out.push({ x, y, z: 0, edge, faceX: x, faceY: y, structure: 'WALL', low: false, faceInterior: interior, buildingId });
  }
  return out;
}

const ids = (sites: WallSite[], w: GraffitiWorld): (GraffitiId | null)[] => sites.map((s) => pickGraffiti(s, w)?.id ?? null);

describe('wall graffiti picker', () => {
  it('is deterministic per wall face and seed, and the two sides of a wall differ', () => {
    const sites = scatter(4000, false);
    expect(ids(sites, world())).toEqual(ids(sites, world()));
    expect(ids(sites, world({ seed: 8 }))).not.toEqual(ids(sites, world()));
    const front = sites.map((s) => pickGraffiti(s, world())?.id ?? null);
    const back = sites.map((s) => pickGraffiti({ ...s, faceX: s.edge === 'W' ? s.x - 1 : s.x, faceY: s.edge === 'N' ? s.y - 1 : s.y }, world())?.id ?? null);
    expect(back).not.toEqual(front);
  });

  it('paints a few percent of exterior walls and fewer interior walls', () => {
    const n = 20000;
    const out = ids(scatter(n, false), world()).filter(Boolean).length / n;
    const inn = ids(scatter(n, true), world()).filter(Boolean).length / n;
    expect(out).toBeGreaterThan(AMBIENT_OUTSIDE * 0.7);
    expect(out).toBeLessThan(AMBIENT_OUTSIDE * 1.3);
    expect(inn).toBeGreaterThan(AMBIENT_INSIDE * 0.6);
    expect(inn).toBeLessThan(AMBIENT_INSIDE * 1.4);
  });

  it('never paints doors, windows, open edges, railings, fences or bars', () => {
    const w = world({ facts: { alarmed: true, zombies: 20 }, faction: 'RAIDERS' });
    for (const structure of ['DOOR', 'WINDOW', 'NONE'] as const) {
      expect([...scatter(3000, false, 1), ...southSide()].every((s) => pickGraffiti({ ...s, structure }, w) === null)).toBe(true);
    }
    expect([...scatter(3000, false, 1), ...southSide()].every((s) => pickGraffiti({ ...s, low: true }, w) === null)).toBe(true);
  });

  it('marks alarmed buildings with ALARM! once in the middle of the south side, and never elsewhere', () => {
    const marks = ids(southSide(), world({ facts: { alarmed: true } }));
    expect(marks.filter((m) => m === 'ALARM')).toHaveLength(1);
    expect(marks.indexOf('ALARM')).toBe(Math.floor((RECT.x1 - RECT.x0 - 1) / 2));
    // Without an alarm no wall anywhere says so.
    const plain = world();
    expect([...ids(scatter(20000, false, 1), plain), ...ids(southSide(), plain), ...ids(eastSide(), plain)]).not.toContain('ALARM');
  });

  it('slides the anchored warning to the nearest plain wall when the middle is a window', () => {
    const mid = RECT.x0 + Math.floor((RECT.x1 - RECT.x0 - 1) / 2);
    const w = world({ facts: { alarmed: true }, windows: new Set([`${mid},${RECT.y1},N`]) });
    const sites = southSide().map((s) => (s.x === mid ? { ...s, structure: 'WINDOW' as const } : s));
    const marks = ids(sites, w);
    expect(marks.filter((m) => m === 'ALARM')).toHaveLength(1);
    expect(sites[marks.indexOf('ALARM')]!.x).toBe(mid + 1);
  });

  it('warns about buildings full of the dead, and only those', () => {
    const dense = world({ facts: { zombies: DENSE_ZOMBIES } });
    expect(ids(southSide(), dense)).toContain('INFECTED_INSIDE');
    expect(ids(eastSide(), dense)).toContain('DONT_GO_IN');
    const warnings: GraffitiId[] = ['INFECTED_INSIDE', 'DEAD_INSIDE', 'DONT_GO_IN', 'RED_X'];
    const calm = world({ facts: { zombies: DENSE_ZOMBIES - 1 } });
    const all = [...ids(scatter(20000, false, 1), calm), ...ids(scatter(20000, true, 1), calm), ...ids(southSide(), calm), ...ids(eastSide(), calm)];
    expect(all.filter((m) => m && warnings.includes(m))).toEqual([]);
    // Dense buildings get extra red crosses and warnings on their other walls too (seen over many games).
    let extra = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const w = world({ seed, facts: { zombies: DENSE_ZOMBIES } });
      const marks = ids(southSide(), w);
      marks.forEach((m, i) => { if (i !== Math.floor((RECT.x1 - RECT.x0 - 1) / 2) && m && warnings.includes(m)) extra++; });
    }
    expect(extra).toBeGreaterThan(150);
    expect(extra).toBeLessThan(600);
  });

  it('keeps exterior graffiti on the ground floor', () => {
    const w = world({ facts: { alarmed: true, zombies: 30 } });
    expect(ids(southSide().map((s) => ({ ...s, z: 1 })), w).every((m) => m === null)).toBe(true);
    expect(ids(scatter(5000, false).map((s) => ({ ...s, z: 2 })), w).every((m) => m === null)).toBe(true);
  });

  it('sprays faction tags only inside that faction territory', () => {
    const tags = ids(scatter(5000, false), world({ faction: 'COMMUNE' }));
    expect(tags.filter((m) => m === 'TAG_COMMUNE').length).toBeGreaterThan(300);
    expect(tags.filter((m) => m === 'TAG_RAIDERS' || m === 'TAG_MILITIA')).toEqual([]);
    expect(ids(scatter(20000, false), world()).filter((m) => m?.startsWith('TAG_'))).toEqual([]);
  });

  it('has English words for every text mark and splits long ones into two lines', () => {
    for (const id of GRAFFITI_IDS) {
      const key = GRAFFITI_TEXT[id];
      if (key) expect(EN[key], id).toBeTruthy();
    }
    expect(graffitiLines('HELP US')).toEqual(['HELP US']);
    expect(graffitiLines('INFECTED INSIDE')).toEqual(['INFECTED', 'INSIDE']);
    expect(graffitiLines("DON'T GO IN")).toEqual(["DON'T", 'GO IN']);
  });

  it('tints the white spray texture by the wall light', () => {
    expect(mulTint(0xffffff, 0xb3261e)).toBe(0xb3261e);
    expect(mulTint(0x808080, 0xffffff)).toBe(0x808080);
    expect(mulTint(0x808080, 0xff0000)).toBe(0x800000);
  });
});
