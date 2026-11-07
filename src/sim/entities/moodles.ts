import { clamp, dist } from '../../core/vec';
import { SeenState } from '../../core/types';
import type { SimContext } from '../context';
import type { Human } from '../game_state';
import { isIndoors } from './body_temperature';
import { viewLevel } from './actor';
import { baseRestBonus } from './base_score';

/**
 * Mental vitals: panic, stress, and boredom.
 *  - panic: rises when pursuing zombies are seen close by; decays when safe.
 *  - stress: rises with kills, untreated wounds, infection, severe boredom; drops during sleep & smoking.
 *  - boredom: rises while indoors and idle; drops by reading magazines.
 */

export const PANIC_RANGE = 8;
export const MAX_PANIC_ZOMBIES = 4;
export const PANIC_PER_ZOMBIE_SIM_SEC = 12;
export const PANIC_DECAY_SIM_SEC = 6;

export const STRESS_PER_WOUND_GAME_SEC = 1 / 3600;
export const STRESS_INFECTED_GAME_SEC = 2 / 3600;
export const STRESS_SLEEP_GAME_SEC = 10 / 3600;
export const STRESS_BOREDOM_GAME_SEC = 2 / 3600;

export const BOREDOM_IDLE_GAME_SEC = 6 / 3600;

export function updateMentalState(ctx: SimContext, h: Human, dtSim: number, dtGame: number): void {
  const v = h.vitals;

  // 1. Panic (sim-second rate)
  const isPlayer = h === ctx.state.player;
  const hLvl = viewLevel(h.actor);
  let closeThreats = 0;

  for (const z of ctx.state.zombies) {
    if (z.actor.dead) continue;
    if (z.ai.mode !== 'PURSUE' && z.ai.mode !== 'ATTACK') continue;
    if (viewLevel(z.actor) !== hLvl) continue;
    const d = dist(h.actor.pos.x, h.actor.pos.y, z.actor.pos.x, z.actor.pos.y);
    if (d > PANIC_RANGE) continue;

    // Check visibility
    if (isPlayer) {
      const zx = Math.floor(z.actor.pos.x);
      const zy = Math.floor(z.actor.pos.y);
      if (ctx.state.world.seen(zx, zy, hLvl) === SeenState.VISIBLE) {
        closeThreats++;
        if (closeThreats >= MAX_PANIC_ZOMBIES) break;
      }
    } else {
      closeThreats++;
      if (closeThreats >= MAX_PANIC_ZOMBIES) break;
    }
  }

  if (closeThreats > 0) {
    v.panic = clamp(v.panic + closeThreats * PANIC_PER_ZOMBIE_SIM_SEC * dtSim, 0, 100);
  } else {
    v.panic = clamp(v.panic - PANIC_DECAY_SIM_SEC * dtSim, 0, 100);
  }

  // 2. Stress (game-second rate)
  let untreatedWounds = 0;
  for (const r of h.body.regions) {
    for (const w of r.wounds) {
      if (!w.isBandaged && !w.isStitched && !w.isSplinted) untreatedWounds++;
    }
  }

  let stressDelta = untreatedWounds * STRESS_PER_WOUND_GAME_SEC * dtGame;
  if (h.body.zombieInfected || v.zombieInfection > 0) {
    stressDelta += STRESS_INFECTED_GAME_SEC * dtGame;
  }
  if (v.boredom > 60) {
    stressDelta += STRESS_BOREDOM_GAME_SEC * dtGame;
  }

  const sleeping = isPlayer && ctx.state.player.sleeping;
  if (sleeping) {
    stressDelta -= STRESS_SLEEP_GAME_SEC * dtGame * baseRestBonus(ctx.state);
  }

  v.stress = clamp(v.stress + stressDelta, 0, 100);

  // 3. Boredom (game-second rate)
  const idle = h.action === null && h.combat.windup === 0 && h.combat.cooldown === 0 && h.actor.stance !== 'AIM_STANCE';
  const indoors = isIndoors(ctx.state, h);

  if (indoors && idle && !sleeping) {
    v.boredom = clamp(v.boredom + BOREDOM_IDLE_GAME_SEC * dtGame, 0, 100);
  }
}
