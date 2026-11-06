import type { Vec3 } from '../core/types';
import { TileFlags } from '../core/types';
import type { GameState, Human, NpcArchetype, NpcState, PlayerState, ZombieState } from './game_state';
import { allocId, createCombatState } from './game_state';
import { createActor, viewLevel } from './entities/actor';
import { normalize } from '../core/vec';
import { createBody } from './entities/body_health';
import { createVitals } from './entities/survival_vitals';
import { createInventory, addItem, type ItemStack } from './entities/inventory';
import { createSkills, traitBonus } from './entities/skills_tracker';
import { occupationById, hasCarTrait } from '../data/skills_registry';
import { ZOMBIES, type ZombieType } from '../data/zombies_registry';
import { ITEMS } from '../data/items_registry';
import { createZombieAI } from './ai/zombie_fsm';
import { dress } from './entities/wearables';
import { createVehicle, vehicleNear, type VehicleState } from './entities/vehicle';
import type { VehicleType } from '../data/vehicles_registry';
import { FloorMat } from '../data/materials';
import { tileWalkable } from './world/tile_flags';
import { lineWalkable } from './world/raycast';

/** Factories for every entity kind. */

export function spawnZombie(state: GameState, type: ZombieType, pos: Vec3, dormant: boolean): ZombieState {
  const def = ZOMBIES[type];
  const actor = createActor(allocId(state), 'ZOMBIE', pos, def.radius);
  const ang = state.rng.range(0, Math.PI * 2);
  actor.facing = { x: Math.cos(ang), y: Math.sin(ang) };
  if (def.permanentlyProne) actor.stance = 'PRONE';
  const ai = createZombieAI(dormant);
  ai.timer = state.rng.range(2, 12);
  ai.lastPos = { x: pos.x, y: pos.y };
  ai.senseTimer = state.rng.range(0, 0.2);
  const z: ZombieState = {
    actor, type, hp: def.hp, maxHp: def.hp, ai,
    attackCooldown: 0, attackWindup: 0, shoveHits: 0, shoveDecay: 0, corpseAge: 0, burnTimer: 0,
  };
  state.zombies.push(z);
  return z;
}

function firstWeapon(items: readonly ItemStack[]): string | null {
  const firearm = items.find((s) => ITEMS.get(s.itemId)?.weapon?.kind === 'FIREARM');
  if (firearm) return firearm.itemId;
  const melee = items.find((s) => ITEMS.get(s.itemId)?.weapon);
  return melee ? melee.itemId : null;
}

export function createHuman(state: GameState, pos: Vec3, name: string, kind: 'PLAYER' | 'NPC', items: ItemStack[]): Human {
  const inventory = createInventory();
  for (const s of items) addItem(inventory.items, s.itemId, s.count);
  const equipped = firstWeapon(inventory.items);
  const h: Human = {
    actor: createActor(allocId(state), kind, pos),
    name,
    body: createBody(),
    vitals: createVitals(),
    inventory,
    equipped,
    loadedAmmo: 0,
    action: null,
    combat: createCombatState(),
    stepAccum: 0,
    worn: {},
    inVehicleId: null,
  };
  // Firearms start loaded from carried ammunition.
  const ammo = equipped ? ITEMS.get(equipped)?.weapon : undefined;
  if (ammo?.ammoItem && ammo.magazine) {
    const s = inventory.items.find((it) => it.itemId === ammo.ammoItem);
    const n = Math.min(ammo.magazine, s?.count ?? 0);
    if (s && n > 0) { s.count -= n; h.loadedAmmo = n; }
    inventory.items = inventory.items.filter((it) => it.count > 0);
  }
  return h;
}

