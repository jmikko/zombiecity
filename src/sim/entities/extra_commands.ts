import type { SimContext } from '../context';
import type { PlayerState } from '../game_state';
import type { UiCommand } from '../intent';
import { hitchTow, detachTow } from './vehicle_tow';
import { toggleHeadlights } from './vehicle_extras';
import { factionJobAction } from '../ai/faction_jobs';
import { restAtFactionCamp } from '../ai/faction_bases';

/** UI commands for faction jobs / camp rest and vehicle towing / headlights (kept out of ui_commands.ts). */
export function applyExtraCommand(ctx: SimContext, p: PlayerState, cmd: UiCommand): void {
  const veh = (id: number | null | undefined) => (id == null ? undefined : ctx.state.vehicles?.find((v) => v.id === id));
  switch (cmd.type) {
    case 'HITCH_TOW': { const v = veh(cmd.vehicleId); if (v) hitchTow(ctx, p, v); return; }
    case 'DETACH_TOW': { const v = veh(cmd.vehicleId); if (v) detachTow(ctx, p, v); return; }
    case 'TOGGLE_HEADLIGHTS': { const v = veh(p.inVehicleId); if (v) toggleHeadlights(ctx, v); return; }
    case 'FACTION_JOB': factionJobAction(ctx, cmd.npcId); return;
    case 'FACTION_REST': restAtFactionCamp(ctx, p); return;
    default: return;
  }
}
