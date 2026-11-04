import type { EdgeRef, Vec2, Vec3, BodyRegionId } from '../core/types';
import { Rng } from '../core/rng';
import { createClock, type ClockState } from '../core/clock';
import type { WorldGrid } from './world/chunk_manager';
import type { BuildingInfo } from './world/map_types';
import type { Actor } from './entities/actor';
import type { BodyHealth, MedicalAction } from './entities/body_health';
import type { Vitals } from './entities/survival_vitals';
import type { Container, Inventory, ItemStack } from './entities/inventory';
import type { WearSlot } from '../data/item_types';
import type { SkillsState } from './entities/skills_tracker';
import type { ZombieType } from '../data/zombies_registry';
import { DEFAULT_SETTINGS, type GameSettings } from './settings';
import type { StreamState } from './world/stream_types';
import { createEnv, type EnvState } from './world/environment';
import { createStats, type RunStats } from './stats';
import type { CampaignState } from './campaign';
import type { ScentNode } from './ai/scent';
import type { TrapState } from './entities/traps';
import type { StructureId } from '../data/structures_registry';
import type { CropPlot } from './entities/farming';
import type { VehicleState } from './entities/vehicle';
import type { AnimalState } from './entities/animals';
import type { Projectile } from './combat/projectiles';
import { createDefaultFactions, type FactionState } from './ai/factions';
import type { MapNote, MapNoiseRecord } from './world/map_notes';
import type { WireNode } from './entities/wiring';
import type { TutorialState } from './tutorial';
import type { StoryState, ZombieOutfit } from './world/story_types';
import type { BodyCondition } from './entities/body_condition';

/** Root serializable state. Everything the simulation needs lives here. */

export interface SosMission {
  id: number;
  x: number;
  y: number;
  z: number;
  survivorId: number;
  resolved: boolean;
}

export interface UndergroundRegion {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  z: number;
}

export type ActionKind = 'LOOT' | 'BARRICADE' | 'RELOAD' | 'MEDICAL' | 'BUILD' | 'COOK' | 'PRY' | 'PICK' | 'READ' | 'HOTWIRE' | 'BUTCHER' | 'FISH' | 'FORAGE' | 'VAULT' | 'EXERCISE'
  | 'CLIMB' | 'TIE_ROPE' | 'DISARM' | 'SMEAR';

export interface TimedAction {
  kind: ActionKind;
  elapsed: number;       // sim seconds
  duration: number;
  soundTimer: number;
  containerId?: number;
  edge?: EdgeRef;
  tile?: Vec3;
  itemId?: string;
  medical?: { action: MedicalAction; region: BodyRegionId; itemId: string | null };
  structureId?: StructureId;
  animalId?: number;
  vault?: { from: Vec2; to: Vec2 };
}

export interface CombatState {
  cooldown: number;          // sim seconds until next swing / shot
  windup: number;            // > 0 while a melee swing is travelling
  swingWeapon: string | null;
  aimTime: number;           // seconds spent steady in aim stance
  shoveCooldown: number;
  lastShoveTarget: number;
}

export interface Human {
  actor: Actor;
  name: string;
  body: BodyHealth;
  vitals: Vitals;
  inventory: Inventory;
  equipped: string | null;   // item id in hand (null = fists)
  loadedAmmo: number;
  action: TimedAction | null;
  combat: CombatState;
  stepAccum: number;         // distance since last footstep sound
  /** Worn clothing / armour / bag per slot (condition tracked on the stack). */
  worn: Partial<Record<WearSlot, ItemStack>>;
  inVehicleId: number | null;
  carryBonus?: number;
  burnTimer?: number;        // > 0 while on fire (sim seconds)
  scorch?: number;           // 0..1 how charred the body is by fire (render only)
}

/** Furniture lifted with G: travels with the player, container contents included. */
export interface CarriedFurniture { furnitureId: number; container: Container | null; }

