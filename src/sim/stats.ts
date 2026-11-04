import type { SimContext } from './context';
import type { GameState } from './game_state';

/** Per-run statistics for the death / victory screens and the sandbox records. */
export interface RunStats {
  kills: number;
  distance: number;          // tiles walked
  containersSearched: number;
  wounds: number;
  bites: number;
  lastX: number;
  lastY: number;
  startedAt?: number;        // game second this survivor's run began (respawned survivors; default day 1 08:00)
}

export function createStats(x: number, y: number): RunStats {
  return { kills: 0, distance: 0, containersSearched: 0, wounds: 0, bites: 0, lastX: x, lastY: y };
}

export function attachStats(ctx: SimContext): void {
  ctx.bus.on('ZOMBIE_KILLED', (e) => {
    if (e.killerId === ctx.state.player.actor.id) ctx.state.stats.kills++;
  });
  ctx.bus.on('WOUND_INFLICTED', (e) => {
    if (e.victimId !== ctx.state.player.actor.id) return;
    ctx.state.stats.wounds++;
    if (e.type === 'BITE') ctx.state.stats.bites++;
  });
}

/** Accumulate walked distance (ignores teleport-sized jumps such as loading or debugging). */
export function trackDistance(state: GameState): void {
  const st = state.stats;
  const p = state.player.actor.pos;
  const d = Math.hypot(p.x - st.lastX, p.y - st.lastY);
  if (d < 2) st.distance += d;
  st.lastX = p.x;
  st.lastY = p.y;
}

/** Game time survived since the run started (day 1, 08:00, or the respawn), in game seconds. */
export function survivedSeconds(state: GameState): number {
  return Math.max(0, state.clock.totalSeconds - (state.stats.startedAt ?? 8 * 3600));
}
