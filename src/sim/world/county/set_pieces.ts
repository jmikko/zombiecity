import { Rng, hashSeed } from '../../../core/rng';
import { FloorMat } from '../../../data/materials';
import { L } from '../../../data/rooms_registry';
import type { LootTable } from '../../../data/buildings_registry';
import { TileFlags } from '../../../core/types';
import { EDGE_MASKS, edgeStructure } from '../tile_flags';
import { SECTOR_SIZE } from './county_plan';
import { ROAD_A, ROAD_B, setFloor, type SectorCtx } from './sector_common';
import { prop, tileInBuilding } from './sector_props';

/**
 * Hand-made scenes scattered through the county, each a small story with a
 * reward: an abandoned quarantine checkpoint across a county road (sandbags,
 * a cruiser, a med tent, dead soldiers), a military crash site burnt into a
 * field (wrecks and supply crates), and a family's last stand — a house with
 * every window boarded, the family still inside, a diary and their supplies.
 * Uses its own seeded RNG so the rest of the sector is generated unchanged.
 */

export type SetPiece = 'CHECKPOINT' | 'CRASH_SITE' | 'LAST_STAND';
export const SET_PIECE_CHANCE = 0.22;

const MED_TENT: LootTable = { rolls: [2, 3], entries: [L('Bandage', 3, 2, 4), L('Disinfectant', 2), L('Painkillers', 1.5), L('Antibiotics', 0.8), L('SutureNeedle', 0.8), L('WaterBottle', 2)] };
const MIL_CRATE: LootTable = { rolls: [2, 3], entries: [L('MRE', 3, 1, 3), L('RifleAmmo', 2, 6, 14), L('Ammo9mm', 2, 8, 16), L('Bandage', 1.5, 1, 3), L('MilitaryHelmet', 0.5), L('CamoJacket', 0.6), L('CombatBoots', 0.6)] };
const FAMILY: LootTable = { rolls: [2, 3], entries: [L('CannedBeans', 3, 2, 4), L('CannedSoup', 2, 1, 3), L('WaterBottle', 3, 2, 4), L('Bandage', 1.5, 1, 3), L('Battery', 1, 1, 2), L('Shotgun', 0.25), L('ShotgunShells', 0.8, 3, 8)] };

/** Which scene (if any) a sector gets; deterministic per seed and sector. */
export function setPieceFor(ctx: SectorCtx, rng: Rng): SetPiece | null {
  if (ctx.wantHome || !rng.chance(SET_PIECE_CHANCE)) return null;
  const k = ctx.sp.kind;
  const road = ctx.sp.roads.N || ctx.sp.roads.S || ctx.sp.roads.E || ctx.sp.roads.W;
  if (k === 'TOWN' || k === 'SUBURB' || k === 'VILLAGE') return 'LAST_STAND';
  if (k === 'FARM' || k === 'FIELDS' || k === 'FOREST') return road && rng.chance(0.5) ? 'CHECKPOINT' : 'CRASH_SITE';
  if (k === 'TRUCK_STOP' && road) return 'CHECKPOINT';
  return null;
}

export function addSetPiece(base: SectorCtx): SetPiece | null {
  const rng = new Rng(hashSeed(`setpiece:${base.plan.seed}:${base.sp.sx}:${base.sp.sy}`));
  const ctx: SectorCtx = { ...base, rng };
  const kind = setPieceFor(ctx, rng);
  const ok = kind === 'CHECKPOINT' ? checkpoint(ctx) : kind === 'CRASH_SITE' ? crashSite(ctx) : kind === 'LAST_STAND' ? lastStand(ctx) : false;
  return ok ? kind : null;
}

const zombie = (ctx: SectorCtx, x: number, y: number, type: string, dormant = false): void => {
  ctx.zombieSpawns.push({ x: x + 0.5, y: y + 0.5, z: 0, type, dormant });
};

/** Lootable prop with a guaranteed extra item (story notes, dog tags). */
function stocked(ctx: SectorCtx, key: string, x: number, y: number, loot: LootTable, extra?: { itemId: string; count: number }): boolean {
  if (!prop(ctx, key, x, y, loot)) return false;
  const c = ctx.containers[ctx.containers.length - 1];
  if (extra && c && c.x === x && c.y === y) c.loot.push({ ...extra });
  return true;
}

