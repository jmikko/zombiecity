import type { GameState, PlayerState } from '../../sim/game_state';
import { isVehicleUnlocked, type VehicleState } from '../../sim/entities/vehicle';
import { VEHICLES } from '../../data/vehicles_registry';
import { countOf } from '../../sim/entities/inventory';
import { skillLevel } from '../../sim/entities/skills_tracker';
import { esc } from './dom';
import { btn } from './item_rows';
import { vehicleWarnings, towButtons } from './vehicle_panel_extras';
import { t, itemName, vehicleName } from '../../i18n';

const PARTS: [keyof VehicleState['parts'], string][] = [
  ['engine', 'EngineParts'], ['tires', 'CarTire'], ['body', 'ScrapMetal'], ['battery', 'CarBattery'],
];

/**
 * F next to a vehicle: its state (fuel, parts, ignition) and every action that can be
 * taken on it, each button saying what it needs. Clicks send `veh` actions (see InventoryUi).
 */
export function renderVehicle(v: VehicleState, p: PlayerState, s?: GameState): string {
  const def = VEHICLES[v.type];
  const has = (id: string, n = 1): boolean => countOf(p.inventory.items, id) >= n;
  const pct = (n: number): string => `${Math.round(n)}%`;
  const unlocked = isVehicleUnlocked(p, v);
  const ignition = !v.keyRequired ? t('veh.noKey') : v.hotwired ? t('veh.hotwired') : has('CarKey') ? t('veh.haveKey') : `<span class="bad">${t('veh.lockedIgnition')}</span>`;
  const pt = v.parts;
  const status = `<div class="small">${t('veh.status', { fuel: Math.round(v.fuel), cap: def.fuelCapacity, engine: pct(pt.engine.condition), tires: pct(pt.tires.condition), body: pct(pt.body.condition), battery: pct(pt.battery.condition) })}<br>${t('veh.ignition', { state: ignition })}${v.armorFront ? ` · ${t('veh.cowcatcher')}` : ''}${v.armorWindows ? ` · ${t('veh.windowBars')}` : ''}</div>${vehicleWarnings(v)}`;
  const b: string[] = [btn('veh', t('veh.getIn'), 'BOARD', 1, unlocked, unlocked ? t('veh.driveTip') : t('veh.locked'))];
  if (v.keyRequired && !v.hotwired && !has('CarKey')) {
    b.push(btn('veh', t('veh.hotwire'), 'HOTWIRE', 1, skillLevel(p.skills, 'Mechanics') >= 2 && has('Screwdriver'), t('veh.hotwireTip')));
    if (!v.windowSmashed) b.push(btn('veh', t('veh.smash'), 'SMASH', 1, true, t('veh.smashTip')));
  }
  b.push(btn('veh', t('veh.refuel'), 'REFUEL', 1, has('Gasoline') && v.fuel < def.fuelCapacity, t('veh.refuelTip')));
  b.push(btn('veh', t('veh.siphon'), 'SIPHON', 1, has('SiphonHose') && has('EmptyBottle') && v.fuel >= 1, t('veh.siphonTip')));
  if (pt.battery.condition < 50) b.push(btn('veh', t('veh.jump'), 'JUMP', 1, has('JumperCables'), t('veh.jumpTip')));
  for (const [part, item] of PARTS) {
    if (pt[part].condition < 100) b.push(btn('veh', t('veh.repair', { part: t(`veh.part.${part}`) }), `REPAIR:${part}`, 1, has('Wrench') && has(item), t('veh.repairTip', { item: itemName(item) })));
  }
  if (!v.armorFront) b.push(btn('veh', t('veh.fitCowcatcher'), 'ARMOR:front', 1, has('Wrench') && has('ScrapMetal', 4), t('veh.cowcatcherTip')));
  if (!v.armorWindows) b.push(btn('veh', t('veh.fitBars'), 'ARMOR:windows', 1, has('Wrench') && has('ScrapMetal', 2) && has('WoodenPlank', 2), t('veh.barsTip')));
  if (s) b.push(...towButtons(s, v, p));
  return `<h3>${esc(vehicleName(v.type))}</h3>${status}<div class="buttons">${b.join('')}</div>`;
}
