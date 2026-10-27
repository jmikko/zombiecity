import type { Vec3 } from '../../core/types';
import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, PlayerState } from '../game_state';
import { allocId } from '../game_state';
import { countOf, removeItem, addItem } from './inventory';
import { startAction } from './actions';
import { skillLevel, grantXp } from './skills_tracker';
import { XP_AWARDS } from '../../data/skills_registry';
import { FloorMat } from '../../data/materials';
import { seasonFromDay, cropGrowthSeasonMultiplier } from '../world/seasons';
import { outdoorTemperature } from '../world/environment';
import { getTimeOfDay } from '../../core/clock';

export type CropSeed = 'Carrot' | 'Potato' | 'Cabbage' | 'Tomato';

export interface CropPlot {
  id: number;
  x: number;
  y: number;
  z: number;
  seed: CropSeed;
  stage: number;    // 0: Seed, 1: Sprout, 2: Growing, 3: Flowering, 4: Ripe
  progress: number; // 0..1 in current stage
  water: number;    // 0..100
  dryTimer: number; // game seconds water has been 0
  dead: boolean;
}

export const CROP_DAYS: Record<CropSeed, number> = {
  Carrot: 7,
  Potato: 10,
  Cabbage: 8,
  Tomato: 12,
};

export const SEED_ITEM: Record<CropSeed, string> = {
  Carrot: 'SeedsCarrot',
  Potato: 'SeedsPotato',
  Cabbage: 'SeedsCabbage',
  Tomato: 'SeedsTomato',
};

export const PRODUCE_ITEM: Record<CropSeed, string> = {
  Carrot: 'Carrot',
  Potato: 'Potato',
  Cabbage: 'Cabbage',
  Tomato: 'Tomato',
};

export const TILL_TIME = 4.0; // sim seconds

export function canTillAt(state: GameState, tile: Vec3): boolean {
  if (!state.world.inBounds(tile.x, tile.y, tile.z)) return false;
  const mat = state.world.get('floorId', tile.x, tile.y, tile.z);
  return mat === FloorMat.GRASS || mat === FloorMat.DIRT;
}

export function startTill(ctx: SimContext, p: PlayerState, tile: Vec3): boolean {
  const hasTool = countOf(p.inventory.items, 'Trowel') > 0 || countOf(p.inventory.items, 'Shovel') > 0;
  if (!hasTool) {
    message(ctx, 'You need a Garden Trowel to till the soil.', 'warn');
    return false;
  }
  if (!canTillAt(ctx.state, tile)) {
    message(ctx, 'Only grass or dirt can be tilled.', 'warn');
    return false;
  }

  const time = TILL_TIME * (1 - 0.05 * skillLevel(p.skills, 'Farming'));
  startAction(p, {
    kind: 'BUILD',
    duration: Math.max(1.0, time),
    tile,
    itemId: 'Trowel',
  });
  message(ctx, 'Tilling soil…');
  return true;
}

export function finishTill(ctx: SimContext, p: PlayerState, tile: Vec3): void {
  if (!canTillAt(ctx.state, tile)) return;
  ctx.state.world.set('floorId', tile.x, tile.y, tile.z, FloorMat.PLOWED);
  ctx.bus.emit('FURNITURE_CHANGED', { ...tile, kind: 'BUILT' });
  grantXp(p.skills, 'Farming', 5);
  message(ctx, 'Tilled the ground into a fertile plot.', 'good');
}

export function sowCrop(ctx: SimContext, p: PlayerState, seed: CropSeed, tile: Vec3): boolean {
  const seedItem = SEED_ITEM[seed];
  if (countOf(p.inventory.items, seedItem) < 1) {
    message(ctx, `You have no ${seedItem}.`, 'warn');
    return false;
  }
  const mat = ctx.state.world.get('floorId', tile.x, tile.y, tile.z);
  if (mat !== FloorMat.PLOWED) {
    message(ctx, 'You can only sow seeds in tilled soil.', 'warn');
    return false;
  }

  ctx.state.crops ??= [];
  if (ctx.state.crops.some((c) => c.x === tile.x && c.y === tile.y && c.z === tile.z)) {
    message(ctx, 'There is already a crop planted here.', 'warn');
    return false;
  }

  removeItem(p.inventory.items, seedItem, 1);
  const plot: CropPlot = {
    id: allocId(ctx.state),
    x: tile.x,
    y: tile.y,
    z: tile.z,
    seed,
    stage: 0,
    progress: 0,
    water: 30,
    dryTimer: 0,
    dead: false,
  };
  ctx.state.crops.push(plot);
  grantXp(p.skills, 'Farming', 5);
  message(ctx, `Sowed ${seed} seeds.`, 'good');
  return true;
}

export function waterPlot(ctx: SimContext, p: PlayerState, tile: Vec3): boolean {
  if (countOf(p.inventory.items, 'WateringCan') < 1 && countOf(p.inventory.items, 'WaterBottle') < 1) {
    message(ctx, 'You need a Watering Can or Water Bottle to water crops.', 'warn');
    return false;
  }
  ctx.state.crops ??= [];
  const plot = ctx.state.crops.find((c) => c.x === tile.x && c.y === tile.y && c.z === tile.z);
  if (!plot) {
    message(ctx, 'No crops here to water.', 'warn');
    return false;
  }

  if (countOf(p.inventory.items, 'WateringCan') < 1) {
    removeItem(p.inventory.items, 'WaterBottle', 1);
    addItem(p.inventory.items, 'EmptyBottle', 1);
  }
  plot.water = Math.min(100, plot.water + 50);
  plot.dryTimer = 0;
  grantXp(p.skills, 'Farming', 2);
  message(ctx, `Watered the ${plot.seed} plot.`, 'good');
  return true;
}

