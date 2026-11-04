import { EventBus } from '../core/event_bus';
import { SIM_DT, GAME_SECONDS_PER_TICK, advanceClock, ambientLight } from '../core/clock';
import { SeenState, type Vec3 } from '../core/types';
import type { GameState, Human } from './game_state';
import type { SimContext } from './context';
import type { MessageTone, SimEvents, SoundType } from './events';
import type { PlayerIntent } from './intent';
import { updatePlayer } from './entities/player_controller';
import { updateBody, regenerateHealth } from './entities/body_health';
import { updateVitals, isWellFed } from './entities/survival_vitals';
import { skillLevel, traitBonus } from './entities/skills_tracker';
import { separateActors } from './entities/separation';
import { attachSkillHooks, trackPassiveSkills } from './entities/skill_hooks';
import { attachSleepHooks, updateSleep, updateFlashlight, flashlightActive, FLASHLIGHT_LIGHT } from './entities/rest_and_light';
import { killHumanIfDead, } from './combat/damage';
import { skillsOf } from './combat/combat_resolver';
import { computeFov, applyVisibility, visionRange } from './world/fov';
import { viewLevel } from './entities/actor';
import { attachHearing, updateZombies } from './ai/zombie_fsm';
import { updateScent } from './ai/scent';
import { addChunkHeat, decayChunkHeat } from './ai/zombie_memory';
import { updateTraps } from './entities/traps';
import { updateCrops } from './entities/farming';
import { updateAnimals } from './entities/animals';
import { updateFactions, attachFactions } from './ai/factions';
import { updateVehicleExtras, headlightsActive } from './entities/vehicle_extras';
import { updateElectrifiedFences } from './entities/wiring';
import { updateCorpseMiasma } from './entities/sanitation';
import { updateVehiclePhysics } from './entities/vehicle_physics';
import { attachDirector, updateDirector } from './ai/meta_director';
import { updateNpcs } from './ai/npc_brain';
import { updateHazards } from './entities/throwables';
import { updateProjectiles } from './combat/projectiles';
import { attachStreaming, updateStreaming } from './world/streaming';
import { updateEnvironment, weatherSightMult, isPowered } from './world/environment';
import { updateBodyTemperature, isIndoors } from './entities/body_temperature';
import { isUnderground } from './world/basement';
import { updateMentalState } from './entities/moodles';
import { settleCold } from './entities/utilities';
import { difficultyOf } from './settings';
import { attachStats, trackDistance } from './stats';
import { attachCampaign, updateCampaign } from './campaign';
import { attachRadioSos } from './world/radio_sos';
import { stepTutorial, attachTutorial } from './tutorial';
import { attachStory, updateStory } from './world/story';
import { attachRunLog, updateRunLog } from './run_log';
import { attachBodyCondition, updateBodyCondition } from './entities/body_condition_update';
import { healMultOf } from './entities/body_condition';
import { attachEscapes, updateEscapes } from './entities/escape';

export interface DebugSound { origin: Vec3; radius: number; type: SoundType; age: number; }
export interface LogMessage { text: string; tone: MessageTone; tick: number; }

const FOV_INTERVAL_TICKS = 3;
const COLD_SWEEP_TICKS = 600;
/** Light level inside a powered building at night (lamps on). */
export const INDOOR_LIGHT = 0.75;

function causeOfDeath(h: Human): string {
  const v = h.vitals;
  if (v.cold > 85) return 'Froze to death';
  if (v.hunger >= 100) return 'Starved to death';
  if (v.thirst >= 100) return 'Died of thirst';
  if (v.sickness > 50) return 'Succumbed to sickness';
  if (((h as { condition?: { weight: number } }).condition?.weight ?? 80) < 55) return 'Wasted away';
  return 'Bled out';
}
const MAX_CORPSES = 80;

/**
 * Deterministic fixed-step simulation. Owns the transient runtime pieces
 * (event bus, visibility cache, debug/sound history) around a GameState.
 * Recreate it after loading a save; it re-wires its subscribers.
 */
export class Simulation implements SimContext {
  readonly bus = new EventBus<SimEvents>();
  visible = new Set<number>();
  sounds: DebugSound[] = [];
  messages: LogMessage[] = [];
  /** Bumped whenever the visible set or the world's static layout changes. */
  worldVersion = 0;

