import type { GameState } from '../game_state';
import { allocId } from '../game_state';
import { addItem, type Container } from './inventory';

/** The loose-items pile ("Ground" container) on a tile, created on first use. */
export function groundPileAt(state: GameState, x: number, y: number, z: number): Container {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  let pile = state.containers.find((c) => c.x === tx && c.y === ty && c.z === z && c.name === 'Ground');
  if (!pile) {
    pile = { id: allocId(state), x: tx, y: ty, z, name: 'Ground', items: [], searched: true };
    state.containers.push(pile);
  }
  return pile;
}

/** Drop items onto the floor at a world position. */
export function dropOnGround(state: GameState, x: number, y: number, z: number, itemId: string, count = 1): void {
  addItem(groundPileAt(state, x, y, z).items, itemId, count);
}
