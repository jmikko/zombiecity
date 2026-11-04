import type { GameState, PlayerState } from '../../sim/game_state';
import type { VehicleState } from '../../sim/entities/vehicle';
import { countOf } from '../../sim/entities/inventory';
import { fuelFraction, LOW_FUEL, headlightsActive } from '../../sim/entities/vehicle_extras';
import { towCandidate, TOW_ITEM, HITCH_RANGE } from '../../sim/entities/vehicle_tow';
import { btn } from './item_rows';
import { t, vehicleName } from '../../i18n';

/** Vehicle panel: out-of-fuel / dead-battery feedback and the tow strap buttons. */

export function vehicleWarnings(v: VehicleState): string {
  const out: string[] = [];
  const frac = fuelFraction(v);
  if (v.fuel <= 0) out.push(`<span class="bad">${t('veh.noFuel')}</span>`);
  else if (frac < LOW_FUEL) out.push(`<span class="warnc">${t('veh.lowFuel', { pct: Math.round(frac * 100) })}</span>`);
  const bat = v.parts.battery.condition;
  if (bat < 10) out.push(`<span class="bad">${t('veh.batteryDead')}</span>`);
  else if (bat < 25) out.push(`<span class="warnc">${t('veh.batteryWeak', { pct: Math.round(bat) })}</span>`);
  if (v.engineOn && headlightsActive(v)) out.push(t('veh.headlights'));
  if (v.towId !== undefined || v.towedBy !== undefined) out.push(v.towId !== undefined ? t('veh.towing') : t('veh.hitched'));
  return out.length ? `<div class="small">${out.join('<br>')}</div>` : '';
}

export function towButtons(s: GameState, v: VehicleState, p: PlayerState): string[] {
  if (v.towId !== undefined || v.towedBy !== undefined) {
    return [btn('veh', t('veh.release'), 'UNHITCH', 1, true, t('veh.releaseTip'))];
  }
  const tower = towCandidate(s, v);
  const has = countOf(p.inventory.items, TOW_ITEM) > 0;
  const why = !has ? t('veh.needStrap') : !tower ? t('veh.noTower', { range: HITCH_RANGE })
    : t('veh.hitchTip', { name: vehicleName(tower.type) });
  return [btn('veh', t('veh.hitch'), 'HITCH', 1, has && !!tower, why)];
}
