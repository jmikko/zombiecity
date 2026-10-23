import type { Vec3 } from '../core/types';
import type { EventBus } from '../core/event_bus';
import type { GameState } from './game_state';
import { SOUND_RADII, type MessageTone, type SimEvents, type SoundType } from './events';
import { recordNoise } from './world/map_notes';

/** What every subsystem receives: the state plus the (non-serialized) bus. */
export interface SimContext {
  state: GameState;
  bus: EventBus<SimEvents>;
}

/** Publish a sound. `radius` defaults to the canonical radius for the type. */
export function emitSound(
  ctx: SimContext, origin: Vec3, sourceType: SoundType, sourceId: number, radius?: number, intensity = 1,
): void {
  const rad = radius ?? SOUND_RADII[sourceType];
  if (rad >= 30 && ctx.state.noiseHistory) {
    recordNoise(ctx.state, origin.x, origin.y, rad, sourceType);
  }
  ctx.bus.emit('SOUND_EMITTED', {
    origin: { x: origin.x, y: origin.y, z: Math.round(origin.z) },
    radius: rad,
    intensity,
    sourceType,
    sourceId,
  });
}

export function message(ctx: SimContext, text: string, tone: MessageTone = 'info'): void {
  ctx.bus.emit('MESSAGE', { text, tone });
}
