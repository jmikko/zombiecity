import type { SimContext } from '../context';
import { attachOutfits } from './outfits';
import { attachBroadcasts } from './broadcasts';
import { updateEscalation } from './escalation';
import { attachDeath } from '../respawn';

/** World content wiring: outfits & pocket drops, broadcasts, death & reanimation, escalation. */
export function attachStory(ctx: SimContext): void {
  attachOutfits(ctx);
  attachBroadcasts(ctx);
  attachDeath(ctx);
}

export function updateStory(ctx: SimContext): void {
  updateEscalation(ctx);
}