export interface PlayerState extends Human {
  skills: SkillsState;
  sleeping: boolean;
  flashlightOn: boolean;
  flashlightCharge: number;  // 0..100, drains while on
  carrying: CarriedFurniture | null;
  hotbar?: (string | null)[];
  condition?: BodyCondition;  // weight, mood, medicines (created lazily, body_condition.ts)
  hiding?: import('./entities/escape_types').HidingState | null;
  gutsTimer?: number;        // game seconds of zombie-guts scent masking left
}

export type NpcArchetype = 'FRIENDLY_TRADER' | 'CAUTIOUS_NEUTRAL' | 'HOSTILE_RAIDER';
export type NpcMode = 'GUARD' | 'FIGHT' | 'FLEE' | 'HEAL' | 'TRADE' | 'HOSTILE' | 'FOLLOW' | 'PATROL';

export interface NpcBrain {
  mode: NpcMode;
  timer: number;
  targetId: number;
  path: number[];            // flattened [x, y, z, ...] tile waypoints
  pathIdx: number;
  repathTimer: number;
  goal: Vec3 | null;
  fleeDir: Vec2;
}

export type CompanionOrder = 'FOLLOW' | 'STAY' | 'GUARD_AREA' | 'LOOT_BUILDING' | 'WATCH' | 'CARRY';

export interface NpcState extends Human {
  archetype: NpcArchetype;
  brain: NpcBrain;
  home: Vec3;
  hostile: boolean;
  companion: boolean;        // recruited: follows / guards for the player
  order: CompanionOrder;
  groupId: number;           // raider gang id (0 = loner)
  alert: Vec3 | null;        // last reported player position from the gang
  morale?: number;
  guardPoint?: Vec3;
  targetCrateId?: number;
  factionId?: string;
}

export type ZombieMode =
  'DORMANT' | 'WANDER' | 'INVESTIGATE_SOUND' | 'PURSUE' | 'ATTACK' | 'BASH' | 'SCREAM' | 'PRONE';

export interface ZombieAI {
  mode: ZombieMode;
  resumeMode: ZombieMode;    // mode to return to after PRONE / SCREAM / BASH
  timer: number;
  target: Vec3 | null;       // investigate / last-known position
  targetId: number;          // pursued actor id, -1 = none
  lostTimer: number;
  path: number[];
  pathIdx: number;
  needsPath: boolean;
  repathTimer: number;
  wanderDir: Vec2;
  bash: EdgeRef | null;
  bashTile: Vec3 | null;     // furniture being smashed (blocks the path)
  screamCooldown: number;
  senseTimer: number;
  stuckTimer: number;
  lastPos: Vec2;
  heardIntensity: number;
  lastSeenAt: Vec3 | null;
  lastSeenTick: number;
  loiterTimer: number;
}

export interface ZombieState {
  actor: Actor;
  type: ZombieType;
  hp: number;
  maxHp: number;
  ai: ZombieAI;
  attackCooldown: number;
  attackWindup: number;
  shoveHits: number;
  shoveDecay: number;
  corpseAge: number;
  burnTimer: number;         // > 0 while on fire (sim seconds)
  scorch?: number;           // 0..1 how charred the body is by fire (render only)
  outfit?: ZombieOutfit;     // work clothes from where it turned (render + drops)
  carried?: ItemStack[];     // gear it still wears / carries (reanimated survivors) — dropped on death
  gutted?: boolean;          // corpse already used for a guts smear
}

export interface Horde {
  id: number;
  x: number;
  y: number;
  count: number;
  target: Vec3 | null;
  wander?: boolean;          // county: roaming toward a random point, not a noise
}

/** A thrown distraction on the ground (alarm clock / firecrackers). */
export interface NoiseMaker {
  id: number;
  x: number; y: number; z: number;
  kind: 'ALARM' | 'FIRECRACKER';
  delay: number;             // sim seconds until it starts
  remaining: number;         // sim seconds of noise left
  pulse: number;             // seconds to the next sound pulse
}

/** One burning tile (Molotov or spreading fire); `spreadIn` = sim seconds to its next spread roll. */
export interface Fire { x: number; y: number; z: number; remaining: number; heat?: number; spreadIn?: number; }

