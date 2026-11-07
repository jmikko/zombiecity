import type { SimContext } from '../context';
import { attachOutfits } from './outfits';
import { attachBroadcasts } from './broadcasts';
import { updateEscalation } from './escalation';
import { attachDeath } from '../respawn';
import { attachHordeNight } from './horde_night';
import { attachFallen, updateFallen } from './fallen';
import { attachHouseKeys } from './house_keys';
import { updateFirstDay } from '../first_day';
import { attachBaseScore, updateBaseScore } from '../entities/base_score';

/** World content wiring: outfits & pocket drops, broadcasts, death & reanimation, escalation. */
export function attachStory(ctx: SimContext): void {
  attachOutfits(ctx);
  attachBroadcasts(ctx);
  attachDeath(ctx);
  attachHordeNight(ctx);
  attachFallen(ctx);
  attachHouseKeys(ctx);
  attachBaseScore(ctx);
}

export function updateStory(ctx: SimContext): void {
  updateEscalation(ctx);
  updateBaseScore(ctx);
  updateFallen(ctx);
  updateFirstDay(ctx);
}
