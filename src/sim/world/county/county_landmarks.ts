import { Rng, hashSeed } from '../../../core/rng';
import { routeRoad } from './county_roads';
import { anyRoad, type CountyPlan, type SectorPlan } from './county_plan';

/**
 * Landmarks added after the original county template: the state prison (a
 * walled special sector on open ground, preferably the southern plain) and one
 * or two farm co-op stores on farm sectors. They draw from their own seeded
 * generator and run after every other planning step, so the rest of the plan
 * (towns, roads, survivors) is exactly what older versions produced; only the
 * prison's own access road and the co-op lanes are new.
 */

export const PRISON_NAMES = ['Blackwater State Penitentiary', 'Iron Ridge Correctional Facility', 'Cold Creek State Prison', 'Halden County Penitentiary'];

const onRoadNet = (s: SectorPlan): boolean => s.highway || anyRoad(s);

/** First non-empty candidate tier, picked from with the landmark RNG. */
function pickTier(rng: Rng, tiers: SectorPlan[][]): SectorPlan | undefined {
  const tier = tiers.find((t) => t.length > 0);
  return tier ? rng.pick(tier) : undefined;
}

export function planPrisonAndCoops(plan: CountyPlan): void {
  const rng = new Rng(hashSeed(`prison:${plan.seed}`));
  const open = plan.sectors.filter((s) => s.kind === 'FIELDS' && !s.river && !s.highway && s.npcs.length === 0 && s.townId < 0);
  const south = open.filter((s) => s.sy > plan.highwayRow);
  const lonely = (list: SectorPlan[]): SectorPlan[] => list.filter((s) => !anyRoad(s));
  const farms = plan.sectors.filter((s) => s.kind === 'FARM' && !s.river && !s.highway && s.npcs.length === 0);
  const prison = pickTier(rng, [lonely(south), south, lonely(open), open, farms]);
  if (prison) {
    prison.kind = 'PRISON';
    plan.landmarks.push({ id: 'prison', name: rng.pick(PRISON_NAMES), sx: prison.sx, sy: prison.sy });
    routeRoad(plan, prison.sx, prison.sy, onRoadNet);
  }
  // Farm co-ops: one or two farm sectors (fallback: open fields), each joined to the road net.
  const coopFarms = plan.sectors.filter((s) => s.kind === 'FARM' && !s.river && !s.highway);
  const pool = coopFarms.length > 0 ? coopFarms : plan.sectors.filter((s) => s.kind === 'FIELDS' && !s.river && !s.highway);
  const n = Math.min(pool.length, rng.int(1, 2));
  for (const s of rng.shuffle([...pool]).slice(0, n)) {
    s.coop = true;
    if (!anyRoad(s)) routeRoad(plan, s.sx, s.sy, onRoadNet);
  }
}
