import { TileFlags, type EdgeRef } from '../../../core/types';
import { FloorMat, WallMat } from '../../../data/materials';
import { L } from '../../../data/rooms_registry';
import { setOpening } from '../world_builder';
import { addBuilding, findSpot, lr, setFloor, sizeFor, type SectorCtx } from './sector_common';
import { driveway, facingRoad, prop } from './sector_props';

/**
 * Farm co-op: a big log-walled feed & seed store (shop floor, stockroom, farm
 * office) with a concrete loading dock on its east side — roll-up door, a
 * parked pickup, crates and hay — and two grain silos behind the dock.
 */

const OPEN = [FloorMat.GRASS, FloorMat.DIRT];
const PICKUP_LOOT = { rolls: [1, 2] as [number, number], entries: [L('SeedsPotato', 2, 1, 3), L('Twine', 2), L('Gasoline', 1.5), L('WateringCan', 0.6), L('CarKey', 0.8)] };
const DOCK_LOOT = { rolls: [0, 2] as [number, number], entries: [L('SeedsCarrot', 2, 1, 3), L('SeedsCabbage', 2, 1, 3), L('GarbageBag', 1), L('Twine', 1)] };
const DOCK = 3;

export function farmCoop(ctx: SectorCtx): boolean {
  const [w, h] = sizeFor(ctx, 'FARM_COOP');
  const spot = findSpot(ctx, w, h, lr(ctx, 8, 8, 82, 88), 6, OPEN, 300);
  if (!spot) return false;
  const p = addBuilding(ctx, 'FARM_COOP', spot, facingRoad(ctx, spot));
  driveway(ctx, p);
  const r = p.rect;
  const world = ctx.world;
  for (let y = r.y0 - 1; y < r.y1 + 1; y++) {
    for (let x = r.x1; x < r.x1 + DOCK; x++) if (!world.has(x, y, 0, TileFlags.BLOCKS_MOVEMENT | TileFlags.INTERIOR_TILE)) setFloor(world, x, y, FloorMat.CONCRETE);
  }
  const mid = Math.floor((r.y0 + r.y1) / 2);
  const bay: EdgeRef = { x: r.x1, y: mid, z: 0, edge: 'W' };
  if (!p.doors.some((d) => d.x === bay.x && d.y === bay.y && d.edge === 'W')) {
    setOpening(world, bay, 'DOOR', WallMat.LOG);
    p.doors.push(bay);
  }
  prop(ctx, 'TRUCK', r.x1 + 1, mid + 2, PICKUP_LOOT);
  prop(ctx, 'CRATE', r.x1 + 1, r.y0, DOCK_LOOT);
  prop(ctx, 'CRATE', r.x1 + 2, r.y0, DOCK_LOOT);
  prop(ctx, 'HAY_BALE', r.x1 + 1, r.y1 - 1);
  prop(ctx, 'SILO', r.x1 + DOCK + 1, r.y0 + 1);
  prop(ctx, 'SILO', r.x1 + DOCK + 1, r.y0 + 3);
  return true;
}
