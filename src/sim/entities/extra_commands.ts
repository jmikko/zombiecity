import type { SimContext } from '../context';
import type { PlayerState } from '../game_state';
import type { UiCommand } from '../intent';
import { hitchTow, detachTow } from './vehicle_tow';
import { toggleHeadlights } from './vehicle_extras';
import { factionJobAction } from '../ai/faction_jobs';
import { restAtFactionCamp } from '../ai/faction_bases';
import { playerDog } from './dog_companion';
import { orderDog, ORDER_HEAR_RANGE } from './dog_orders';
import { petDog } from './dog_mood';
import { dist } from '../../core/vec';

/** UI commands for faction jobs / camp rest, vehicle towing / headlights and dog orders (kept out of ui_commands.ts). */
export function applyExtraCommand(ctx: SimContext, p: PlayerState, cmd: UiCommand): void {
  const veh = (id: number | null | undefined) => (id == null ? undefined : ctx.state.vehicles?.find((v) => v.id === id));
  switch (cmd.type) {
    case 'HITCH_TOW': { const v = veh(cmd.vehicleId); if (v) hitchTow(ctx, p, v); return; }
    case 'DETACH_TOW': { const v = veh(cmd.vehicleId); if (v) detachTow(ctx, p, v); return; }
    case 'TOGGLE_HEADLIGHTS': { const v = veh(p.inVehicleId); if (v) toggleHeadlights(ctx, v); return; }
    case 'FACTION_JOB': factionJobAction(ctx, cmd.npcId); return;
    case 'FACTION_REST': restAtFactionCamp(ctx, p); return;
    case 'DOG_ORDER': {
      const dog = playerDog(ctx.state);
      if (!dog || p.actor.dead || p.sleeping) return;
      if (cmd.order === 'PET') { petDog(ctx, p, dog); return; }
      if (dist(dog.actor.pos.x, dog.actor.pos.y, p.actor.pos.x, p.actor.pos.y) > ORDER_HEAR_RANGE) return;
      orderDog(ctx, dog, cmd.order);
      return;
    }
    default: return;
  }
}
