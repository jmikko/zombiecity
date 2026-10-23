import { dist } from '../../core/vec';
import type { GameState, ZombieState } from '../game_state';

/**
 * Zombie memory of last-seen target position, and geographic noise heat tracking.
 * Zombies return to where they last saw a human for up to 3 game hours, then loiter for 60 s.
 * Chunks accumulate "heat" from loud noises (radius >= 18); hordes navigate toward hot areas.
 */

export const MEMORY_DURATION_TICKS = 3 * 3600; // 3 game hours
export const LOITER_DURATION_SEC = 60;          // sim seconds

export function updateZombieMemory(state: GameState, z: ZombieState, dtSim: number): void {
  const ai = z.ai;
  if (!ai.lastSeenAt) return;

  // If memory has expired, clear it
  if (state.tick - ai.lastSeenTick > MEMORY_DURATION_TICKS) {
    ai.lastSeenAt = null;
    ai.loiterTimer = 0;
    return;
  }

  // Only use memory when not in active pursuit or attack
  if (ai.mode === 'WANDER' || ai.mode === 'INVESTIGATE_SOUND') {
    const d = dist(z.actor.pos.x, z.actor.pos.y, ai.lastSeenAt.x, ai.lastSeenAt.y);
    if (d > 1.0) {
      ai.target = { x: ai.lastSeenAt.x, y: ai.lastSeenAt.y, z: ai.lastSeenAt.z };
    } else {
      // Reached memory spot: loiter
      ai.loiterTimer = (ai.loiterTimer ?? 0) + dtSim;
      if (ai.loiterTimer >= LOITER_DURATION_SEC) {
        ai.lastSeenAt = null;
        ai.loiterTimer = 0;
      }
    }
  }
}

export function chunkKey(x: number, y: number, z: number): string {
  const cx = Math.floor(x / 32);
  const cy = Math.floor(y / 32);
  const cz = Math.floor(z);
  return `${cx},${cy},${cz}`;
}

export function addChunkHeat(state: GameState, x: number, y: number, z: number, amount = 1): void {
  state.chunkHeat ??= {};
  const k = chunkKey(x, y, z);
  state.chunkHeat[k] = (state.chunkHeat[k] ?? 0) + amount;
}

export function decayChunkHeat(state: GameState, dtGame: number): void {
  if (!state.chunkHeat) return;
  const decay = (1 / 1800) * dtGame; // 1 heat decays per 30 game minutes
  for (const k in state.chunkHeat) {
    state.chunkHeat[k] = Math.max(0, (state.chunkHeat[k] ?? 0) - decay);
    if (state.chunkHeat[k] <= 0.05) delete state.chunkHeat[k];
  }
}

/** Find chunk center with highest noise heat, or null if no heat. */
export function hottestChunkTarget(state: GameState): { x: number; y: number; z: number } | null {
  if (!state.chunkHeat) return null;
  let maxHeat = 0;
  let bestKey: string | null = null;

  for (const [k, heat] of Object.entries(state.chunkHeat)) {
    if (heat > maxHeat) {
      maxHeat = heat;
      bestKey = k;
    }
  }

  if (!bestKey || maxHeat < 1) return null;
  const [cx, cy, cz] = bestKey.split(',').map(Number) as [number, number, number];
  return { x: cx * 32 + 16, y: cy * 32 + 16, z: cz };
}
