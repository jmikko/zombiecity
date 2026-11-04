import type { CountyPlan, SectorPlan, Side } from './county_plan';
import { SIDES, SIDE_VEC, sectorAt, link } from './county_plan';

/**
 * County road routing on the sector grid: Dijkstra from an anchor sector to
 * the nearest sector accepted by `isTarget` (never the anchor's own town),
 * preferring existing roads, avoiding river crossings (bridges are few) and
 * lake shores, then linking every sector along the way.
 */
export function routeRoad(plan: CountyPlan, ax: number, ay: number, isTarget: (s: SectorPlan) => boolean): void {
  const start = sectorAt(plan, ax, ay);
  if (!start) return;
  const ownTown = start.townId;
  const n = plan.size * plan.size;
  const cost = new Float64Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const fromSide: (Side | null)[] = new Array<Side | null>(n).fill(null);
  const done = new Uint8Array(n);
  const idx = (s: SectorPlan): number => s.sx + s.sy * plan.size;
  cost[idx(start)] = 0;
  for (;;) {
    let best = -1;
    for (let i = 0; i < n; i++) if (!done[i] && cost[i] !== Infinity && (best < 0 || (cost[i] as number) < (cost[best] as number))) best = i;
    if (best < 0) return;
    done[best] = 1;
    const cur = plan.sectors[best] as SectorPlan;
    if (cur !== start && isTarget(cur) && (ownTown < 0 || cur.townId !== ownTown)) {
      let i = best;
      while (from[i] !== -1) {
        const s = plan.sectors[i] as SectorPlan;
        const side = fromSide[i] as Side;
        const [dx, dy] = SIDE_VEC[side];
        link(plan, s.sx - dx, s.sy - dy, side);
        i = from[i] as number;
      }
      return;
    }
    for (const side of SIDES) {
      const [dx, dy] = SIDE_VEC[side];
      const nb = sectorAt(plan, cur.sx + dx, cur.sy + dy);
      if (!nb) continue;
      const step = cur.roads[side] ? 0.2 : 1 + (nb.river && !cur.river ? 5 : 0) + (nb.kind === 'LAKE' ? 3 : 0)
        + (nb.townId >= 0 && nb.townId !== ownTown ? 0.5 : 0) + (nb.kind === 'MILITARY' || nb.kind === 'PRISON' ? 4 : 0);
      const c = (cost[best] as number) + step;
      const ni = idx(nb);
      if (c < (cost[ni] as number)) {
        cost[ni] = c;
        from[ni] = best;
        fromSide[ni] = side;
      }
    }
  }
}
