import type { GameState } from '../../sim/game_state';
import { gridPowered, isPowered } from '../../sim/world/environment';

/**
 * Per-rebuild "does this room have power?" test for lamp light at night. While
 * the grid is up every building is lit; afterwards only those near a running
 * generator or powered wiring. isPowered walks the wire graph (O(n²)), so the
 * answer is memoised per building id for the duration of one rebuild.
 */
export function poweredLookup(state: GameState, lamp: number): (x: number, y: number, z: number) => boolean {
  if (lamp <= 0) return () => false;
  if (gridPowered(state.env, state.clock.totalSeconds)) return () => true;
  const anySource = state.env.generators.some((g) => g.on && g.fuel > 0) || (state.wireNodes?.length ?? 0) > 0;
  if (!anySource) return () => false;
  const memo = new Map<number, boolean>();
  return (x, y, z) => {
    const b = state.world.get('buildingId', x, y, z);
    let v = memo.get(b);
    if (v === undefined) {
      v = isPowered(state, x + 0.5, y + 0.5);
      if (b !== 0) memo.set(b, v);
    }
    return v;
  };
}

/** Changes whenever lamps could switch on or off (grid failure, generators, wiring). */
export function powerSignature(state: GameState): string {
  if (gridPowered(state.env, state.clock.totalSeconds)) return 'grid';
  const gens = state.env.generators.filter((g) => g.on && g.fuel > 0).map((g) => `${g.x},${g.y}`).join(';');
  return `${gens}|${state.wireNodes?.length ?? 0}`;
}