  constructor(public state: GameState) {
    attachHearing(this);
    attachDirector(this);
    attachSkillHooks(this);
    attachSleepHooks(this);
    attachStreaming(this);
    attachStats(this);
    attachCampaign(this);
    attachRadioSos(this);
    attachTutorial(this);
    attachStory(this);
    attachRunLog(this);
    attachBodyCondition(this);
    attachEscapes(this);
    attachFactions(this);
    this.bus.on('SOUND_EMITTED', (s) => {
      this.sounds.push({ origin: s.origin, radius: s.radius, type: s.sourceType, age: 0 });
      if (this.sounds.length > 64) this.sounds.shift();
      if (s.radius >= 18) {
        addChunkHeat(this.state, s.origin.x, s.origin.y, s.origin.z, 1);
      }
    });
    this.bus.on('MESSAGE', (m) => {
      this.messages.push({ text: m.text, tone: m.tone, tick: this.state.tick });
      if (this.messages.length > 40) this.messages.shift();
    });
    this.bus.on('EDGE_BROKEN', () => this.worldVersion++);
    this.bus.on('FURNITURE_CHANGED', () => this.worldVersion++);
    this.bus.on('PLANK_NAILED', () => this.worldVersion++);
    this.bus.on('FIRE_BURNOUT', () => this.worldVersion++);
    this.bus.on('ACTOR_DIED', (e) => {
      if (e.actorId === this.state.player.actor.id) this.state.gameOver = e.cause;
    });
    // A loaded save already carries its VISIBLE tiles; adopt them so the run continues exactly.
    this.visible = collectVisible(state);
    if (this.visible.size === 0) this.refreshFov();
  }

  step(intent: PlayerIntent): void {
    const s = this.state;
    if (s.gameOver) return;
    s.tick++;
    advanceClock(s.clock, GAME_SECONDS_PER_TICK);
    const dt = SIM_DT;
    const lvlBefore = viewLevel(s.player.actor);
    updatePlayer(this, intent, dt);
    updateScent(this, dt);
    updateNpcs(this, dt);
    updateZombies(this, dt);
    if (s.animals) updateAnimals(this, dt);
    separateActors(this.state, dt);
    updateTraps(this, dt);
    for (const h of [s.player as Human, ...s.npcs]) this.updateHuman(h, dt);
    updateSleep(this, s.player);
    updateFlashlight(this, s.player, GAME_SECONDS_PER_TICK);
    trackPassiveSkills(this, dt);
    updateHazards(this, dt);
    updateProjectiles(this, dt);
    updateEscapes(this, dt);
    if (s.vehicles) {
      for (const v of s.vehicles) {
        if (v.driverId === null && (Math.abs(v.speed) > 0.01 || v.sirenOn)) {
          updateVehiclePhysics(this, v, 0, 0, dt);
        }
      }
    }
    decayChunkHeat(s, GAME_SECONDS_PER_TICK);
    updateCrops(this, GAME_SECONDS_PER_TICK);
    updateFactions(this, GAME_SECONDS_PER_TICK);
    updateVehicleExtras(this, dt);
    updateElectrifiedFences(this);
    updateCorpseMiasma(this, GAME_SECONDS_PER_TICK);
    updateDirector(this, dt);
    updateStory(this);
    updateStreaming(this);
    updateEnvironment(this, dt, GAME_SECONDS_PER_TICK);
    if (s.tick % COLD_SWEEP_TICKS === 0) for (const c of s.containers) settleCold(s, c);
    trackDistance(s);
    updateCampaign(this);
    if (s.tutorial) stepTutorial(s.tutorial, s, dt);
    updateRunLog(this);
    this.pruneCorpses(dt);
    if (s.tick % FOV_INTERVAL_TICKS === 0 || viewLevel(s.player.actor) !== lvlBefore) this.refreshFov();
    for (const snd of this.sounds) snd.age += dt;
    this.sounds = this.sounds.filter((snd) => snd.age < 2.5);
  }