export function findVehicleSpawnPos(state: GameState, nearPos: Vec3): Vec3 {
  const w = state.world;
  let bestPos: Vec3 | null = null;
  let bestScore = -Infinity;
  const cx = Math.floor(nearPos.x);
  const cy = Math.floor(nearPos.y);

  for (let r = 2; r <= 24; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (!w.inBounds(tx, ty, 0)) continue;
        if (w.has(tx, ty, 0, TileFlags.INTERIOR_TILE)) continue;
        if (!tileWalkable(w, tx, ty, 0)) continue;
        if (w.has(tx, ty, 0, TileFlags.BLOCKS_MOVEMENT)) continue;
        if (vehicleNear(state, tx + 0.5, ty + 0.5, 0, 2.5)) continue;

        const fl = w.get('floorId', tx, ty, 0);
        let score = 20 - r;
        if (fl === FloorMat.ASPHALT || fl === FloorMat.ROAD_LINE) score += 100;
        else if (fl === FloorMat.GRAVEL || fl === FloorMat.CONCRETE) score += 70;
        else if (fl === FloorMat.SIDEWALK) score += 40;
        else if (fl === FloorMat.GRASS) score += 20;

        if (score > bestScore) {
          bestScore = score;
          bestPos = { x: tx + 0.5, y: ty + 0.5, z: 0 };
          if (score >= 100 && r <= 10) return bestPos;
        }
      }
    }
  }
  return bestPos ?? { x: nearPos.x + 2, y: nearPos.y, z: 0 };
}

export function spawnStartingVehicle(state: GameState, nearPos: Vec3, occupationId = 'unemployed'): VehicleState {
  const type: VehicleType = occupationId === 'police' ? 'POLICE_CRUISER' : 'SEDAN';
  const spawnPos = findVehicleSpawnPos(state, nearPos);
  const v = createVehicle(state, type, spawnPos, false, 0.75);
  const w = state.world;
  const tx = Math.floor(spawnPos.x);
  const ty = Math.floor(spawnPos.y);
  const fl = w.get('floorId', tx, ty, 0);
  if (fl === FloorMat.ASPHALT || fl === FloorMat.ROAD_LINE) {
    const isRoad = (x: number, y: number): boolean => {
      const f = w.get('floorId', x, y, 0);
      return f === FloorMat.ASPHALT || f === FloorMat.ROAD_LINE;
    };
    if (isRoad(tx, ty - 1) && isRoad(tx, ty + 1) && !isRoad(tx - 1, ty)) {
      v.angle = Math.PI / 2;
    } else {
      v.angle = 0;
    }
  }
  return v;
}

export function createPlayer(state: GameState, pos: Vec3, occupationId: string, traits: string[]): PlayerState {
  const occ = occupationById(occupationId);
  const kit = [{ itemId: 'Chips', count: 1 }, { itemId: 'Flashlight', count: 1 }, ...occ.startItems];
  if (hasCarTrait(traits)) {
    kit.push({ itemId: 'CarKey', count: 1 });
  }
  const base = createHuman(state, pos, 'You', 'PLAYER', kit);
  const skills = createSkills(occ.id, traits);
  base.inventory.baseCarryWeight += traitBonus(skills, 'carryBonus');
  dress(base, ['Hoodie', 'Jeans', 'Sneakers']);
  if (hasCarTrait(traits)) {
    spawnStartingVehicle(state, pos, occ.id);
  }
  return { ...base, skills, sleeping: false, flashlightOn: false, flashlightCharge: 70, carrying: null };
}

const NPC_NAMES = ['Marla', 'Dex', 'Rosa', 'Abe', 'Tamsin', 'Hugo', 'Ines', 'Wade', 'Nell', 'Otis', 'Priya', 'Cole',
  'June', 'Silas', 'Wren', 'Boyd', 'Lena', 'Mack', 'Odette', 'Ray', 'Sage', 'Trent', 'Vera', 'Zeke'];

