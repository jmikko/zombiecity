import type { GameState } from '../game_state';
import type { Actor } from './actor';
import { moveActor } from './movement';

/**
 * Soft circle-circle separation between living actors on the same floor.
 * Pairs are found through a 2-tile spatial hash, then visited in exactly the
 * same (i, j > i) order as a full pairwise scan, so results stay identical.
 */
const CELL = 2;

export function separateActors(state: GameState, dt: number): void {
  const actors: Actor[] = [];
  if (!state.player.actor.dead) actors.push(state.player.actor);
  for (const n of state.npcs) if (!n.actor.dead) actors.push(n.actor);
  for (const z of state.zombies) if (!z.actor.dead) actors.push(z.actor);
  const maxPush = 3 * dt;
  const grid = new Map<number, number[]>();
  const key = (cx: number, cy: number): number => (cx + 4096) * 8192 + (cy + 4096);
  actors.forEach((a, i) => {
    const k = key(Math.floor(a.pos.x / CELL), Math.floor(a.pos.y / CELL));
    const list = grid.get(k);
    if (list) list.push(i); else grid.set(k, [i]);
  });
  const near: number[] = [];
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i] as Actor;
    const cx = Math.floor(a.pos.x / CELL);
    const cy = Math.floor(a.pos.y / CELL);
    near.length = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = grid.get(key(cx + dx, cy + dy));
        if (list) for (const j of list) if (j > i) near.push(j);
      }
    }
    near.sort((p, q) => p - q);
    for (const j of near) {
      const b = actors[j] as Actor;
      if (Math.abs(a.pos.z - b.pos.z) > 0.4) continue;
      const dx = b.pos.x - a.pos.x;
      const dy = b.pos.y - a.pos.y;
      const minD = a.radius + b.radius;
      if (Math.abs(dx) > minD || Math.abs(dy) > minD) continue;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= minD) continue;
      const overlap = Math.min(minD - d, maxPush);
      const nx = d > 1e-6 ? dx / d : 1;
      const ny = d > 1e-6 ? dy / d : 0;
      // Humans are harder to shove around than zombies.
      const wa = a.kind === 'ZOMBIE' ? 1 : 0.35;
      const wb = b.kind === 'ZOMBIE' ? 1 : 0.35;
      const total = wa + wb;
      moveActor(state.world, a, -nx * overlap * (wa / total), -ny * overlap * (wa / total));
      moveActor(state.world, b, nx * overlap * (wb / total), ny * overlap * (wb / total));
    }
  }
}
