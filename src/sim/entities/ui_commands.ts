import type { SimContext } from '../context';
import { message, emitSound } from '../context';
import type { PlayerState } from '../game_state';
import { allocId } from '../game_state';
import type { UiCommand } from '../intent';
import { ITEMS } from '../../data/items_registry';
import { addItem, countOf, removeItem, transferItem, type Container } from './inventory';
import { startMedical } from './actions';
import { viewLevel } from './actor';
import { dist, normalize } from '../../core/vec';
import { beginTrade, endTrade, executeTrade } from '../ai/npc_trade';
import { insertBattery, wake } from './rest_and_light';
import { startBuildCrate, frontTile } from './carpentry';
import { startBuildStructure } from './building';
import { startTill, sowCrop, waterPlot, harvestPlot } from './farming';
import { wear, unwear, tearIntoRags } from './wearables';
import { repairWeapon } from './item_condition';
import { eatItem, startCook, fillBottles } from './food';
import { craft } from './crafting';
import { recruit, orderCompanion } from '../ai/npc_companion';
import { placeGenerator, useRadio, buildCampfire, settleCold } from './utilities';
import { startReading } from './reading';
import { startPlaceTrap } from './traps';
import { enterVehicle, exitVehicle, toggleEngine, toggleSiren, startHotwire, refuelVehicle, repairVehiclePart } from './vehicle';
import { installFrontArmor, installWindowArmor, siphonFuel, jumpStartVehicle } from './vehicle_mods';
import { startForage } from './foraging';
import { startFishing } from './fishing';
import { startButcher } from './animals';
import { spawnZombie, spawnTutorialSurvivor } from '../spawn_entities';
import { plumbSink } from './plumbing';
import { placeWireNode } from './wiring';
import { applyPlacement } from './placement';
import { cookDish } from './cooking';
import { buryCorpse, burnCorpse } from './sanitation';
import { setTutorialStep, advanceTutorialStep, prevTutorialStep } from '../tutorial';
import { addMapNote, removeMapNote } from '../world/map_notes';
import { applyEscapeCommand } from './escape';

/** Apply discrete UI commands issued by the view (inventory, medical, trade). */

export const CONTAINER_REACH = 2.2;

export function containerInReach(p: PlayerState, c: Container): boolean {
  return c.z === viewLevel(p.actor) && dist(p.actor.pos.x, p.actor.pos.y, c.x + 0.5, c.y + 0.5) <= CONTAINER_REACH;
}

/** Unload a firearm's magazine back into the inventory before switching. */
function unloadFirearm(p: PlayerState): void {
  const ammo = p.equipped ? ITEMS.get(p.equipped)?.weapon?.ammoItem : undefined;
  if (ammo && p.loadedAmmo > 0) addItem(p.inventory.items, ammo, p.loadedAmmo);
  p.loadedAmmo = 0;
}

function groundPile(ctx: SimContext, p: PlayerState): Container {
  const tx = Math.floor(p.actor.pos.x);
  const ty = Math.floor(p.actor.pos.y);
  const z = viewLevel(p.actor);
  let pile = ctx.state.containers.find((c) => c.x === tx && c.y === ty && c.z === z && c.name === 'Ground');
  if (!pile) {
    pile = { id: allocId(ctx.state), x: tx, y: ty, z, name: 'Ground', items: [], searched: true };
    ctx.state.containers.push(pile);
  }
  return pile;
}

