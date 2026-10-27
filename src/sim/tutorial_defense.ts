import type { GameState } from './game_state';
import type { TutorialState } from './tutorial';
import type { ZombieType } from '../data/zombies_registry';
import { spawnZombie } from './spawn_entities';
import { tileWalkable } from './world/tile_flags';
import { viewLevel } from './entities/actor';

/** The tutorial's final test: three waves of zombies converge on the player. */
export const DEFENSE_WAVES: { at: number; types: ZombieType[] }[] = [
  { at: 5, types: ['SHAMBLER', 'SHAMBLER', 'SHAMBLER'] },
  { at: 35, types: ['SHAMBLER', 'SHAMBLER', 'SHAMBLER', 'SPRINTER'] },
  { at: 70, types: ['SHAMBLER', 'SHAMBLER', 'SHAMBLER', 'SPRINTER', 'BRUTE'] },
];
export const DEFENSE_TOTAL = DEFENSE_WAVES.reduce((n, w) => n + w.types.length, 0);

export interface DefenseState { clock: number; wave: number; ids: number[] }

/**
 * Advance the night defense (sim seconds): send each wave when its time comes and count the
 * kills into the page's progress. Returns true once every wave is out and all of them are down.
 */
export function runDefense(t: TutorialState, state: GameState, dt: number): boolean {
  const d = (t.defense ??= { clock: 0, wave: 0, ids: [] });
  d.clock += dt;
  const next = DEFENSE_WAVES[d.wave];
  if (next && d.clock >= next.at) {
    for (const type of next.types) spawnAttacker(state, type, d);
    d.wave++;
  }
  const down = d.ids.filter((id) => !state.zombies.some((z) => z.actor.id === id && !z.actor.dead)).length;
  t.progress = down;
  const wave = DEFENSE_WAVES[d.wave];
  t.instruction = d.wave === 0
    ? `They are coming. Get ready: the first wave arrives in ${Math.ceil(DEFENSE_WAVES[0]!.at - d.clock)} s. Get inside, board a window, hold the door.`
    : `Wave ${d.wave} of ${DEFENSE_WAVES.length}: ${d.ids.length - down} still standing.${wave ? ` Next wave in ${Math.max(0, Math.ceil(wave.at - d.clock))} s.` : ' This is the last wave.'}`;
  return d.wave >= DEFENSE_WAVES.length && down >= d.ids.length;
}

/** Spawn one zombie 14–18 tiles from the player on open ground, already hunting them. */
function spawnAttacker(state: GameState, type: ZombieType, d: DefenseState): void {
  const p = state.player.actor;
  const z = viewLevel(p);
  for (let i = 0; i < 40; i++) {
    const ang = state.rng.range(0, Math.PI * 2);
    const r = state.rng.range(14, 18);
    const x = Math.floor(p.pos.x + Math.cos(ang) * r);
    const y = Math.floor(p.pos.y + Math.sin(ang) * r);
    if (!tileWalkable(state.world, x, y, z)) continue;
    const zb = spawnZombie(state, type, { x: x + 0.5, y: y + 0.5, z }, false);
    zb.ai.mode = 'PURSUE';
    zb.ai.targetId = p.id;
    zb.ai.target = { x: p.pos.x, y: p.pos.y, z };
    zb.ai.needsPath = true;
    d.ids.push(zb.actor.id);
    return;
  }
}
