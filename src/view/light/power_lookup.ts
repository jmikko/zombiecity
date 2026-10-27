import type { GameState } from '../../sim/game_state';
import { gridPowered } from '../../sim/world/environment';
import { powerAreas } from '../../sim/entities/wiring';

/**
 * Per-rebuild "does this tile have power?" test for lamp light at night. While the
 * grid is up every building is lit; afterwards only tiles inside a power circle
 * (running generator, live wire node or solar panel), exactly as appliances use it.
 * The circles are gathered once per rebuild, so each tile is a few distance checks.
 */
export function poweredLookup(state: GameState, lamp: number): (x: number, y: number, z: number) => boolean {
  if (lamp <= 0) return () => false;
  if (gridPowered(state.env, state.clock.totalSeconds)) return () => true;
  const areas = powerAreas(state);
  if (areas.length === 0) return () => false;
  return (x, y, z) => areas.some((a) => (a.generator || Math.abs(a.z - z) <= 1) && Math.hypot(a.x - x - 0.5, a.y - y - 0.5) <= a.r);
}

/** Changes whenever lamps could switch on or off (grid failure, generators, wiring, sunrise / sunset). */
export function powerSignature(state: GameState): string {
  if (gridPowered(state.env, state.clock.totalSeconds)) return 'grid';
  return powerAreas(state).map((a) => `${a.x},${a.y},${a.z}`).join(';');
}
