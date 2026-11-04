import type { BodyRegionId, Vec2, Vec3 } from '../core/types';
import type { PlaceAt, PlaceWhat } from './entities/placement';
import type { MedicalAction } from './entities/body_health';
import type { ItemStack } from './entities/inventory';
import type { WearSlot } from '../data/item_types';
import type { CompanionOrder } from './game_state';
import type { StructureId } from '../data/structures_registry';
import type { CropSeed } from './entities/farming';
import type { ZombieType } from '../data/zombies_registry';
import type { RecipeId } from './entities/crafting';
import type { CookingRecipeId } from './entities/cooking';
import type { TutorialStep } from './tutorial';
import type { MapNoteIcon } from './world/map_notes';
import type { ItemGroup } from './entities/inventory_commands';
import type { EscapeCommand } from './entities/escape_types';
import type { DogCommand } from './entities/dog_shared';

/**
 * Device-independent player input for one sim tick. The view layer translates
 * keyboard/mouse into this; the sim never touches DOM events.
 * Edge-triggered flags (attack, shove, ...) are true only on the press tick.
 */
export interface PlayerIntent {
  moveX: number;          // world-axis direction; W = (-1, -1), D = (+1, -1)
  moveY: number;
  sprint: boolean;
  sneak: boolean;
  aim: boolean;           // right mouse held
  attack: boolean;        // left click
  attackHeld?: boolean;    // left click held down (continuous firing / sawing)
  shove: boolean;         // space
  interact: boolean;      // E
  barricade: boolean;     // B
  reload: boolean;        // R
  toggleLight: boolean;   // F
  grab: boolean;          // G: lift / put down furniture
  lock: boolean;          // L: lock / unlock a door from inside
  vehicle: boolean;       // board / exit vehicle
  siren: boolean;         // toggle vehicle siren / horn
  whistle?: boolean;      // whistle / whisper acoustic lure
  driveThrottle: number;  // +1 forward (W), -1 reverse (S)
  driveSteer: number;     // -1 left (A), +1 right (D)
  aimAt: Vec2 | null;     // cursor projected onto the player's floor plane
  commands: UiCommand[];  // discrete UI actions, applied at the start of the tick
}

export type TutorialSupplyCategory = 'CARPENTRY' | 'PLUMBING' | 'THROWABLES' | 'WILDERNESS' | 'SANITATION' | 'RADIO' | 'DOG';

export type UiCommand =
  | { type: 'TAKE'; containerId: number; itemId: string; count: number }
  | { type: 'PUT'; containerId: number; itemId: string; count: number }
  | { type: 'EQUIP'; itemId: string | null }
  | { type: 'USE'; itemId: string }
  | { type: 'DROP'; itemId: string; count: number }
  | { type: 'MEDICAL'; action: MedicalAction; region: BodyRegionId }
  | { type: 'BUILD_CRATE' }
  | { type: 'WEAR'; itemId: string }
  | { type: 'UNWEAR'; slot: WearSlot }
  | { type: 'TEAR'; itemId: string }
  | { type: 'REPAIR'; itemId: string }
  | { type: 'COOK'; itemId: string }
  | { type: 'FILL_BOTTLES' }
  | { type: 'CRAFT'; recipe: RecipeId | 'CAMPFIRE' }
  | { type: 'RECRUIT'; npcId: number; gift: ItemStack[] }
  | { type: 'ORDER'; npcId: number; order: CompanionOrder; targetTile?: Vec3; targetId?: number }
  | { type: 'WAKE' }
  | { type: 'TALK'; npcId: number }
  | { type: 'END_TRADE'; npcId: number }
  | { type: 'TRADE'; npcId: number; give: ItemStack[]; take: ItemStack[] }
  | { type: 'READ'; itemId: string }
  | { type: 'BUILD_STRUCTURE'; structureId: StructureId }
  | { type: 'TILL' }
  | { type: 'SOW'; seed: CropSeed }
  | { type: 'WATER' }
  | { type: 'HARVEST' }
  | { type: 'ENTER_VEHICLE'; vehicleId: number }
  | { type: 'EXIT_VEHICLE' }
  | { type: 'TOGGLE_ENGINE' }
  | { type: 'TOGGLE_SIREN'; vehicleId?: number }
  | { type: 'HOTWIRE'; vehicleId: number }
  | { type: 'REFUEL_VEHICLE'; vehicleId: number }
  | { type: 'REPAIR_VEHICLE'; vehicleId: number; part: 'engine' | 'tires' | 'body' | 'battery' }
  | { type: 'INSTALL_ARMOR'; vehicleId: number; part: 'front' | 'windows' }
  | { type: 'SIPHON_FUEL'; vehicleId: number }
  | { type: 'JUMP_START'; vehicleId: number }
  | { type: 'HITCH_TOW'; vehicleId: number }
  | { type: 'DETACH_TOW'; vehicleId: number }
  | { type: 'TOGGLE_HEADLIGHTS' }
  | { type: 'FACTION_JOB'; npcId: number }
  | { type: 'FACTION_REST' }
  | { type: 'FORAGE' }
  | { type: 'FISH' }
  | { type: 'EXERCISE' }
  | { type: 'BUTCHER'; animalId: number }
  | { type: 'DOG_ORDER'; order: DogCommand }
  | { type: 'SPAWN_TUTORIAL_ZOMBIE'; zombieType: ZombieType; offset: Vec2; mode: 'DORMANT' | 'PURSUE' }
  | { type: 'CLEAR_TUTORIAL_ZOMBIES' }
  | { type: 'SPAWN_TUTORIAL_SURVIVOR' }
  | { type: 'SPAWN_TUTORIAL_DOG' }
  | { type: 'WHISTLE' }
  | { type: 'INSPECT_HEALTH' }
  | { type: 'GRAB_CARPENTRY_KIT' }
  | { type: 'TAKE_TUTORIAL_SUPPLIES'; category: TutorialSupplyCategory }
  | { type: 'EQUIP_TUTORIAL_KNIFE' }
  | { type: 'SET_TUTORIAL_STEP'; step: TutorialStep }
  | { type: 'NEXT_TUTORIAL_STEP' }
  | { type: 'PREV_TUTORIAL_STEP' }
  | { type: 'PLUMB_SINK' }
  | { type: 'PLACE_WIRE'; isSolar?: boolean; at?: { x: number; y: number; z: number } }
  | { type: 'PLACE'; what: PlaceWhat; at: PlaceAt }
  | { type: 'COOK_DISH'; recipeId: CookingRecipeId }
  | { type: 'BURY_CORPSE'; zombieId: number }
  | { type: 'BURN_CORPSE'; zombieId: number }
  | { type: 'ADD_MAP_NOTE'; note: { x: number; y: number; text: string; icon?: MapNoteIcon; color?: string } }
  | { type: 'REMOVE_MAP_NOTE'; noteId: number }
  | { type: 'TAKE_ALL'; containerId: number; group?: ItemGroup }
  | { type: 'PUT_ALL'; containerId: number; group?: ItemGroup }
  | { type: 'SET_HOTBAR'; slot: number; itemId: string | null }
  | EscapeCommand;

export function emptyIntent(): PlayerIntent {
  return {
    moveX: 0, moveY: 0, sprint: false, sneak: false, aim: false, attack: false, attackHeld: false, shove: false,
    interact: false, barricade: false, reload: false, toggleLight: false, grab: false, lock: false,
    vehicle: false, siren: false, whistle: false, driveThrottle: 0, driveSteer: 0, aimAt: null, commands: [],
  };
}
