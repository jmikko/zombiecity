import type { Vec3 } from '../../core/types';
import type { GameState, NpcState, CompanionOrder } from '../game_state';
import { dist } from '../../core/vec';
import { viewLevel, type Actor } from './actor';
import { countOf } from './inventory';
import { findInteractable, INTERACT_REACH } from './interactions';
import { VEHICLES } from '../../data/vehicles_registry';
import { ANIMALS } from '../../data/animals_registry';
import { FloorMat } from '../../data/materials';
import { furnitureDef } from '../../data/furniture_registry';
import { isVehicleUnlocked, vehicleNear, type VehicleState } from './vehicle';
import { skillLevel } from './skills_tracker';
import { canTrade } from '../ai/npc_trade';
import { corpseStage } from './sanitation';
import { canCook, furnitureUse } from './utilities';
import { hasButcherBlade } from './animals';
import { canTillAt, carriedSeed } from './farming';
import { placementProblem, placeShortfall, type PlaceWhat } from './placement';
import { action, cmdRun, interactAction, keyRun, playerDist, withFacing, TOO_FAR, type ContextAction } from './context_base';
import { dogActions } from './context_dog';

/** Context actions for vehicles, survivors, bodies, carcasses and garden plots (see context_actions.ts). */

const VEHICLE_REACH = 2.5;
const PICK_RADIUS = 0.8;

/** Is `at` on the vehicle's (rotated) footprint? */
function onVehicle(v: VehicleState, at: Vec3): boolean {
  const def = VEHICLES[v.type];
  const dx = at.x - v.x;
  const dy = at.y - v.y;
  const c = Math.cos(v.angle);
  const s = Math.sin(v.angle);
  return Math.abs(dx * c + dy * s) <= def.length / 2 + 0.2 && Math.abs(-dx * s + dy * c) <= def.width / 2 + 0.2;
}

/** While driving: get out, engine, siren. */
export function inVehicleActions(state: GameState): ContextAction[] {
  const p = state.player;
  const v = state.vehicles?.find((it) => it.id === p.inVehicleId);
  if (!v) return [];
  const def = VEHICLES[v.type];
  const face = { x: v.x, y: v.y };
  const out = [
    action(def.name, 'exit', 'Get out', face, cmdRun({ type: 'EXIT_VEHICLE' })),
    action(def.name, 'engine', v.engineOn ? 'Switch the engine off' : 'Start the engine', face, cmdRun({ type: 'TOGGLE_ENGINE' })),
  ];
  if (def.hasSiren) out.push(action(def.name, 'siren', v.sirenOn ? 'Siren off' : 'Siren on (very loud)', face, cmdRun({ type: 'TOGGLE_SIREN', vehicleId: v.id })));
  return out;
}

const PARTS: [keyof VehicleState['parts'], string, string][] = [
  ['engine', 'EngineParts', 'Engine Parts'], ['tires', 'CarTire', 'a Car Tire'], ['body', 'ScrapMetal', 'Scrap Metal'], ['battery', 'CarBattery', 'a Car Battery'],
];

