import type { BodyRegionId, EdgeRef, Vec3, WoundType } from '../core/types';
import type { WeaponKind } from '../data/items_registry';
import type { SkillId } from '../data/skills_registry';

/** Acoustic sources and their canonical radii (tiles). */
export const SOUND_RADII = {
  SNEAK_STEP: 2,
  WALK_STEP: 5,
  SPRINT_STEP: 12,
  MELEE_HIT: 8,
  WINDOW_SMASH: 25,
  GUNSHOT_9MM: 80,
  SHOTGUN: 120,
  RUMMAGE: 4,
  HAMMERING: 18,
  BASH: 10,
  SHRIEK: 65,
  DOOR: 3,
  FURNITURE: 6,
  PRY: 12,
  LOCKPICK: 3,
  ALARM: 30,
  FIRECRACKER: 35,
  FIRE: 15,
  BELL: 120,
  BLOAT: 12,
  DRY_FIRE: 3,
  BOW_SHOT: 3,
  DOG_BARK: 8,
  GENERATOR: 20,
  CAR_ENGINE: 24,
  SIREN: 120,
  META_EVENT: 160,
  WHISTLE: 10,
  WHISPER: 3,
  BURGLAR_ALARM: 45,
  CAR_ALARM: 35,
  ALARM_BEEP: 3,
} as const;
export type SoundType = keyof typeof SOUND_RADII;

/** Noise at or above this radius pulls off-screen hordes (MetaDirector). */
export const HORDE_ATTRACT_RADIUS = 30;

export interface SoundEvent {
  origin: Vec3;
  radius: number;
  intensity: number;     // 0..1 priority when several sounds compete
  sourceType: SoundType;
  sourceId: number;      // emitting actor id, or -1
}

export type MessageTone = 'info' | 'good' | 'warn' | 'danger';

/** Every event the simulation publishes on its bus. */
export interface SimEvents {
  SOUND_EMITTED: SoundEvent;
  MELEE_SWING: { attackerId: number; weaponKind: WeaponKind; endurance: number };
  MELEE_HIT: { attackerId: number; targetId: number; weaponKind: WeaponKind; damage: number; killed: boolean };
  SHOT_FIRED: { shooterId: number; origin: Vec3; angle: number; range: number };
  SHOT_HIT: { shooterId: number; targetId: number; killed: boolean };
  /** A bullet that hit nobody stopped in a wall, door or boards at (x, y); it came from tile (fromX, fromY). */
  BULLET_IMPACT: { edge: EdgeRef; x: number; y: number; fromX: number; fromY: number };
  SHOVE: { attackerId: number; targetId: number; knockedDown: boolean };
  STOMP: { attackerId: number; targetId: number; killed: boolean };
  ZOMBIE_KILLED: { zombieId: number; killerId: number };
  WOUND_INFLICTED: { victimId: number; region: BodyRegionId; type: WoundType; infectious: boolean; source?: string };
  MEDICAL_APPLIED: { actorId: number; action: string; region: BodyRegionId };
  PLANK_NAILED: { actorId: number; edge: EdgeRef; hp: number };
  CONTAINER_SEARCHED: { actorId: number; containerId: number };
  /** F at a locked vehicle: show its panel (fuel, parts, hotwiring) without opening the trunk. */
  VEHICLE_INSPECT: { actorId: number; vehicleId: number };
  EDGE_BROKEN: { edge: EdgeRef; kind: 'WINDOW' | 'DOOR' | 'BARRICADE' | 'FENCE' };
  FURNITURE_CHANGED: { x: number; y: number; z: number; kind: 'BUILT' | 'MOVED' | 'PLACED' | 'BROKEN' };
  /** A tile burnt out: floor charred (or collapsed above ground), furniture and wooden walls gone. */
  FIRE_BURNOUT: { x: number; y: number; z: number; collapsed: boolean };
  CRATE_BUILT: { actorId: number; x: number; y: number; z: number };
  SLEEP: { actorId: number; asleep: boolean; reason: string };
  FLASHLIGHT: { actorId: number; on: boolean };
  SCREAM: { zombieId: number; origin: Vec3 };
  LEVEL_UP: { actorId: number; skill: SkillId; level: number };
  HORDE_MATERIALIZED: { hordeId: number; count: number; at: Vec3 };
  META_EVENT: { kind: 'SIREN' | 'HELICOPTER'; origin: Vec3 };
  NPC_STATE: { npcId: number; mode: string };
  ACTOR_DIED: { actorId: number; cause: string };
  RADIO_CONSOLE: { actorId: number; x: number; y: number; z: number; powered: boolean };
  RADIO_LISTEN: { actorId: number };
  CAMPAIGN: { step: string };
  /** A horde night is coming: stage 1 (noon) .. 3 (an hour before dusk). */
  HORDE_OMEN: { day: number; stage: number };
  HORDE_NIGHT: { phase: 'START' | 'END'; day: number; kills: number; wounds: number; breaches: number };
  BASE_TIER: { buildingId: number; tier: number; name: string };
  MESSAGE: { text: string; tone: MessageTone };
}