export function applyUiCommand(ctx: SimContext, cmd: UiCommand): void {
  const p = ctx.state.player;
  if (p.actor.dead || applyEscapeCommand(ctx, cmd)) return;
  switch (cmd.type) {
    case 'TAKE':
    case 'PUT': {
      const c = ctx.state.containers.find((it) => it.id === cmd.containerId);
      if (!c || !c.searched || !containerInReach(p, c)) return;
      settleCold(ctx.state, c);
      if (cmd.type === 'PUT' && cmd.itemId === p.equipped && countOf(p.inventory.items, cmd.itemId) <= cmd.count) {
        unloadFirearm(p);
        p.equipped = null;
      }
      if (cmd.type === 'TAKE') transferItem(c.items, p.inventory.items, cmd.itemId, cmd.count);
      else transferItem(p.inventory.items, c.items, cmd.itemId, cmd.count);
      return;
    }
    case 'EQUIP': {
      if (cmd.itemId !== null && countOf(p.inventory.items, cmd.itemId) < 1) return;
      const eq = cmd.itemId !== null ? ITEMS.get(cmd.itemId) : undefined;
      if (cmd.itemId !== null && !eq?.weapon && !eq?.throwable) return;
      unloadFirearm(p);
      p.equipped = cmd.itemId;
      message(ctx, cmd.itemId ? `Equipped ${ITEMS.get(cmd.itemId)?.name}.` : 'Unarmed.');
      return;
    }
    case 'USE': {
      const def = ITEMS.get(cmd.itemId);
      if (!def || countOf(p.inventory.items, cmd.itemId) < 1) return;
      if (def.food) eatItem(ctx, p, cmd.itemId);
      else if (def.repair) repairWeapon(ctx, p, cmd.itemId);
      else if (def.reading) startReading(ctx, p, cmd.itemId);
      else if (def.stressRelief) {
        removeItem(p.inventory.items, cmd.itemId, 1);
        p.vitals.stress = Math.max(0, p.vitals.stress - def.stressRelief);
        message(ctx, 'You smoked a cigarette. Calm washed over you.', 'good');
      } else if (cmd.itemId.startsWith('Trap')) {
        const trapMap: Record<string, any> = { TrapTripwire: 'TRIPWIRE', TrapSpikes: 'SPIKES', TrapBear: 'BEAR', TrapLurePost: 'LURE_POST' };
        if (trapMap[cmd.itemId]) startPlaceTrap(ctx, p, trapMap[cmd.itemId], cmd.itemId);
      } else if (cmd.itemId === 'Battery') insertBattery(ctx, p);
      else if (cmd.itemId === 'Generator') placeGenerator(ctx, p);
      else if (cmd.itemId === 'EmergencyRadio') useRadio(ctx, p);
      else if (cmd.itemId === 'Trowel') startTill(ctx, p, frontTile(p));
      else if (cmd.itemId === 'WateringCan') waterPlot(ctx, p, frontTile(p));
      else if (cmd.itemId === 'CopperWire') placeWireNode(ctx, p, false);
      else if (cmd.itemId === 'SolarPanel') placeWireNode(ctx, p, true);
      else if (cmd.itemId === 'PipeWrench') plumbSink(ctx, p);
      else if (cmd.itemId.startsWith('Seeds')) sowCrop(ctx, p, cmd.itemId.slice(5) as any, frontTile(p));
      else if (def.medical === 'PAINKILLERS') {
        removeItem(p.inventory.items, cmd.itemId, 1);
        p.body.painkillerTimer = 4 * 3600;
        message(ctx, 'You take painkillers.', 'good');
      }
      return;
    }
    case 'READ': startReading(ctx, p, cmd.itemId); return;
    case 'DROP': {
      if (countOf(p.inventory.items, cmd.itemId) < cmd.count) return;
      if (cmd.itemId === p.equipped && countOf(p.inventory.items, cmd.itemId) <= cmd.count) {
        unloadFirearm(p);
        p.equipped = null;
      }
      transferItem(p.inventory.items, groundPile(ctx, p).items, cmd.itemId, cmd.count);
      return;
    }
    case 'MEDICAL':
      startMedical(ctx, p, cmd.action, cmd.region);
      return;
    case 'WEAR':
      wear(ctx, p, cmd.itemId);
      return;
    case 'UNWEAR':
      unwear(ctx, p, cmd.slot);
      return;
    case 'TEAR':
      tearIntoRags(ctx, p, cmd.itemId);
      return;
    case 'REPAIR':
      repairWeapon(ctx, p, cmd.itemId);
      return;
    case 'COOK':
      startCook(ctx, p, cmd.itemId);
      return;
    case 'FILL_BOTTLES':
      fillBottles(ctx, p);
      return;
    case 'CRAFT':
      if (cmd.recipe === 'CAMPFIRE') buildCampfire(ctx, p);
      else craft(ctx, p, cmd.recipe);
      return;
    case 'RECRUIT':
      recruit(ctx, cmd.npcId, cmd.gift);
      return;
    case 'ORDER':
      orderCompanion(ctx, cmd.npcId, cmd.order, cmd.targetTile, cmd.targetId);
      return;
    case 'BUILD_CRATE': if (!p.action) startBuildCrate(ctx, p); return;
    case 'WAKE':
      wake(ctx, p, 'manual');
      return;
    case 'TALK':
      beginTrade(ctx, cmd.npcId);
      return;
    case 'END_TRADE':
      endTrade(ctx, cmd.npcId);
      return;
    case 'TRADE':
      executeTrade(ctx, cmd.npcId, cmd.give, cmd.take);
      return;
    case 'BUILD_STRUCTURE':
      if (!p.action) startBuildStructure(ctx, p, cmd.structureId);
      return;
    case 'TILL':
      if (!p.action) startTill(ctx, p, frontTile(p));
      return;
    case 'SOW':
      sowCrop(ctx, p, cmd.seed, frontTile(p));
      return;
    case 'WATER':
      waterPlot(ctx, p, frontTile(p));
      return;
    case 'HARVEST':
      harvestPlot(ctx, p, frontTile(p));
      return;
    case 'ENTER_VEHICLE': {
      const v = ctx.state.vehicles?.find((veh) => veh.id === cmd.vehicleId);
      if (v) enterVehicle(ctx, p, v);
      return;
    }
    case 'EXIT_VEHICLE': {
      const v = ctx.state.vehicles?.find((veh) => veh.id === p.inVehicleId);
      if (v) exitVehicle(ctx, p, v);
      return;
    }
    case 'TOGGLE_ENGINE': {
      const v = ctx.state.vehicles?.find((veh) => veh.id === p.inVehicleId);
      if (v) toggleEngine(ctx, v);
      return;
    }
    case 'TOGGLE_SIREN': {
      const vid = p.inVehicleId ?? cmd.vehicleId;
      const v = vid !== undefined ? ctx.state.vehicles?.find((veh) => veh.id === vid) : null;
      if (v) toggleSiren(ctx, v);
      return;
    }
    case 'HOTWIRE': { const v = ctx.state.vehicles?.find((veh) => veh.id === cmd.vehicleId); if (v) startHotwire(ctx, p, v); return; }
    case 'REFUEL_VEHICLE': { const v = ctx.state.vehicles?.find((veh) => veh.id === cmd.vehicleId); if (v) refuelVehicle(ctx, p, v); return; }
    case 'REPAIR_VEHICLE': { const v = ctx.state.vehicles?.find((veh) => veh.id === cmd.vehicleId); if (v) repairVehiclePart(ctx, p, v, cmd.part); return; }
    case 'INSTALL_ARMOR': { const v = ctx.state.vehicles?.find((veh) => veh.id === cmd.vehicleId); if (v) (cmd.part === 'front' ? installFrontArmor : installWindowArmor)(ctx, p, v); return; }
    case 'SIPHON_FUEL': { const v = ctx.state.vehicles?.find((veh) => veh.id === cmd.vehicleId); if (v) siphonFuel(ctx, p, v); return; }
    case 'JUMP_START': { const v = ctx.state.vehicles?.find((veh) => veh.id === cmd.vehicleId); if (v) jumpStartVehicle(ctx, p, v); return; }
    case 'FORAGE': startForage(ctx, p); return;
    case 'FISH': startFishing(ctx, p); return;
    case 'BUTCHER': { const a = ctx.state.animals?.find((it) => it.id === cmd.animalId); if (a) startButcher(ctx, p, a); return; }
    case 'SPAWN_TUTORIAL_ZOMBIE': {
      const pos = { x: p.actor.pos.x + cmd.offset.x, y: p.actor.pos.y + cmd.offset.y, z: viewLevel(p.actor) };
      const z = spawnZombie(ctx.state, cmd.zombieType, pos, cmd.mode === 'DORMANT');
      if (cmd.mode === 'DORMANT') {
        const away = normalize(cmd.offset.x, cmd.offset.y);
        z.actor.facing = { x: away.x || 0, y: away.y || -1 };
        z.ai.timer = 99999;
      }
      if (cmd.mode === 'PURSUE') {
        z.ai.mode = 'PURSUE';
        z.ai.target = { x: p.actor.pos.x, y: p.actor.pos.y, z: viewLevel(p.actor) };
      }
      message(ctx, `Spawned ${cmd.zombieType} (${cmd.mode}).`, 'info');
      return;
    }
    case 'CLEAR_TUTORIAL_ZOMBIES': ctx.state.zombies = []; message(ctx, 'Cleared all training zombies.', 'info'); return;
    case 'SPAWN_TUTORIAL_SURVIVOR': {
      const n = spawnTutorialSurvivor(ctx.state);
      message(ctx, n ? `${n.name} wanders over. Press T to trade or recruit.` : 'No free spot nearby for a survivor.', n ? 'info' : 'warn');
      return;
    }
    case 'WHISTLE': {
      if (!p.action && !p.inVehicleId) {
        const sneaking = p.actor.stance === 'SNEAK';
        emitSound(ctx, p.actor.pos, sneaking ? 'WHISPER' : 'WHISTLE', p.actor.id);
        message(ctx, sneaking ? '*psst!* (whispered)' : '*whistle!*', 'info');
      }
      return;
    }
    case 'INSPECT_HEALTH':
      if (ctx.state.tutorial?.step === 'BANDAGE') advanceTutorialStep(ctx.state.tutorial);
      return;
    case 'GRAB_CARPENTRY_KIT':
    case 'TAKE_TUTORIAL_SUPPLIES': {
      const it = p.inventory.items;
      const cat = cmd.type === 'GRAB_CARPENTRY_KIT' ? 'CARPENTRY' : cmd.category;
      const give = (id: string, n: number): void => { if (countOf(it, id) < n) addItem(it, id, n); };
      if (cat === 'CARPENTRY') { give('Hammer', 1); give('Nails', 10); give('WoodenPlank', 4); message(ctx, 'Received Hammer, Nails, and Wooden Planks.', 'info'); }
      else if (cat === 'PLUMBING') { give('PipeWrench', 1); give('EmptyBottle', 2); give('Gasoline', 2); give('CopperWire', 5); give('SolarPanel', 2); message(ctx, 'Received Pipe Wrench, Empty Bottles, Gasoline, Copper Wire, and Solar Panels.', 'info'); }
      else if (cat === 'THROWABLES') {
        give('AlarmClock', 2); give('Firecrackers', 5); give('Molotov', 2);
        p.equipped = 'Molotov';
        message(ctx, 'Received Alarm Clock, Firecrackers, and Molotovs. Equipped Molotov.', 'info');
      }
      else if (cat === 'WILDERNESS') { give('Trowel', 1); give('SeedsPotato', 5); give('WateringCan', 1); give('TrapBear', 1); message(ctx, 'Received a Trowel, 5 Potato Seeds, a Watering Can and a Bear Trap.', 'info'); }
      else if (cat === 'SANITATION') { give('Shovel', 1); give('Lighter', 1); give('Gasoline', 1); message(ctx, 'Received Shovel, Lighter, and Gasoline.', 'info'); }
      else if (cat === 'RADIO') { give('EmergencyRadio', 1); give('Battery', 4); message(ctx, 'Received Emergency Radio and Batteries.', 'info'); }
      return;
    }
    case 'EQUIP_TUTORIAL_KNIFE':
      if (countOf(p.inventory.items, 'HuntingKnife') < 1) addItem(p.inventory.items, 'HuntingKnife', 1);
      p.equipped = 'HuntingKnife';
      message(ctx, 'Equipped Hunting Knife for stealth execution.', 'info');
      return;
    case 'SET_TUTORIAL_STEP': if (ctx.state.tutorial) setTutorialStep(ctx.state.tutorial, cmd.step); return;
    case 'NEXT_TUTORIAL_STEP': if (ctx.state.tutorial) advanceTutorialStep(ctx.state.tutorial); return;
    case 'PREV_TUTORIAL_STEP': if (ctx.state.tutorial) prevTutorialStep(ctx.state.tutorial); return;
    case 'PLUMB_SINK': plumbSink(ctx, p); return;
    case 'PLACE_WIRE': placeWireNode(ctx, p, cmd.isSolar, cmd.at); return;
    case 'PLACE': applyPlacement(ctx, p, cmd.what, cmd.at); return;
    case 'COOK_DISH': cookDish(ctx, p, cmd.recipeId); return;
    case 'BURY_CORPSE': buryCorpse(ctx, p, cmd.zombieId); return;
    case 'BURN_CORPSE': burnCorpse(ctx, p, cmd.zombieId); return;
    case 'ADD_MAP_NOTE':
      addMapNote(ctx.state, {
        x: Math.round(cmd.note.x), y: Math.round(cmd.note.y),
        text: cmd.note.text || 'Survivor Note',
        icon: cmd.note.icon ?? 'NOTE',
        color: cmd.note.color ?? '#f0c040',
      });
      message(ctx, 'Added map note.', 'info');
      return;
    case 'REMOVE_MAP_NOTE':
      removeMapNote(ctx.state, cmd.noteId);
      message(ctx, 'Removed map note.', 'info');
      return;
  }
}