export function vehicleActions(state: GameState, at: Vec3): ContextAction[] {
  const v = (state.vehicles ?? []).find((it) => it.z === at.z && it.driverId === null && onVehicle(it, at));
  if (!v) return [];
  const p = state.player;
  const a = p.actor;
  const def = VEHICLES[v.type];
  const face = { x: v.x, y: v.y };
  const has = (id: string, n = 1): boolean => countOf(p.inventory.items, id) >= n;
  const near = vehicleNear(state, a.pos.x, a.pos.y, viewLevel(a), VEHICLE_REACH) === v;
  const far = near ? null : playerDist(state, face) > VEHICLE_REACH ? TOO_FAR : 'another vehicle is closer';
  const unlocked = isVehicleUnlocked(p, v);
  const t = `${def.name} (fuel ${Math.round(v.fuel)}/${def.fuelCapacity} L)`;
  const out = [
    action(t, 'board', 'Get in and drive', face, keyRun('vehicle'), far ?? (unlocked ? null : 'locked: needs the key or hotwiring')),
    action(t, 'inspect', unlocked ? 'Open the trunk and vehicle panel' : 'Inspect: fuel, parts, repairs', face, keyRun('interact'), far),
  ];
  if (v.keyRequired && !v.hotwired && !has('CarKey')) {
    const no = far ?? (skillLevel(p.skills, 'Mechanics') < 2 ? 'needs Mechanics level 2' : has('Screwdriver') ? null : 'needs a Screwdriver');
    out.push(action(t, 'hotwire', 'Hotwire (a failed try sparks loudly)', face, cmdRun({ type: 'HOTWIRE', vehicleId: v.id }), no));
  }
  out.push(action(t, 'refuel', 'Refuel +20 L', face, cmdRun({ type: 'REFUEL_VEHICLE', vehicleId: v.id }),
    far ?? (v.fuel >= def.fuelCapacity ? 'the tank is full' : has('Gasoline') ? null : 'needs a Gasoline can')));
  out.push(action(t, 'siphon', 'Siphon fuel into a bottle', face, cmdRun({ type: 'SIPHON_FUEL', vehicleId: v.id }),
    far ?? (!has('SiphonHose') ? 'needs a Fuel Siphon Hose' : !has('EmptyBottle') ? 'needs an Empty Bottle' : v.fuel < 2 ? 'the tank is dry' : null)));
  if (v.parts.battery.condition < 50) {
    out.push(action(t, 'jump', 'Jump-start the battery', face, cmdRun({ type: 'JUMP_START', vehicleId: v.id }), far ?? (has('JumperCables') ? null : 'needs Jumper Cables')));
  }
  for (const [part, item, name] of PARTS) {
    if (v.parts[part].condition >= 100) continue;
    const no = far ?? (!has('Wrench') ? 'needs a Wrench' : has(item) ? null : `needs ${name}`);
    out.push(action(t, `repair-${part}`, `Repair ${part} +35% (now ${Math.round(v.parts[part].condition)}%)`, face, cmdRun({ type: 'REPAIR_VEHICLE', vehicleId: v.id, part }), no));
  }
  return out;
}

const ORDERS: [CompanionOrder, string][] = [
  ['FOLLOW', 'Follow me'], ['STAY', 'Stay here'], ['GUARD_AREA', 'Guard this spot'], ['WATCH', 'Keep watch while I sleep'], ['CARRY', 'Carry the heavy packs'],
];

function npcActions(state: GameState, n: NpcState): ContextAction[] {
  const face = { x: n.actor.pos.x, y: n.actor.pos.y };
  if (n.hostile || n.archetype === 'HOSTILE_RAIDER') return [action(`${n.name} (hostile)`, 'talk', 'Talk', face, { kind: 'TRADE', npcId: n.actor.id }, 'hostile: they will not talk')];
  const t = n.companion ? `${n.name} (companion)` : n.name;
  const label = n.companion ? 'Talk / swap items' : n.archetype === 'CAUTIOUS_NEUTRAL' ? 'Talk / trade / recruit' : 'Talk / trade';
  const out = [action(t, 'talk', label, face, { kind: 'TRADE', npcId: n.actor.id }, canTrade(state, n) ? null : TOO_FAR)];
  if (n.companion) {
    for (const [order, text] of ORDERS) {
      const targetTile = order === 'GUARD_AREA' ? { x: n.actor.pos.x, y: n.actor.pos.y, z: n.actor.level } : undefined;
      const cmd = targetTile ? { type: 'ORDER' as const, npcId: n.actor.id, order, targetTile } : { type: 'ORDER' as const, npcId: n.actor.id, order };
      out.push(action(t, `order-${order}`, text, face, cmdRun(cmd), n.order === order ? 'already doing that' : null));
    }
  }
  return out;
}

const canDig = (state: GameState): boolean => ['Shovel', 'Trowel'].some((id) => countOf(state.player.inventory.items, id) > 0 || state.player.equipped === id);
const canBurn = (state: GameState): boolean => countOf(state.player.inventory.items, 'Lighter') > 0 || countOf(state.player.inventory.items, 'Matches') > 0 || canCook(state, state.player);

