import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState, PlayerState } from '../game_state';
import { TileFlags } from '../../core/types';
import { ITEMS } from '../../data/items_registry';
import { STRUCTURES, type StructureId } from '../../data/structures_registry';
import { furnitureDef } from '../../data/furniture_registry';
import { FloorMat } from '../../data/materials';
import { faceToward, viewLevel } from './actor';
import { countOf } from './inventory';
import { tileWalkable } from '../world/tile_flags';
import { canPlaceAt, placeCarried, startBuildCrate, CRATE_NAILS, CRATE_PLANKS, PLACE_REACH } from './carpentry';
import { canBuildStructure, startBuildStructure, structureShortfall } from './building';
import { buildCampfire, freeTile, placeGenerator } from './utilities';
import { placeWireNode, wirePlacementProblem } from './wiring';
import { startPlaceTrap } from './traps';
import { canTillAt, sowCrop, startTill, waterPlot, SEED_ITEM, type CropSeed } from './farming';

/**
 * Click-to-place for everything the player sets down or builds: the view shows a
 * ghost at the cursor, this module decides whether the spot works (and why not)
 * and starts the action on exactly that tile or edge. Facing no longer matters.
 */

export type PlaceWhat =
  | { kind: 'WIRE' } | { kind: 'SOLAR' } | { kind: 'GENERATOR' } | { kind: 'CRATE' } | { kind: 'CAMPFIRE' }
  | { kind: 'FURNITURE' } | { kind: 'TRAP'; itemId: string } | { kind: 'STRUCTURE'; id: StructureId }
  | { kind: 'TILL' } | { kind: 'SOW'; seed: CropSeed } | { kind: 'WATER' };

/** A tile, or with `edge` set the tile's north / west edge (walls, doors, windows, fences). */
export interface PlaceAt { x: number; y: number; z: number; edge?: 'N' | 'W' }

/** Inventory items that are used by placing them somewhere. */
export function placeWhatForItem(itemId: string): PlaceWhat | null {
  if (itemId === 'CopperWire') return { kind: 'WIRE' };
  if (itemId === 'SolarPanel') return { kind: 'SOLAR' };
  if (itemId === 'Generator') return { kind: 'GENERATOR' };
  if (itemId === 'Trowel') return { kind: 'TILL' };
  if (itemId === 'WateringCan') return { kind: 'WATER' };
  if (itemId.startsWith('Trap')) return { kind: 'TRAP', itemId };
  const seed = (Object.keys(SEED_ITEM) as CropSeed[]).find((k) => SEED_ITEM[k] === itemId);
  return seed ? { kind: 'SOW', seed } : null;
}

export function isEdgePlacement(w: PlaceWhat): boolean {
  return w.kind === 'STRUCTURE' && STRUCTURES[w.id]?.target === 'EDGE';
}

/** What is being placed, for the HUD. */
export function placeLabel(state: GameState, w: PlaceWhat): string {
  switch (w.kind) {
    case 'WIRE': return 'Copper wire node';
    case 'SOLAR': return 'Solar panel';
    case 'GENERATOR': return 'Generator';
    case 'CRATE': return 'Wooden crate';
    case 'CAMPFIRE': return 'Campfire';
    case 'FURNITURE': return furnitureDef(state.player.carrying?.furnitureId ?? 0)?.name ?? 'Furniture';
    case 'TRAP': return ITEMS.get(w.itemId)?.name ?? 'Trap';
    case 'STRUCTURE': return STRUCTURES[w.id]?.name ?? 'Structure';
    case 'TILL': return 'Till soil';
    case 'SOW': return `Sow ${w.seed.toLowerCase()}`;
    case 'WATER': return 'Water crops';
  }
}

/** Missing tools or materials (null = the player can still place this somewhere). */
export function placeShortfall(p: PlayerState, w: PlaceWhat): string | null {
  const has = (id: string, n = 1): boolean => countOf(p.inventory.items, id) >= n;
  switch (w.kind) {
    case 'WIRE': return has('CopperWire') ? null : 'no Copper Wire left';
    case 'SOLAR': return has('SolarPanel') ? null : 'no Solar Panel left';
    case 'GENERATOR': return has('Generator') ? null : 'no Generator to set down';
    case 'CRATE': return has('Hammer') && has('WoodenPlank', CRATE_PLANKS) && has('Nails', CRATE_NAILS) ? null : `needs a Hammer, ${CRATE_PLANKS} planks and ${CRATE_NAILS} nails`;
    case 'CAMPFIRE': return has('Lighter') && has('WoodenPlank', 2) ? null : 'needs a Lighter and 2 planks';
    case 'FURNITURE': return p.carrying ? null : 'not carrying anything';
    case 'TRAP': return has(w.itemId) ? null : `no ${ITEMS.get(w.itemId)?.name ?? 'trap'} left`;
    case 'STRUCTURE': return structureShortfall(p, w.id);
    case 'TILL': return has('Trowel') || has('Shovel') ? null : 'needs a Trowel or Shovel';
    case 'SOW': return has(SEED_ITEM[w.seed]) ? null : `no ${w.seed.toLowerCase()} seeds left`;
    case 'WATER': return has('WateringCan') || has('WaterBottle') ? null : 'needs a Watering Can or Water Bottle';
  }
}

