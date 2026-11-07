import type { GameState } from './game_state';
import { emptyStateShell } from './game_state';
import type { NewGameOptions } from './spawn';
import { WorldGrid } from './world/chunk_manager';
import { countyPlan, SECTOR_CHUNKS } from './world/county/county_plan';
import { generateSector } from './world/county/sector_gen';
import { adoptSector, createStreamState, updateStreaming } from './world/streaming';
import { DEFAULT_SETTINGS, difficultyOf } from './settings';
import { createPlayer } from './spawn_entities';
import { createHorde, COUNTY_HORDES } from './ai/meta_director';
import { EventBus } from '../core/event_bus';
import type { SimEvents } from './events';
import { TileFlags, type Vec3 } from '../core/types';
import { tileWalkable } from './world/tile_flags';
import { createEnv } from './world/environment';
import { createStats } from './stats';
import { createCampaign } from './campaign';
import type { SectorResult } from './world/county/sector_gen';
import { addItem } from './entities/inventory';
import { Rng } from '../core/rng';
import { revealHomeAndBlock } from './world/world_builder';
import { planFactionBases } from './ai/faction_bases';
import { ZOMBIES } from '../data/zombies_registry';

/**
 * New county game: plan the county from the seed, generate the home sector
 * (sandbox: a suburb of the county seat; campaign: the small town), put the
 * player in their house, then stream in the surroundings and roaming hordes.
 */

/** Sector that holds the player's home for a mode. */
export function homeSectorFor(state: Pick<GameState, 'seed'>, mode: string): [number, number] {
  const plan = countyPlan(state.seed);
  // Sandbox: south-west suburb of the county seat. Campaign: the small town, far from the base.
  const town = mode === 'CAMPAIGN' ? plan.towns[1] : plan.towns[0];
  return town ? [town.sx0, town.sy0 + town.h - 1] : [0, 0];
}

export function createCountyState(opts: NewGameOptions): GameState {
  const plan = countyPlan(opts.seed);
  const world = new WorldGrid(plan.size * SECTOR_CHUNKS, plan.size * SECTOR_CHUNKS, false);
  const shell = emptyStateShell(opts.seed, 'county', world);
  const state = { ...shell, player: null as unknown as GameState['player'] } as GameState;
  state.settings = { ...DEFAULT_SETTINGS, mode: opts.mode ?? 'SANDBOX', difficulty: opts.difficulty ?? 'SURVIVOR', livingWorld: opts.livingWorld ?? true, custom: opts.custom };
  state.env = createEnv(new Rng(opts.seed ^ 0x51ed27), state.settings.livingWorld);
  if (opts.custom?.powerShutoffDay !== undefined) state.env.powerOffAt = opts.custom.powerShutoffDay < 0 ? -1 : opts.custom.powerShutoffDay * 86400;
  if (opts.custom?.waterShutoffDay !== undefined) state.env.waterOffAt = opts.custom.waterShutoffDay < 0 ? -1 : opts.custom.waterShutoffDay * 86400;
  const SEASON_DAYS: Record<string, number> = { AUTUMN: 1, WINTER: 31, SPRING: 61, SUMMER: 91 };
  if (opts.custom?.startingSeason && SEASON_DAYS[opts.custom.startingSeason]) {
    state.clock.totalSeconds = (SEASON_DAYS[opts.custom.startingSeason]! - 1) * 86400 + 8 * 3600;
  }
  const d = difficultyOf(state.settings);
  const [hx, hy] = homeSectorFor(state, state.settings.mode);
  state.stream = createStreamState(hx + hy * plan.size);
  const res = generateSector(world, plan, hx, hy, { density: d.zombieDensity, lootMult: d.lootMult, wantHome: true });
  state.stream.generated.push(hx + hy * plan.size);
  const spawn = homeSpawn(state, res.home?.rooms.filter((r) => r.z === 0).map((r) => r.rect) ?? [], hx, hy);
  state.player = createPlayer(state, spawn, opts.occupation ?? 'unemployed', opts.traits ?? []);
  state.player.actor.facing = { x: -0.7071, y: -0.7071 };
  state.stats = createStats(spawn.x, spawn.y);
  revealHomeAndBlock(state.world, spawn, res.home?.id ?? 0);
  if (state.settings.mode === 'CAMPAIGN') state.campaign = createCampaign(state, hideRadio(res, spawn));
  // No zombies right on the doorstep.
  res.zombieSpawns = res.zombieSpawns.filter((z) => Math.hypot(z.x - spawn.x, z.y - spawn.y) > 14);
  adoptSector(state, res);
  stockHomeToolkit(state, res.home?.id ?? 0);
  const ctx = { state, bus: new EventBus<SimEvents>() };
  updateStreaming(ctx, true);
  if (opts.spawnZombies === false) { state.zombies = []; for (const f of Object.values(state.stream.frozen)) f.zombies = []; }
  if (opts.spawnNpcs === false) { state.npcs = []; for (const f of Object.values(state.stream.frozen)) f.npcs = []; }
  gentleStart(state, spawn);
  const hordes = opts.hordes ?? Math.round(COUNTY_HORDES * d.hordeMult);
  for (let i = 0; i < hordes; i++) state.director.hordes.push(createHorde(ctx, state.rng.int(6, 14)));
  planFactionBases(state, opts.spawnNpcs !== false);
  return state;
}