export function harvestPlot(ctx: SimContext, p: PlayerState, tile: Vec3): boolean {
  ctx.state.crops ??= [];
  const idx = ctx.state.crops.findIndex((c) => c.x === tile.x && c.y === tile.y && c.z === tile.z);
  if (idx < 0) return false;
  const plot = ctx.state.crops[idx]!;

  if (plot.dead) {
    ctx.state.crops.splice(idx, 1);
    message(ctx, 'Cleared dead withered crop.', 'info');
    return true;
  }

  if (plot.stage < 4) {
    message(ctx, `The ${plot.seed} is not ripe yet (stage ${plot.stage + 1}/5).`, 'warn');
    return false;
  }

  const fLevel = skillLevel(p.skills, 'Farming');
  const baseYield = 3;
  const extra = Math.floor(baseYield * fLevel * 0.05);
  const total = baseYield + extra;
  addItem(p.inventory.items, PRODUCE_ITEM[plot.seed], total);

  ctx.state.crops.splice(idx, 1);
  grantXp(p.skills, 'Farming', XP_AWARDS.FARM_HARVEST);
  message(ctx, `Harvested ${total} fresh ${PRODUCE_ITEM[plot.seed]}s!`, 'good');
  return true;
}

export function updateCrops(ctx: SimContext, dtGame: number): void {
  const s = ctx.state;
  if (!s.crops || s.crops.length === 0) return;

  const season = seasonFromDay(getTimeOfDay(s.clock).day);
  const seasonMult = cropGrowthSeasonMultiplier(season);
  const temp = outdoorTemperature(s.env, s.clock);
  const rain = s.env.weather.rain;
  const fLevel = skillLevel(s.player.skills, 'Farming');
  const skillMult = 1 + 0.03 * fLevel;

  for (const c of s.crops) {
    if (c.dead) continue;

    // Frost kills crops below 2 °C
    if (s.env.living && temp < 2) {
      c.dryTimer += dtGame;
      if (c.dryTimer > 3600 * 6) { // 6 hours of frost kills it
        c.dead = true;
        continue;
      }
    }

    // Water consumption: 25 water per 24 game hours
    const waterDrain = (25 / 86400) * dtGame;
    c.water = Math.max(0, c.water - waterDrain);

    // Rain fills plot
    if (rain > 0.1) {
      c.water = Math.min(100, c.water + (rain * 40 / 3600) * dtGame);
    }

    if (c.water <= 0) {
      c.dryTimer += dtGame;
      if (c.dryTimer >= 86400) {
        c.dead = true;
        continue;
      }
    } else {
      c.dryTimer = Math.max(0, c.dryTimer - dtGame * 2);
    }

    // Growth progression
    if (c.stage < 4 && c.water > 0 && seasonMult > 0) {
      const totalSec = CROP_DAYS[c.seed] * 86400;
      const stageSec = totalSec / 4;
      c.progress += (dtGame / stageSec) * seasonMult * skillMult;
      if (c.progress >= 1.0) {
        c.stage++;
        c.progress = 0;
      }
    }
  }
}

const STAGE_NAMES = ['just sown', 'sprouting', 'growing', 'flowering', 'ripe'];

/** Game days until a living crop ripens at today's pace (season and Farming skill); null in winter. */
export function cropDaysLeft(state: GameState, c: CropPlot): number | null {
  const pace = cropGrowthSeasonMultiplier(seasonFromDay(getTimeOfDay(state.clock).day)) * (1 + 0.03 * skillLevel(state.player.skills, 'Farming'));
  if (pace <= 0) return null;
  return Math.max(0, (4 - c.stage - c.progress) * (CROP_DAYS[c.seed] / 4)) / pace;
}

const canWater = (p: PlayerState): boolean => countOf(p.inventory.items, 'WateringCan') > 0 || countOf(p.inventory.items, 'WaterBottle') > 0;

/** What a crop needs and how it is doing, for the F prompt. */
export function cropLabel(state: GameState, p: PlayerState, c: CropPlot): string {
  const name = c.seed.toLowerCase();
  if (c.dead) return `Clear the dead ${name} plant`;
  if (c.stage >= 4) return `Harvest the ripe ${name}s`;
  const days = cropDaysLeft(state, c);
  const status = `${STAGE_NAMES[c.stage]}, ${days === null ? 'not growing in winter' : `ripe in about ${Math.max(1, Math.ceil(days))} day${Math.ceil(days) > 1 ? 's' : ''}`}, water ${Math.round(c.water)}%`;
  if (c.water < 70 && canWater(p)) return `Water the ${name} plant (${status})`;
  return `${c.seed} plant (${status}${c.water < 30 ? ': needs water soon' : ''})`;
}

/** F on a crop: harvest when ripe, clear when dead, water when dry, otherwise report how it is doing. */
export function useCrop(ctx: SimContext, p: PlayerState, c: CropPlot): void {
  const t = { x: c.x, y: c.y, z: c.z };
  if (c.dead || c.stage >= 4) { harvestPlot(ctx, p, t); return; }
  if (c.water < 70 && canWater(p)) { waterPlot(ctx, p, t); return; }
  message(ctx, `${cropLabel(ctx.state, p, c)}. Keep its water above 0: rain helps, a Watering Can or a Water Bottle adds 50%.`, 'info');
}

/** The first seed packet the player carries, if any. */
export function carriedSeed(p: PlayerState): CropSeed | null {
  return (Object.keys(SEED_ITEM) as CropSeed[]).find((k) => countOf(p.inventory.items, SEED_ITEM[k]) > 0) ?? null;
}