/** Snap a cursor world position to the target for `w`: its tile, or the nearest tile edge. */
export function placeTargetAt(w: PlaceWhat, fx: number, fy: number, z: number): PlaceAt {
  const x = Math.floor(fx);
  const y = Math.floor(fy);
  if (!isEdgePlacement(w)) return { x, y, z };
  const d = { N: fy - y, S: y + 1 - fy, W: fx - x, E: x + 1 - fx };
  const side = (Object.keys(d) as (keyof typeof d)[]).reduce((a, b) => (d[b] < d[a] ? b : a));
  if (side === 'N') return { x, y, z, edge: 'N' };
  if (side === 'S') return { x, y: y + 1, z, edge: 'N' };
  if (side === 'W') return { x, y, z, edge: 'W' };
  return { x: x + 1, y, z, edge: 'W' };
}

/** Centre of the target in world tiles (an edge's midpoint for edges). */
export function placeCentre(at: PlaceAt): { x: number; y: number } {
  if (at.edge === 'N') return { x: at.x + 0.5, y: at.y };
  if (at.edge === 'W') return { x: at.x, y: at.y + 0.5 };
  return { x: at.x + 0.5, y: at.y + 0.5 };
}

const crops = (s: GameState, at: PlaceAt): boolean => (s.crops ?? []).some((c) => c.x === at.x && c.y === at.y && c.z === at.z);

/** Why `w` cannot go at `at` right now (null = it can). */
export function placementProblem(state: GameState, p: PlayerState, w: PlaceWhat, at: PlaceAt): string | null {
  if (p.action) return 'finish what you are doing first';
  const short = placeShortfall(p, w);
  if (short) return short;
  const a = p.actor;
  const c = placeCentre(at);
  if (at.z !== viewLevel(a) || Math.hypot(c.x - a.pos.x, c.y - a.pos.y) > PLACE_REACH) return 'too far away';
  if (!state.world.inBounds(at.x, at.y, at.z)) return 'nothing to build on';
  switch (w.kind) {
    case 'WIRE': case 'SOLAR': return wirePlacementProblem(state, at);
    case 'GENERATOR': return freeTile(state, at.x, at.y, at.z) ? null : 'no free floor there';
    case 'CAMPFIRE':
      if (at.z !== 0 || state.world.has(at.x, at.y, 0, TileFlags.INTERIOR_TILE)) return 'campfires go outdoors';
      return freeTile(state, at.x, at.y, 0) ? null : 'no free ground there';
    case 'CRATE': case 'FURNITURE': return canPlaceAt(state, at) ? null : 'no free floor there';
    case 'TRAP':
      if (!tileWalkable(state.world, at.x, at.y, at.z)) return 'no free floor there';
      return (state.traps ?? []).some((t) => t.x === at.x && t.y === at.y && t.z === at.z) ? 'a trap is already there' : null;
    case 'STRUCTURE': {
      const r = canBuildStructure(state, p, w.id, at.edge ? { edge: { x: at.x, y: at.y, z: at.z, edge: at.edge } } : { tile: at });
      return r.ok ? null : (r.reason ?? 'cannot build there').replace(/\.$/, '');
    }
    case 'TILL':
      if (crops(state, at) || state.world.get('floorId', at.x, at.y, at.z) === FloorMat.PLOWED) return 'already tilled';
      return canTillAt(state, at) ? null : 'only grass or dirt can be tilled';
    case 'SOW':
      if (state.world.get('floorId', at.x, at.y, at.z) !== FloorMat.PLOWED) return 'seeds need tilled soil';
      return crops(state, at) ? 'something is already growing there' : null;
    case 'WATER': return crops(state, at) ? null : 'no crop there';
  }
}

/** Place / build `w` at `at` (the PLACE command). Explains in a message when it cannot. */
export function applyPlacement(ctx: SimContext, p: PlayerState, w: PlaceWhat, at: PlaceAt): boolean {
  const problem = placementProblem(ctx.state, p, w, at);
  if (problem) {
    message(ctx, `${placeLabel(ctx.state, w)}: ${problem}.`, 'warn');
    return false;
  }
  const c = placeCentre(at);
  faceToward(p.actor, c.x, c.y);
  const tile = { x: at.x, y: at.y, z: at.z };
  switch (w.kind) {
    case 'WIRE': return placeWireNode(ctx, p, false, tile);
    case 'SOLAR': return placeWireNode(ctx, p, true, tile);
    case 'GENERATOR': return placeGenerator(ctx, p, tile);
    case 'CAMPFIRE': return buildCampfire(ctx, p, tile);
    case 'CRATE': return startBuildCrate(ctx, p, tile);
    case 'FURNITURE': return placeCarried(ctx, p, tile);
    case 'TRAP': return startPlaceTrap(ctx, p, 'SPIKES', w.itemId, tile);
    case 'STRUCTURE': return startBuildStructure(ctx, p, w.id, at.edge ? { edge: { ...tile, edge: at.edge } } : { tile });
    case 'TILL': return startTill(ctx, p, tile);
    case 'SOW': return sowCrop(ctx, p, w.seed, tile);
    case 'WATER': return waterPlot(ctx, p, tile);
  }
}
