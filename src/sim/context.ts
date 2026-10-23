import type { Vec3 } from '../core/types';
import type { EventBus } from '../core/event_bus';
import type { GameState } from './game_state';
import { SOUND_RADII, type MessageTone, type SimEvents, type SoundType } from './events';

/** What every subsystem receives: the state plus the (non-serialized) bus. */
export interface SimContext {
  state: GameState;
  bus: EventBus<SimEvents>;
}

/** Publish a sound. `radius` defaults to the canonical radius for the type. */
export function emitSound(
  ctx: SimContext, origin: Vec3, sourceType: SoundType, sourceId: number, radius?: number, intensity = 1,
): void {
  ctx.bus.emit('SOUND_EMITTED', {
    origin: { x: origin.x, y: origin.y, z: Math.round(origin.z) },
    radius: radius ?? SOUND_RADII[sourceType],
    intensity,
    sourceType,
    sourceId,
  });
}

export function message(ctx: SimContext, text: string, tone: MessageTone = 'info'): void {
  ctx.bus.emit('MESSAGE', { text, tone });
}
