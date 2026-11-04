import type { GameState, PlayerState } from '../../sim/game_state';
import { isVehicleUnlocked, type VehicleState } from '../../sim/entities/vehicle';
import { VEHICLES } from '../../data/vehicles_registry';
import { countOf } from '../../sim/entities/inventory';
import { skillLevel } from '../../sim/entities/skills_tracker';
import { esc } from './dom';
import { btn } from './item_rows';
import { vehicleWarnings, towButtons } from './vehicle_panel_extras';

const PARTS: [keyof VehicleState['parts'], string, string][] = [
  ['engine', 'EngineParts', 'Engine Parts'], ['tires', 'CarTire', 'a Car Tire'],
  ['body', 'ScrapMetal', 'Scrap Metal'], ['battery', 'CarBattery', 'a Car Battery'],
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
  const ignition = !v.keyRequired ? 'no key needed' : v.hotwired ? 'hotwired' : has('CarKey') ? 'you carry a key' : '<span class="bad">locked: needs the key or hotwiring</span>';
  const pt = v.parts;
  const status = `<div class="small">Fuel ${Math.round(v.fuel)} / ${def.fuelCapacity} L · Engine ${pct(pt.engine.condition)} · Tires ${pct(pt.tires.condition)} · Body ${pct(pt.body.condition)} · Battery ${pct(pt.battery.condition)}<br>Ignition: ${ignition}${v.armorFront ? ' · cowcatcher' : ''}${v.armorWindows ? ' · window bars' : ''}</div>${vehicleWarnings(v)}`;
  const b: string[] = [btn('veh', 'Get in (Z)', 'BOARD', 1, unlocked, unlocked ? 'Drive: W / S accelerate and reverse, A / D steer, R engine, V headlights, X horn. F or Z to get out (slow down first).' : 'Locked')];
  if (v.keyRequired && !v.hotwired && !has('CarKey')) {
    b.push(btn('veh', 'Hotwire', 'HOTWIRE', 1, skillLevel(p.skills, 'Mechanics') >= 2 && has('Screwdriver'), 'Needs Mechanics 2 and a Screwdriver. A failed try sparks loudly.'));
    if (!v.windowSmashed) b.push(btn('veh', 'Smash window', 'SMASH', 1, true, 'Opens the doors (not the ignition). Loud, and many cars have an alarm.'));
  }
  b.push(btn('veh', 'Refuel +20 L', 'REFUEL', 1, has('Gasoline') && v.fuel < def.fuelCapacity, 'Pours in one Gasoline Can'));
  b.push(btn('veh', 'Siphon fuel', 'SIPHON', 1, has('SiphonHose') && has('EmptyBottle') && v.fuel >= 1, 'Needs a Fuel Siphon Hose and an Empty Bottle; fills it with gasoline from the tank'));
  if (pt.battery.condition < 50) b.push(btn('veh', 'Jump-start', 'JUMP', 1, has('JumperCables'), 'Needs Jumper Cables and a running vehicle or generator within 4.5 tiles'));
  for (const [part, item, name] of PARTS) {
    if (pt[part].condition < 100) b.push(btn('veh', `Repair ${part} +35%`, `REPAIR:${part}`, 1, has('Wrench') && has(item), `Needs a Wrench and ${name}`));
  }
  if (!v.armorFront) b.push(btn('veh', 'Fit cowcatcher', 'ARMOR:front', 1, has('Wrench') && has('ScrapMetal', 4), 'Wrench + 4 Scrap Metal: ramming zombies and crashes do far less damage'));
  if (!v.armorWindows) b.push(btn('veh', 'Fit window bars', 'ARMOR:windows', 1, has('Wrench') && has('ScrapMetal', 2) && has('WoodenPlank', 2), 'Wrench + 2 Scrap Metal + 2 Wooden Planks: a swarm pounding the car does far less damage'));
  if (s) b.push(...towButtons(s, v, p));
  return `<h3>${esc(def.name)}</h3>${status}<div class="buttons">${b.join('')}</div>`;
}
