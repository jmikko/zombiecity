import type { GameState } from '../../sim/game_state';
import { gridPowered } from '../../sim/world/environment';
import { inPowerArea, powerState } from '../../sim/entities/wiring';

/**
 * Per-rebuild "does this tile have power?" test for lamp light at night. While the
 * grid is up every building is lit; afterwards a tile has power inside a power circle
 * (running generator, live wire node or solar panel) or anywhere in a building that a
 * circle touches, exactly as appliances use it. The power state is gathered once.
 */
export function poweredLookup(state: GameState, lamp: number): (x: number, y: number, z: number) => boolean {
  if (lamp <= 0) return () => false;
  if (gridPowered(state.env, state.clock.totalSeconds)) return () => true;
  const { areas, buildings } = powerState(state);
  if (areas.length === 0) return () => false;
  return (x, y, z) => {
    const b = state.world.get('buildingId', x, y, z);
    return (b !== 0 && buildings.has(b)) || areas.some((a) => inPowerArea(a, x + 0.5, y + 0.5, z));
  };
}

/** Changes whenever lamps could switch on or off (grid failure, generators, wiring, sunrise / sunset). */
export function powerSignature(state: GameState): string {
  if (gridPowered(state.env, state.clock.totalSeconds)) return 'grid';
  return powerState(state).areas.map((a) => `${a.x},${a.y},${a.z}`).join(';');
}
