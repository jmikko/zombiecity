import type { GameState, PlayerState } from '../../sim/game_state';
import type { VehicleState } from '../../sim/entities/vehicle';
import { VEHICLES } from '../../data/vehicles_registry';
import { countOf } from '../../sim/entities/inventory';
import { fuelFraction, LOW_FUEL, headlightsActive } from '../../sim/entities/vehicle_extras';
import { towCandidate, TOW_ITEM, HITCH_RANGE } from '../../sim/entities/vehicle_tow';
import { btn } from './item_rows';

/** Vehicle panel: out-of-fuel / dead-battery feedback and the tow strap buttons. */

export function vehicleWarnings(v: VehicleState): string {
  const out: string[] = [];
  const frac = fuelFraction(v);
  if (v.fuel <= 0) out.push('<span class="bad">Out of fuel: it will not start. Refuel with a Gasoline Can or siphon from another car.</span>');
  else if (frac < LOW_FUEL) out.push(`<span class="warnc">Fuel low (${Math.round(frac * 100)}%): the engine will sputter soon.</span>`);
  const bat = v.parts.battery.condition;
  if (bat < 10) out.push('<span class="bad">Battery dead: the starter only clicks. Jump-start it (Jumper Cables) or fit a Car Battery.</span>');
  else if (bat < 25) out.push(`<span class="warnc">Battery weak (${Math.round(bat)}%): don't leave the headlights on with the engine off.</span>`);
  if (v.engineOn && headlightsActive(v)) out.push('Headlights on.');
  if (v.towId !== undefined || v.towedBy !== undefined) out.push(v.towId !== undefined ? 'Towing another vehicle.' : 'Hitched to a tow vehicle.');
  return out.length ? `<div class="small">${out.join('<br>')}</div>` : '';
}

export function towButtons(s: GameState, v: VehicleState, p: PlayerState): string[] {
  if (v.towId !== undefined || v.towedBy !== undefined) {
    return [btn('veh', 'Release tow strap', 'UNHITCH', 1, true, 'Unhitches the tow; the strap goes back in your pack')];
  }
  const tower = towCandidate(s, v);
  const has = countOf(p.inventory.items, TOW_ITEM) > 0;
  const why = !has ? 'Needs a Tow Strap' : !tower ? `No other vehicle within ${HITCH_RANGE} tiles to pull it`
    : `Hitches this car behind the ${VEHICLES[tower.type].name}: drive that one to tow it (Z detaches)`;
  return [btn('veh', 'Hitch for towing', 'HITCH', 1, has && !!tower, why)];
}
