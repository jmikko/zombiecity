import type { GameState } from '../game_state';
import type { Actor } from './actor';
import { moveActor } from './movement';

/** Soft circle-circle separation between living actors on the same floor. */
export function separateActors(state: GameState, dt: number): void {
  const actors: Actor[] = [];
  if (!state.player.actor.dead) actors.push(state.player.actor);
  for (const n of state.npcs) if (!n.actor.dead) actors.push(n.actor);
  for (const z of state.zombies) if (!z.actor.dead) actors.push(z.actor);
  const maxPush = 3 * dt;
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i] as Actor;
    for (let j = i + 1; j < actors.length; j++) {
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