/** Sandbag line across a county road with a gap to drive through, a cruiser, a med tent and crates. */
function checkpoint(ctx: SectorCtx): boolean {
  const r = ctx.sp.roads;
  const horizontal = r.E || r.W;
  const along = ctx.rng.chance(0.5) ? ctx.rng.int(14, 30) : ctx.rng.int(66, 82);
  // (a, b): a = along the road, b = across it; map to world tiles.
  const at = (a: number, b: number): [number, number] => horizontal ? [ctx.ox + a, ctx.oy + b] : [ctx.ox + b, ctx.oy + a];
  let placed = 0;
  for (let b = ROAD_A - 1; b <= ROAD_B; b++) {
    if (b >= ROAD_A + 2 && b <= ROAD_B - 3) continue;   // a three-lane gap through the middle
    if (prop(ctx, 'SANDBAGS', ...at(along, b))) placed++;
  }
  if (placed < 3) return false;
  prop(ctx, ctx.rng.chance(0.5) ? 'CAR_POLICE' : 'BURNT_CAR_POLICE', ...at(along - 3, ROAD_A + 1));
  stocked(ctx, 'TENT', ...at(along + 2, ROAD_B + 2), MED_TENT, { itemId: 'LastMessage', count: 1 });
  stocked(ctx, 'CRATE', ...at(along + 1, ROAD_A - 2), MIL_CRATE, { itemId: 'DogTags', count: 1 });
  stocked(ctx, 'CRATE', ...at(along + 3, ROAD_A - 2), MIL_CRATE);
  for (let i = ctx.rng.int(3, 5); i > 0; i--) zombie(ctx, ...at(along + ctx.rng.int(-6, 6), ctx.rng.int(ROAD_A - 3, ROAD_B + 3)), ctx.rng.chance(0.7) ? 'SOLDIER' : 'SHAMBLER');
  return true;
}

const NATURAL: ReadonlySet<number> = new Set([FloorMat.GRASS, FloorMat.DIRT, FloorMat.FOREST, FloorMat.FIELD, FloorMat.SAND]);

/** A burnt crater in open ground with wrecks, scattered supply crates and the dead crew. */
function crashSite(ctx: SectorCtx): boolean {
  const w = ctx.world;
  for (let tries = 0; tries < 20; tries++) {
    const lx = ctx.rng.int(14, SECTOR_SIZE - 14);
    const ly = ctx.rng.chance(0.5) ? ctx.rng.int(12, 34) : ctx.rng.int(62, SECTOR_SIZE - 12);
    const cx = ctx.ox + lx;
    const cy = ctx.oy + ly;
    if (!NATURAL.has(w.get('floorId', cx, cy, 0)) || w.has(cx, cy, 0, TileFlags.INTERIOR_TILE)) continue;
    for (let y = cy - 4; y <= cy + 4; y++) {
      for (let x = cx - 4; x <= cx + 4; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > 4.3 || !NATURAL.has(w.get('floorId', x, y, 0)) || w.has(x, y, 0, TileFlags.INTERIOR_TILE)) continue;
        if (d < 3.2 || ctx.rng.chance(0.5)) setFloor(w, x, y, FloorMat.SCORCHED);
      }
    }
    prop(ctx, 'BURNT_TRUCK', cx, cy);
    prop(ctx, ctx.rng.chance(0.5) ? 'BURNT_VAN' : 'BURNT_TREE', cx + 3, cy - 2);
    stocked(ctx, 'CRATE', cx - 2, cy + 2, MIL_CRATE, { itemId: 'DogTags', count: 1 });
    stocked(ctx, 'CRATE', cx + 2, cy + 3, MIL_CRATE);
    stocked(ctx, 'CRATE', cx - 3, cy - 2, MIL_CRATE, { itemId: 'LastMessage', count: 1 });
    for (let i = ctx.rng.int(3, 4); i > 0; i--) zombie(ctx, cx + ctx.rng.int(-5, 5), cy + ctx.rng.int(-5, 5), 'SOLDIER', ctx.rng.chance(0.4));
    return true;
  }
  return false;
}

/** A house boarded up from the inside: planks on every ground-floor window, the family still home. */
function lastStand(ctx: SectorCtx): boolean {
  const homes = ctx.buildings.filter((b) => b.kind === 'HOUSE' || b.kind === 'FARMHOUSE');
  if (homes.length === 0) return false;
  const b = ctx.rng.pick(homes);
  const w = ctx.world;
  let boarded = 0;
  for (let y = b.rect.y0; y <= b.rect.y1; y++) {
    for (let x = b.rect.x0; x <= b.rect.x1; x++) {
      for (const edge of ['N', 'W'] as const) {
        const s = edgeStructure(w, x, y, 0, edge);
        if (s !== 'WINDOW' && s !== 'DOOR') continue;
        w.set(edge === 'N' ? 'barricadeN' : 'barricadeW', x, y, 0, s === 'WINDOW' ? 50 : 25);
        w.clearFlags(x, y, 0, EDGE_MASKS[edge].open);
        boarded++;
      }
    }
  }
  if (boarded === 0) return false;
  for (let i = ctx.rng.int(2, 4); i > 0; i--) {
    const t = tileInBuilding(ctx, b, 0);
    if (t) ctx.zombieSpawns.push({ x: t.x, y: t.y, z: 0, type: 'SHAMBLER', dormant: true });
  }
  const inside = ctx.containers.filter((c) => c.x >= b.rect.x0 && c.x <= b.rect.x1 && c.y >= b.rect.y0 && c.y <= b.rect.y1);
  const top = inside.filter((c) => c.z > 0);
  const stash = (top.length > 0 ? top : inside).sort((p, q) => p.z - q.z || p.y - q.y || p.x - q.x);
  const c = stash[stash.length - 1];
  if (c) {
    c.loot.push({ itemId: 'Diary', count: 1 });
    for (const e of FAMILY.entries) if (ctx.rng.chance(Math.min(0.9, e.weight / 3))) c.loot.push({ itemId: e.itemId, count: ctx.rng.int(e.min, e.max) });
  }
  return true;
}
