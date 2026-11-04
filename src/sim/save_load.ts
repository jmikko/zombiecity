import { Rng } from '../core/rng';
import { WorldGrid, type WorldData } from './world/chunk_manager';
import { stairFootprint } from './world/stairs';
import { SAVE_VERSION, type GameState } from './game_state';
import { DEFAULT_SETTINGS } from './settings';
import { createEnv } from './world/environment';
import { createStats } from './stats';
import { SKILL_IDS } from '../data/skills_registry';
import { createDefaultFactions } from './ai/factions';
import { normalizeTutorial } from './tutorial';

/**
 * Lossless (de)serialization of the complete headless GameState: the
 * multi-floor world (typed arrays as base64), every entity with its AI, wounds
 * and inventory, containers, hordes, clock and RNG state. Storage (localStorage,
 * file download) is the view layer's job; this module only produces strings.
 */

interface SavedState extends Omit<GameState, 'world' | 'rng'> {
  world: WorldData;
  rngState: number;
}

export function serializeGameState(state: GameState): string {
  const { world, rng, ...rest } = state;
  const saved: SavedState = { ...rest, world: world.toData(), rngState: rng.state };
  return JSON.stringify(saved);
}

/** Upgrade older saves in place (v1: no sleep/flashlight/furniture; v2: no gear/hazards/companions; v3: no settings/streaming). */
function migrate(saved: SavedState): void {
  if (saved.version === 1) {
    const p = saved.player as Partial<SavedState['player']>;
    p.sleeping ??= false;
    p.flashlightOn ??= false;
    p.flashlightCharge ??= 0;
    p.carrying ??= null;
    for (const z of saved.zombies) z.ai.bashTile ??= null;
    saved.furnitureHp ??= {};
    saved.version = 2;
  }
  if (saved.version === 2) {
    for (const h of [saved.player, ...saved.npcs]) {
      h.worn ??= {};
      h.vitals.sickness ??= 0;
    }
    for (const n of saved.npcs) {
      n.companion ??= false;
      n.order ??= 'FOLLOW';
      n.groupId ??= 0;
      n.alert ??= null;
    }
    for (const z of saved.zombies) z.burnTimer ??= 0;
    saved.noiseMakers ??= [];
    saved.fires ??= [];
    saved.version = 3;
  }
  if (saved.version === 3) {
    saved.settings ??= { ...DEFAULT_SETTINGS, livingWorld: false };
    saved.stream ??= null;
    saved.version = 4;
  }
  if (saved.version === 4) {
    saved.env ??= createEnv(new Rng(saved.seed ^ 0x51ed27), false);
    for (const h of [saved.player, ...saved.npcs]) { h.vitals.wetness ??= 0; h.vitals.cold ??= 0; }
    saved.version = 5;
  }
  if (saved.version === 5) {
    saved.stats ??= createStats(saved.player.actor.pos.x, saved.player.actor.pos.y);
    saved.campaign ??= null;
    saved.version = 6;
  }
  if (saved.version === 6) {
    for (const h of [saved.player, ...saved.npcs]) {
      h.vitals.panic ??= 0;
      h.vitals.stress ??= 0;
      h.vitals.boredom ??= 0;
    }
    if (saved.player.skills?.xp) {
      for (const id of SKILL_IDS) {
        saved.player.skills.xp[id] ??= 0;
      }
    }
    saved.player.skills.readBooks ??= [];
    saved.version = 7;
  }
  if (saved.version === 7) {
    saved.scentTrail ??= [];
    saved.chunkHeat ??= {};
    saved.traps ??= [];
    for (const z of saved.zombies) {
      z.ai.lastSeenAt ??= null;
      z.ai.lastSeenTick ??= 0;
      z.ai.loiterTimer ??= 0;
    }
    saved.version = 8;
  }
  if (saved.version === 8) {
    saved.crops ??= [];
    saved.version = 9;
  }
  if (saved.version === 9) {
    saved.vehicles ??= [];
    for (const h of [saved.player, ...saved.npcs]) {
      h.inVehicleId ??= null;
    }
    saved.version = 10;
  }
  if (saved.version === 10) {
    saved.animals ??= [];
    saved.version = 11;
  }
  if (saved.version === 11) {
    saved.factions ??= createDefaultFactions();
    for (const n of saved.npcs) {
      n.morale ??= 80;
    }
    saved.player.carryBonus ??= 0;
    saved.version = 12;
  }
  if (saved.version === 12) {
    saved.mapNotes ??= [];
    saved.noiseHistory ??= [];
    saved.lootedBuildings ??= [];
    saved.player.hotbar ??= [];
    saved.version = 13;
  }
  if (saved.version === 13) {
    if (saved.campaign) {
      saved.campaign.boatRepaired ??= false;
      saved.campaign.communeSuppliesDelivered ??= 0;
      saved.campaign.endingAchieved ??= null;
    }
    saved.version = 14;
  }
  if (saved.version === 14) {
    saved.version = 15;
  }
  if (saved.version === 15) {
    saved.plumbedSinks ??= [];
    saved.wireNodes ??= [];
    saved.version = 16;
  }
  if (saved.version === 16) {
    saved.version = 17;
  }
  if (saved.version === 17) {
    for (const v of (saved.vehicles ?? [])) {
      v.armorFront ??= false;
      v.armorWindows ??= false;
    }
    saved.version = 18;
  }
  if (saved.version === 18) {
    saved.activeSos ??= null;
    saved.undergroundRegions ??= [];
    saved.tutorial ??= null;
    saved.version = 19;
  }
  if (saved.version === 19) {
    // v20 (Phase 26) only adds optional state (run log, body condition, escapes, projectiles,
    // faction bases, story, outfits, mods stamp...), all created lazily where first used.
    saved.version = 20;
  }
}

export function deserializeGameState(json: string): GameState {
  const saved = JSON.parse(json) as SavedState;
  migrate(saved);
  if (saved.version !== SAVE_VERSION) throw new Error(`Unsupported save version ${saved.version}`);
  const { world, rngState, ...rest } = saved;
  const rng = new Rng(0);
  rng.state = rngState >>> 0;
  if (rest.tutorial) normalizeTutorial(rest.tutorial);
  const grid = WorldGrid.fromData(world);
  grid.reindexStairs(stairFootprint);
  return { ...rest, world: grid, rng };
}

/** Stable hash of a serialized state, for determinism checks. */
export function hashState(state: GameState): string {
  const text = serializeGameState(state);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}