  private updateHuman(h: Human, dt: number): void {
    if (h.actor.dead) return;
    const moving = Math.abs(h.actor.vel.x) + Math.abs(h.actor.vel.y) > 0.05;
    const s = skillsOf(h);
    updateBody(h.body, dt, GAME_SECONDS_PER_TICK, healMultOf(h));
    const diff = difficultyOf(this.state.settings);
    const e0 = h.vitals.endurance;
    updateVitals(h.vitals, h.body, dt, GAME_SECONDS_PER_TICK, {
      moving, sprinting: h.actor.stance === 'SPRINT' && moving, aiming: h.actor.stance === 'AIM_STANCE',
      sleeping: h === this.state.player && this.state.player.sleeping,
    }, skillLevel(s, 'Fitness'), { hunger: diff.hungerMult, infection: diff.infectionMult });
    updateBodyTemperature(this.state, h, dt, GAME_SECONDS_PER_TICK);
    updateMentalState(this, h, dt, GAME_SECONDS_PER_TICK);
    if (h === this.state.player) updateBodyCondition(this, this.state.player, e0, dt, GAME_SECONDS_PER_TICK, moving);
    if (h.vitals.zombieInfection >= 100) h.body.health = 0;
    killHumanIfDead(this, h, h.vitals.zombieInfection >= 100 ? 'Succumbed to the infection' : causeOfDeath(h));
    if (!h.actor.dead) regenerateHealth(h.body, dt * healMultOf(h), isWellFed(h.vitals));
  }

  private pruneCorpses(dt: number): void {
    let corpses = 0;
    for (const z of this.state.zombies) if (z.actor.dead) { z.corpseAge += dt; corpses++; }
    if (corpses <= MAX_CORPSES) return;
    let oldest = -1;
    let age = -1;
    this.state.zombies.forEach((z, i) => { if (z.actor.dead && z.corpseAge > age) { age = z.corpseAge; oldest = i; } });
    if (oldest >= 0) this.state.zombies.splice(oldest, 1);
  }

  /** Recompute the player's field of view and update tile seen-states. */
  refreshFov(): void {
    const p = this.state.player;
    const a = p.actor;
    const underground = isUnderground(this.state, a.pos.x, a.pos.y, viewLevel(a));
    const ambient = underground ? 0.0 : ambientLight(this.state.clock);
    const inVeh = p.inVehicleId !== null ? this.state.vehicles?.find((v) => v.id === p.inVehicleId) : null;
    let light = flashlightActive(p) || (inVeh && headlightsActive(inVeh)) ? Math.max(ambient, FLASHLIGHT_LIGHT) : ambient;
    const indoors = isIndoors(this.state, p);
    if (indoors && isPowered(this.state, a.pos.x, a.pos.y, Math.round(a.pos.z))) light = Math.max(light, INDOOR_LIGHT);
    const weather = weatherSightMult(this.state.env);
    const range = visionRange(light, traitBonus(p.skills, 'sightBonus')) * (indoors ? (1 + weather) / 2 : weather);
    const next = a.dead || p.sleeping ? [] : computeFov(this.state.world, a.pos.x, a.pos.y, viewLevel(a), a.facing, range);
    this.visible = applyVisibility(this.state.world, this.visible, next);
    this.worldVersion++;
  }

  /** Is the tile under an actor currently visible to the player? */
  isVisible(x: number, y: number, z: number): boolean {
    const w = this.state.world;
    if (!w.inBounds(Math.floor(x), Math.floor(y), z)) return false;
    return this.visible.has(w.index(Math.floor(x), Math.floor(y), z));
  }
}

/** Tiles around the player that may hold VISIBLE marks (the whole map when it is small). */
const VISIBLE_SCAN_RADIUS = 64;

/** Dense indices of every tile currently marked VISIBLE in the world. */
function collectVisible(state: GameState): Set<number> {
  const w = state.world;
  const out = new Set<number>();
  const p = state.player.actor.pos;
  const x0 = Math.max(0, Math.floor(p.x) - VISIBLE_SCAN_RADIUS);
  const y0 = Math.max(0, Math.floor(p.y) - VISIBLE_SCAN_RADIUS);
  const x1 = Math.min(w.width, Math.floor(p.x) + VISIBLE_SCAN_RADIUS);
  const y1 = Math.min(w.height, Math.floor(p.y) + VISIBLE_SCAN_RADIUS);
  for (let z = 0; z < w.levels; z++) {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) if (w.seen(x, y, z) === SeenState.VISIBLE) out.add(w.index(x, y, z));
    }
  }
  return out;
}
