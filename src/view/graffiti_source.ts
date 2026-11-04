import type { GameState } from '../sim/game_state';
import { buildingHasAlarm } from '../sim/entities/alarms';
import { factionAt } from '../sim/ai/faction_bases';
import { edgeStructure } from '../sim/world/tile_flags';
import { isLowWall } from '../data/materials';
import type { BuildingFacts, FactionTag, GraffitiWorld } from './art/graffiti';

/**
 * Read-only sim facts behind the meaningful graffiti: which buildings carry a burglar alarm,
 * how many of the dead were inside a building when it was first drawn (memoised per game so
 * a warning never flickers as zombies move), faction territories and plain-wall lookups.
 */

const SOURCES = new WeakMap<GameState, GraffitiWorld>();

function factsOf(state: GameState, id: number): BuildingFacts | null {
  const b = state.buildings.find((it) => it.id === id);
  if (!b) return null;
  const w = state.world;
  let zombies = 0;
  for (const z of state.zombies) {
    const a = z.actor;
    if (!a.dead && w.get('buildingId', Math.floor(a.pos.x), Math.floor(a.pos.y), a.level) === id) zombies++;
  }
  return { zombies, alarmed: buildingHasAlarm(state, id), rect: b.rect };
}

export function graffitiSource(state: GameState): GraffitiWorld {
  const cached = SOURCES.get(state);
  if (cached) return cached;
  const memo = new Map<number, BuildingFacts | null>();
  const src: GraffitiWorld = {
    seed: state.seed,
    facts: (id) => {
      if (!memo.has(id)) memo.set(id, factsOf(state, id));
      return memo.get(id) ?? null;
    },
    factionAt: (x, y) => (factionAt(state, x, y)?.kind ?? null) as FactionTag | null,
    plainWall: (x, y, z, edge) => edgeStructure(state.world, x, y, z, edge) === 'WALL'
      && !isLowWall(state.world.get(edge === 'N' ? 'northId' : 'westId', x, y, z)),
  };
  SOURCES.set(state, src);
  return src;
}