/** Survivors, dogs, corpses and carcasses under the cursor. */
export function actorActions(state: GameState, at: Vec3): ContextAction[] {
  const near = <T extends { actor: Actor }>(list: readonly T[], ok: (it: T) => boolean): T | null => {
    let best: T | null = null;
    let bd = PICK_RADIUS;
    for (const it of list) {
      const d = dist(it.actor.pos.x, it.actor.pos.y, at.x, at.y);
      if (ok(it) && viewLevel(it.actor) === at.z && d <= bd) { best = it; bd = d; }
    }
    return best;
  };
  const out: ContextAction[] = [];
  const npc = near(state.npcs, (n) => !n.actor.dead);
  if (npc) out.push(...npcActions(state, npc));
  out.push(...dogActions(state, at));
  const z = near(state.zombies, (it) => it.actor.dead);
  if (z) {
    const face = { x: z.actor.pos.x, y: z.actor.pos.y };
    const t = `Corpse (${corpseStage(z.corpseAge).toLowerCase()})`;
    const far = playerDist(state, face) > INTERACT_REACH ? TOO_FAR : null;
    const bury = action(t, 'bury', 'Bury it', face, cmdRun({ type: 'BURY_CORPSE', zombieId: z.actor.id }), far ?? (canDig(state) ? null : 'needs a Shovel or Garden Trowel'));
    const burn = action(t, 'burn', 'Burn it', face, cmdRun({ type: 'BURN_CORPSE', zombieId: z.actor.id }), far ?? (canBurn(state) ? null : 'needs a Lighter, Matches or a lit fire'));
    // F buries if you can dig, else burns: tag that entry with the key for the hover hint.
    const f = withFacing(state, face, () => findInteractable(state, state.player));
    const byF = f?.zombieId === z.actor.id && !vehicleNear(state, state.player.actor.pos.x, state.player.actor.pos.y, at.z, VEHICLE_REACH);
    if (byF && bury.enabled) bury.key = 'interact';
    else if (byF && burn.enabled) burn.key = 'interact';
    out.push(bury, burn);
  }
  const carcass = near(state.animals ?? [], (an) => an.dead && !an.butchered && (an.type !== 'CROW' || !!an.fetched));
  if (carcass) {
    const face = { x: carcass.actor.pos.x, y: carcass.actor.pos.y };
    const no = playerDist(state, face) > 1.8 ? TOO_FAR : hasButcherBlade(state.player) ? null : 'needs a knife, machete or axe';
    out.push(action(`${ANIMALS[carcass.type].name} carcass`, 'butcher', 'Butcher for meat and hide', face, cmdRun({ type: 'BUTCHER', animalId: carcass.id }), no));
  }
  return out;
}

/** Garden work on a bare tile: F on crops / soil, plus click-placed till, sow and water. */
export function tileWorkActions(state: GameState, at: Vec3, x: number, y: number): ContextAction[] {
  const p = state.player;
  const tile = { x, y, z: at.z };
  if (furnitureDef(state.world.get('furnitureId', x, y, at.z))) return [];
  const face = { x: x + 0.5, y: y + 0.5 };
  const crop = (state.crops ?? []).find((c) => c.x === x && c.y === y && c.z === at.z);
  const plowed = state.world.get('floorId', x, y, at.z) === FloorMat.PLOWED;
  const out: ContextAction[] = [];
  const place = (target: string, id: string, label: string, what: PlaceWhat): ContextAction =>
    action(target, id, label, face, cmdRun({ type: 'PLACE', what, at: tile }), placementProblem(state, p, what, tile));
  const use = crop || plowed ? furnitureUse(state, p, x, y, at.z) : null;
  const target = crop ? `${crop.seed} plot` : 'Tilled soil';
  const f = use ? interactAction(state, target, face, (it) => it.use?.key === use.key && it.tile?.x === x && it.tile?.y === y, use.label) : null;
  if (f) out.push(f);
  const water: PlaceWhat = { kind: 'WATER' };
  if (crop && !crop.dead && crop.stage < 4 && !placeShortfall(p, water) && !(f?.enabled && f.label.startsWith('Water'))) {
    out.push(place(target, 'water', `Water (${Math.round(crop.water)}%)`, water));
  }
  const seed = carriedSeed(p);
  if (plowed && !crop && seed && !f?.enabled) out.push(place(target, 'sow', `Sow ${seed.toLowerCase()}`, { kind: 'SOW', seed }));
  const till: PlaceWhat = { kind: 'TILL' };
  if (!crop && !plowed && canTillAt(state, tile) && !placeShortfall(p, till)) out.push(place('Ground', 'till', 'Till soil for a garden plot', till));
  return out;
}