const NPC_KITS: Record<NpcArchetype, ItemStack[]> = {
  FRIENDLY_TRADER: [
    { itemId: 'KitchenKnife', count: 1 }, { itemId: 'Ammo9mm', count: 24 }, { itemId: 'Bandage', count: 4 },
    { itemId: 'Disinfectant', count: 1 }, { itemId: 'CannedBeans', count: 3 }, { itemId: 'WaterBottle', count: 3 },
    { itemId: 'Painkillers', count: 2 }, { itemId: 'Shotgun', count: 1 }, { itemId: 'ShotgunShells', count: 10 },
  ],
  CAUTIOUS_NEUTRAL: [
    { itemId: 'Crowbar', count: 1 }, { itemId: 'Bandage', count: 2 }, { itemId: 'Bread', count: 2 },
    { itemId: 'WoodenPlank', count: 3 }, { itemId: 'Nails', count: 10 },
  ],
  HOSTILE_RAIDER: [
    { itemId: 'Pistol9mm', count: 1 }, { itemId: 'Ammo9mm', count: 12 }, { itemId: 'BaseballBat', count: 1 },
    { itemId: 'Bandage', count: 1 }, { itemId: 'Chips', count: 2 },
  ],
};

const NPC_CLOTHES: Record<NpcArchetype, string[]> = {
  FRIENDLY_TRADER: ['Jeans', 'WorkBoots', 'Scarf', 'HikingBag'],
  CAUTIOUS_NEUTRAL: ['Hoodie', 'CargoPants', 'Sneakers'],
  HOSTILE_RAIDER: ['LeatherJacket', 'Jeans', 'WorkBoots', 'LeatherGloves'],
};

export function createNpc(state: GameState, pos: Vec3, archetype: NpcArchetype): NpcState {
  const name = `${NPC_NAMES[state.nextId % NPC_NAMES.length]} (${archetype === 'FRIENDLY_TRADER' ? 'Trader' : archetype === 'HOSTILE_RAIDER' ? 'Raider' : 'Survivor'})`;
  const kit = NPC_KITS[archetype];
  const fightKit = archetype === 'FRIENDLY_TRADER' ? kit.filter((s) => ITEMS.get(s.itemId)?.weapon?.kind !== 'FIREARM') : kit;
  const base = createHuman(state, pos, name, 'NPC', fightKit);
  if (fightKit !== kit) for (const s of kit) if (!fightKit.includes(s)) addItem(base.inventory.items, s.itemId, s.count);
  base.inventory.baseCarryWeight = 40;
  dress(base, NPC_CLOTHES[archetype]);
  const npc: NpcState = {
    ...base,
    archetype,
    brain: { mode: 'GUARD', timer: 0, targetId: -1, path: [], pathIdx: 0, repathTimer: 0, goal: null, fleeDir: { x: 1, y: 0 } },
    home: { ...pos },
    hostile: archetype === 'HOSTILE_RAIDER',
    companion: false,
    order: 'FOLLOW',
    groupId: 0,
    alert: null,
  };
  state.npcs.push(npc);
  return npc;
}

/** Nearest walkable tile (centre) about `ahead` tiles in front of the player, never the player's own tile. */
export function freeTileAhead(state: GameState, ahead = 2): Vec3 | null {
  const a = state.player.actor;
  const z = viewLevel(a);
  const fx = Math.round(a.pos.x + a.facing.x * ahead - 0.5);
  const fy = Math.round(a.pos.y + a.facing.y * ahead - 0.5);
  // Prefer a tile you can walk straight to (not one behind the wall you are facing).
  let fallback: Vec3 | null = null;
  for (let r = 0; r <= 4; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = fx + dx;
        const y = fy + dy;
        if (x === Math.floor(a.pos.x) && y === Math.floor(a.pos.y)) continue;
        if (!tileWalkable(state.world, x, y, z)) continue;
        const at = { x: x + 0.5, y: y + 0.5, z };
        if (lineWalkable(state.world, a.pos.x, a.pos.y, at.x, at.y, z)) return at;
        fallback ??= at;
      }
    }
  }
  return fallback;
}

/** Tutorial helper: a recruitable survivor on the nearest free tile ~2 tiles ahead of the player. */
export function spawnTutorialSurvivor(state: GameState): NpcState | null {
  const at = freeTileAhead(state, 2);
  if (!at) return null;
  const a = state.player.actor;
  const npc = createNpc(state, at, 'CAUTIOUS_NEUTRAL');
  npc.actor.facing = normalize(a.pos.x - npc.actor.pos.x, a.pos.y - npc.actor.pos.y);
  return npc;
}
