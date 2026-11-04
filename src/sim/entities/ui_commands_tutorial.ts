import type { SimContext } from '../context';
import { message } from '../context';
import type { PlayerState } from '../game_state';
import type { UiCommand } from '../intent';
import { addItem, countOf } from './inventory';
import { viewLevel } from './actor';
import { normalize } from '../../core/vec';
import { spawnZombie, spawnTutorialSurvivor } from '../spawn_entities';
import { setTutorialStep, advanceTutorialStep, prevTutorialStep } from '../tutorial';
import { spawnTutorialDog } from '../tutorial_dog';

/** Tutorial / training-range UI commands; false when `cmd` belongs elsewhere. */
export function applyTutorialCommand(ctx: SimContext, p: PlayerState, cmd: UiCommand): boolean {
  switch (cmd.type) {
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
      return true;
    }
    case 'CLEAR_TUTORIAL_ZOMBIES': ctx.state.zombies = []; message(ctx, 'Cleared all training zombies.', 'info'); return true;
    case 'SPAWN_TUTORIAL_SURVIVOR': {
      const n = spawnTutorialSurvivor(ctx.state);
      message(ctx, n ? `${n.name} wanders over. Press T to trade or recruit.` : 'No free spot nearby for a survivor.', n ? 'info' : 'warn');
      return true;
    }
    case 'SPAWN_TUTORIAL_DOG': {
      if (countOf(p.inventory.items, 'DogFood') < 4) addItem(p.inventory.items, 'DogFood', 4 - countOf(p.inventory.items, 'DogFood'));
      message(ctx, spawnTutorialDog(ctx.state), 'info');
      return true;
    }
    case 'INSPECT_HEALTH':
      if (ctx.state.tutorial?.step === 'BANDAGE') advanceTutorialStep(ctx.state.tutorial);
      return true;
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
      return true;
    }
    case 'EQUIP_TUTORIAL_KNIFE':
      if (countOf(p.inventory.items, 'HuntingKnife') < 1) addItem(p.inventory.items, 'HuntingKnife', 1);
      p.equipped = 'HuntingKnife';
      message(ctx, 'Equipped Hunting Knife for stealth execution.', 'info');
      return true;
    case 'SET_TUTORIAL_STEP': if (ctx.state.tutorial) setTutorialStep(ctx.state.tutorial, cmd.step); return true;
    case 'NEXT_TUTORIAL_STEP': if (ctx.state.tutorial) advanceTutorialStep(ctx.state.tutorial); return true;
    case 'PREV_TUTORIAL_STEP': if (ctx.state.tutorial) prevTutorialStep(ctx.state.tutorial); return true;
    default:
      return false;
  }
}
