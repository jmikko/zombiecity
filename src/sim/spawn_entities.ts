import type { Vec3 } from '../core/types';
import type { GameState, Human, NpcArchetype, NpcState, PlayerState, ZombieState } from './game_state';
import { allocId, createCombatState } from './game_state';
import { createActor } from './entities/actor';
import { createBody } from './entities/body_health';
import { createVitals } from './entities/survival_vitals';
import { createInventory, addItem, type ItemStack } from './entities/inventory';
import { createSkills, traitBonus } from './entities/skills_tracker';
import { occupationById } from '../data/skills_registry';
import { ZOMBIES, type ZombieType } from '../data/zombies_registry';
import { ITEMS } from '../data/items_registry';
import { createZombieAI } from './ai/zombie_fsm';
import { dress } from './entities/wearables';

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

export function createPlayer(state: GameState, pos: Vec3, occupationId: string, traits: string[]): PlayerState {
  const occ = occupationById(occupationId);
  const kit = [{ itemId: 'Chips', count: 1 }, { itemId: 'Flashlight', count: 1 }, ...occ.startItems];
  const base = createHuman(state, pos, 'You', 'PLAYER', kit);
  const skills = createSkills(occ.id, traits);
  base.inventory.baseCarryWeight += traitBonus(skills, 'carryBonus');
  dress(base, ['Hoodie', 'Jeans', 'Sneakers']);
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
  // Ids keep growing as sectors stream in, so names rarely repeat (the npcs list shrinks when areas are parked).
  const name = `${NPC_NAMES[state.nextId % NPC_NAMES.length]} (${archetype === 'FRIENDLY_TRADER' ? 'Trader' : archetype === 'HOSTILE_RAIDER' ? 'Raider' : 'Survivor'})`;
  const kit = NPC_KITS[archetype];
  // Traders keep their guns for selling, not fighting.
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