export interface DirectorState {
  hordes: Horde[];
  nextEventAt: number;       // game seconds
  nextRespawnAt: number;
}

export type MapKind = 'test' | 'neighborhood' | 'county' | 'tutorial';

export interface GameState {
  version: number;
  seed: number;
  mapKind: MapKind;
  tick: number;
  clock: ClockState;
  rng: Rng;
  nextId: number;
  world: WorldGrid;
  buildings: BuildingInfo[];
  containers: Container[];
  player: PlayerState;
  npcs: NpcState[];
  zombies: ZombieState[];
  director: DirectorState;
  /** Damage taken by furniture that zombies are smashing, keyed "x,y,z". */
  furnitureHp: Record<string, number>;
  noiseMakers: NoiseMaker[];
  fires: Fire[];
  gameOver: string | null;
  settings: GameSettings;
  /** Streaming bookkeeping for the county map (null on small fixed maps). */
  stream: StreamState | null;
  /** Weather, utilities, generators, campfires, rain barrels. */
  env: EnvState;
  stats: RunStats;
  /** Campaign progress (null in sandbox). */
  campaign: CampaignState | null;
  scentTrail: ScentNode[];
  chunkHeat: Record<string, number>;
  traps: TrapState[];
  crops: CropPlot[];
  vehicles: VehicleState[];
  animals: AnimalState[];
  factions: FactionState[];
  mapNotes: MapNote[];
  noiseHistory: MapNoiseRecord[];
  lootedBuildings: number[];
  plumbedSinks: string[];
  wireNodes: WireNode[];
  activeSos: SosMission | null;
  undergroundRegions: UndergroundRegion[];
  tutorial: TutorialState | null;
  /** World story: notes read, broadcasts heard, horde nights (absent in old saves). */
  story?: StoryState;
  /** Arrows / bolts in flight (absent in older saves). */
  projectiles?: Projectile[];
  /** Notable run moments for the death recap (created on first entry). */
  runLog?: import('./run_log').RunLog;
  /** Break-in alarms, sheet ropes and ladders (created on first use). */
  escape?: import('./entities/escape_types').EscapeState;
}

export const SAVE_VERSION = 19;

export function allocId(state: GameState): number {
  return state.nextId++;
}

export const createCombatState = (): CombatState =>
  ({ cooldown: 0, windup: 0, swingWeapon: null, aimTime: 0, shoveCooldown: 0, lastShoveTarget: -1 });

export const createDirector = (): DirectorState =>
  ({ hordes: [], nextEventAt: 6 * 3600 + 8 * 3600, nextRespawnAt: 10 * 3600 });

export function emptyStateShell(seed: number, mapKind: MapKind, world: WorldGrid): Omit<GameState, 'player'> {
  return {
    version: SAVE_VERSION, seed, mapKind, tick: 0, clock: createClock(1, 8, 0), rng: new Rng(seed ^ 0x9e3779b9),
    nextId: 1, world, buildings: [], containers: [], npcs: [], zombies: [], director: createDirector(),
    furnitureHp: {}, noiseMakers: [], fires: [], gameOver: null, settings: { ...DEFAULT_SETTINGS },
    stream: null, env: createEnv(new Rng(seed ^ 0x51ed27), false), stats: createStats(0, 0), campaign: null,
    scentTrail: [], chunkHeat: {}, traps: [], crops: [], vehicles: [], animals: [], factions: createDefaultFactions(),
    mapNotes: [], noiseHistory: [], lootedBuildings: [], plumbedSinks: [], wireNodes: [],
    activeSos: null, undergroundRegions: [], tutorial: null,
  };
}

/** All living humans (player first, then NPCs). */
export function livingHumans(state: GameState): Human[] {
  return [state.player, ...state.npcs].filter((h) => !h.actor.dead);
}

export const findHuman = (state: GameState, id: number): Human | null =>
  state.player.actor.id === id ? state.player : (state.npcs.find((n) => n.actor.id === id) ?? null);

export const findZombie = (state: GameState, id: number): ZombieState | null =>
  state.zombies.find((z) => z.actor.id === id) ?? null;