/**
 * A fair first day: within SAFE_START tiles of home only ordinary shamblers (and crawlers).
 * Sprinters, stalkers, brutes and screamers wait further out; escalation brings them later.
 */
export const SAFE_START = 40;
const GENTLE = new Set(['SHAMBLER', 'CRAWLER']);

function gentleStart(state: GameState, spawn: Vec3): void {
  const near = (x: number, y: number): boolean => Math.hypot(x - spawn.x, y - spawn.y) < SAFE_START;
  for (const z of state.zombies) {
    if (GENTLE.has(z.type) || !near(z.actor.pos.x, z.actor.pos.y)) continue;
    z.type = 'SHAMBLER';
    z.hp = z.maxHp = ZOMBIES.SHAMBLER.hp;
    z.actor.radius = ZOMBIES.SHAMBLER.radius;
  }
  for (const f of Object.values(state.stream?.frozen ?? {})) for (const z of f.zombies) if (!GENTLE.has(z.type) && near(z.x, z.y)) { z.type = 'SHAMBLER'; z.hp = ZOMBIES.SHAMBLER.hp; }
}

/** Day one needs a way to board up: the home always has a hammer, nails and a few planks put away. */
export const HOME_TOOLKIT = [{ itemId: 'Hammer', count: 1 }, { itemId: 'Nails', count: 8 }, { itemId: 'WoodenPlank', count: 4 }];

function stockHomeToolkit(state: GameState, homeId: number): void {
  if (!homeId) return;
  const c = state.containers.filter((it) => state.world.get('buildingId', it.x, it.y, it.z) === homeId && !/fridge|freezer|oven|stove/i.test(it.name)).sort((a, b) => a.id - b.id)[0];
  if (c) for (const it of HOME_TOOLKIT) addItem(c.items, it.itemId, it.count);
}

function homeSpawn(state: GameState, rooms: { x0: number; y0: number; x1: number; y1: number }[], hx: number, hy: number): Vec3 {
  const w = state.world;
  for (const r of rooms) {
    for (let y = r.y0; y < r.y1; y++) {
      for (let x = r.x0; x < r.x1; x++) {
        if (tileWalkable(w, x, y, 0) && !w.has(x, y, 0, TileFlags.STAIRS_UP | TileFlags.STAIRS_DOWN)) return { x: x + 0.5, y: y + 0.5, z: 0 };
      }
    }
  }
  return { x: hx * 96 + 46.5, y: hy * 96 + 46.5, z: 0 };
}

const RADIO_PLACES = ['POLICE_STATION', 'GAS_STATION', 'GROCERY', 'DINER', 'FIRE_STATION', 'CLINIC', 'HARDWARE_STORE'];

/** Campaign: tuck the emergency radio into a container of a nearby building (never the home). */
function hideRadio(res: SectorResult, spawn: Vec3): { x: number; y: number } | null {
  const candidates = res.buildings.filter((b) => b !== res.home)
    .map((b) => ({ b, d: Math.hypot((b.rect.x0 + b.rect.x1) / 2 - spawn.x, (b.rect.y0 + b.rect.y1) / 2 - spawn.y), civic: RADIO_PLACES.includes(b.kind) }))
    .sort((p, q) => (p.civic === q.civic ? p.d - q.d : p.civic ? -1 : 1));
  for (const { b } of candidates) {
    const c = res.containers.find((it) => it.x >= b.rect.x0 && it.x < b.rect.x1 && it.y >= b.rect.y0 && it.y < b.rect.y1);
    if (!c) continue;
    addItem(c.loot, 'EmergencyRadio', 1);
    return { x: (b.rect.x0 + b.rect.x1) / 2, y: (b.rect.y0 + b.rect.y1) / 2 };
  }
  return null;
}
