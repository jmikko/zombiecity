import type { GameState, MapKind, NpcArchetype } from './game_state';
import { emptyStateShell, allocId } from './game_state';
import { buildTestMap } from './world/test_map';
import { buildTutorialMap, TUTORIAL_RAIN_BARREL } from './world/tutorial_map';
import { BARREL_CAPACITY, addBarrel } from './world/environment';
import { generateNeighborhood } from './world/proc_gen';
import type { MapResult } from './world/map_types';
import { furnitureDef } from '../data/furniture_registry';
import { createPlayer, createNpc, spawnZombie } from './spawn_entities';
import { createHorde } from './ai/meta_director';
import { createVehicle } from './entities/vehicle';
import { createTutorial } from './tutorial';
import { EventBus } from '../core/event_bus';
import type { SimEvents } from './events';
import type { ZombieType } from '../data/zombies_registry';
import { DEFAULT_SETTINGS, type GameMode, type DifficultyId, type CustomSandboxOptions } from './settings';
import { createCountyState } from './spawn_county';
import { createEnv } from './world/environment';
import { createStats } from './stats';
import { Rng } from '../core/rng';
import { inRect, revealHomeAndBlock } from './world/world_builder';
import { outfitAt } from './world/outfits';
import { planFactionBases } from './ai/faction_bases';
import { activeStamps } from './mods/apply';

/** New-game construction: map, player, containers, zombies, NPCs, hordes. */

export interface NewGameOptions {
  seed: number;
  map: MapKind;
  occupation?: string;
  traits?: string[];
  spawnZombies?: boolean;
  spawnNpcs?: boolean;
  hordes?: number;
  mode?: GameMode;
  difficulty?: DifficultyId;
  livingWorld?: boolean;
  custom?: CustomSandboxOptions;
}

export function buildMap(kind: MapKind, seed: number): MapResult {
  if (kind === 'test') return buildTestMap();
  if (kind === 'tutorial') return buildTutorialMap();
  return generateNeighborhood(seed);
}

export function createGameState(opts: NewGameOptions): GameState {
  const state = opts.map === 'county' ? createCountyState(opts) : createFixedMapState(opts);
  const mods = activeStamps();
  if (mods.length) state.mods = mods;
  return state;
}

function createFixedMapState(opts: NewGameOptions): GameState {
  const map = buildMap(opts.map, opts.seed);
  const shell = emptyStateShell(opts.seed, opts.map, map.world);
  const state = { ...shell, player: null as unknown as GameState['player'] } as GameState;
  state.settings = { ...DEFAULT_SETTINGS, mode: opts.mode ?? 'SANDBOX', difficulty: opts.difficulty ?? 'SURVIVOR', livingWorld: opts.livingWorld ?? false, custom: opts.custom };
  state.env = createEnv(new Rng(opts.seed ^ 0x51ed27), state.settings.livingWorld);
  if (opts.custom?.powerShutoffDay !== undefined) state.env.powerOffAt = opts.custom.powerShutoffDay < 0 ? -1 : opts.custom.powerShutoffDay * 86400;
  if (opts.custom?.waterShutoffDay !== undefined) state.env.waterOffAt = opts.custom.waterShutoffDay < 0 ? -1 : opts.custom.waterShutoffDay * 86400;
  const SEASON_DAYS: Record<string, number> = { AUTUMN: 1, WINTER: 31, SPRING: 61, SUMMER: 91 };
  if (opts.custom?.startingSeason && SEASON_DAYS[opts.custom.startingSeason]) {
    state.clock.totalSeconds = (SEASON_DAYS[opts.custom.startingSeason]! - 1) * 86400 + 8 * 3600;
  }
  state.player = createPlayer(state, map.playerSpawn, opts.occupation ?? 'unemployed', opts.traits ?? []);
  state.player.actor.facing = { x: -0.7071, y: -0.7071 };
  state.stats = createStats(state.player.actor.pos.x, state.player.actor.pos.y);
  state.buildings = map.buildings;
  const home = map.buildings.find((b) => inRect(b.rect, map.playerSpawn.x, map.playerSpawn.y));
  revealHomeAndBlock(state.world, map.playerSpawn, home?.id ?? 0);
  for (const c of map.containers) {
    const def = furnitureDef(map.world.get('furnitureId', c.x, c.y, c.z));
    state.containers.push({
      id: allocId(state), x: c.x, y: c.y, z: c.z, name: c.name ?? def?.container ?? def?.name ?? 'Container',
      items: c.loot.map((s) => ({ ...s })), searched: false,
    });
  }
  if (opts.spawnZombies !== false) {
    for (const z of map.zombieSpawns) spawnZombie(state, z.type as ZombieType, { x: z.x, y: z.y, z: z.z }, z.dormant).outfit = outfitAt(state, z.x, z.y);
  }
  if (opts.spawnNpcs !== false) {
    for (const n of map.npcSpawns) createNpc(state, { x: n.x, y: n.y, z: n.z }, n.archetype as NpcArchetype).groupId = n.groupId ?? 0;
  }
  if (map.vehicleSpawns) {
    for (const v of map.vehicleSpawns) {
      const veh = createVehicle(state, v.type, { x: v.x, y: v.y, z: v.z ?? 0 }, v.key ?? true, v.fuelFraction ?? 1.0);
      if (v.angle !== undefined) veh.angle = v.angle;
    }
  }
  if (opts.map === 'tutorial') {
    state.tutorial = createTutorial();
    // The training ground is past the collapse: no city water or power, so plumbing and generators matter.
    state.env.waterOffAt = 0;
    state.env.powerOffAt = 0;
    const b = TUTORIAL_RAIN_BARREL;
    addBarrel(state, b.x, b.y, b.z, BARREL_CAPACITY);
    for (let i = 0; i < 5; i++) {
      state.player.inventory.items.push({ itemId: 'CarKey', count: 1 });
    }
  }
  const hordes = opts.hordes ?? (opts.map === 'tutorial' ? 0 : opts.map === 'neighborhood' ? 3 : 2);
  const ctx = { state, bus: new EventBus<SimEvents>() };
  for (let i = 0; i < hordes; i++) state.director.hordes.push(createHorde(ctx, state.rng.int(6, 10)));
  planFactionBases(state, opts.spawnNpcs !== false);
  return state;
}
