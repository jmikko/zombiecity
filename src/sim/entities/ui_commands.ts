import type { SimContext } from '../context';
import { message, emitSound } from '../context';
import type { UiCommand } from '../intent';
import { ITEMS } from '../../data/items_registry';
import { countOf, removeItem } from './inventory';
import { startMedical } from './actions';
import { applyInventoryCommand, unloadFirearm } from './inventory_commands';
import { applyTutorialCommand } from './ui_commands_tutorial';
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
import { placeGenerator, useRadio, buildCampfire } from './utilities';
import { startReading } from './reading';
import { startPlaceTrap } from './traps';
import { enterVehicle, exitVehicle, toggleEngine, toggleSiren, startHotwire, refuelVehicle, repairVehiclePart } from './vehicle';
import { installFrontArmor, installWindowArmor, siphonFuel, jumpStartVehicle } from './vehicle_mods';
import { startForage } from './foraging';
import { startFishing } from './fishing';
import { startButcher } from './animals';
import { plumbSink } from './plumbing';
import { placeWireNode } from './wiring';
import { applyPlacement } from './placement';
import { cookDish } from './cooking';
import { buryCorpse, burnCorpse } from './sanitation';
import { addMapNote, removeMapNote } from '../world/map_notes';
import { applyExtraCommand } from './extra_commands';
import { useConditionItem } from './medicine';
import { startExercise } from './exercise';
import { applyEscapeCommand } from './escape';

/** Apply discrete UI commands issued by the view (inventory, medical, trade). */

export { CONTAINER_REACH, containerInReach } from './inventory_commands';

export function applyUiCommand(ctx: SimContext, cmd: UiCommand): void {
  const p = ctx.state.player;
  if (p.actor.dead || applyEscapeCommand(ctx, cmd)) return;
  if (applyInventoryCommand(ctx, p, cmd) || applyTutorialCommand(ctx, p, cmd)) return;
  switch (cmd.type) {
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
      if (!def || countOf(p.inventory.items, cmd.itemId) < 1 || useConditionItem(ctx, p, cmd.itemId)) return;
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
      return;
    }
    case 'READ': {
      startReading(ctx, p, cmd.itemId);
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
    case 'EXERCISE': startExercise(ctx, p); return;
    case 'BUTCHER': { const a = ctx.state.animals?.find((it) => it.id === cmd.animalId); if (a) startButcher(ctx, p, a); return; }
    case 'WHISTLE': {
      if (!p.action && !p.inVehicleId) {
        const sneaking = p.actor.stance === 'SNEAK';
        emitSound(ctx, p.actor.pos, sneaking ? 'WHISPER' : 'WHISTLE', p.actor.id);
        message(ctx, sneaking ? '*psst!* (whispered)' : '*whistle!*', 'info');
      }
      return;
    }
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
    default: applyExtraCommand(ctx, p, cmd);
  }
}
