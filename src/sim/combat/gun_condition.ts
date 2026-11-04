import type { SimContext } from '../context';
import { emitSound, message } from '../context';
import type { Human } from '../game_state';
import { ITEMS, weaponOf } from '../../data/items_registry';
import { conditionOf, equippedStack, isCartridgeGun, maxConditionOf } from '../entities/item_condition';
import { dropOnGround } from '../entities/ground_items';
import { viewLevel } from '../entities/actor';

/**
 * Firearm upkeep: cartridge guns lose 1 condition per shot, eject an Empty Casing at the
 * shooter's feet and, below 50 % condition, may jam (R clears it in ~1 s, the stuck round is lost).
 */

export const JAM_THRESHOLD = 0.5;
export const CLEAR_JAM_TIME = 1.0;
/** TimedAction.itemId marker: this RELOAD action clears a jam instead of loading rounds. */
export const CLEAR_JAM = '__clear_jam__';

/** Per-shot jam chance at a condition fraction: 0 above 50 %, 3 % at 50 % rising to 30 % at 0. */
export function jamChance(frac: number): number {
  if (frac >= JAM_THRESHOLD) return 0;
  return 0.03 + 0.27 * (JAM_THRESHOLD - Math.max(0, frac)) / JAM_THRESHOLD;
}

export function isJammed(h: Human): boolean {
  return !!equippedStack(h)?.jammed;
}

function dryFire(ctx: SimContext, h: Human, text: string): void {
  h.combat.cooldown = 0.3;
  emitSound(ctx, h.actor.pos, 'DRY_FIRE', h.actor.id);
  if (h === ctx.state.player) message(ctx, text, 'warn');
}

/** Called before a shot: true when the gun is (or just became) jammed and nothing fires. */
export function checkJam(ctx: SimContext, h: Human): boolean {
  const s = equippedStack(h);
  if (!s || !isCartridgeGun(s.itemId)) return false;
  if (s.jammed) {
    dryFire(ctx, h, '*click* The gun is jammed. Press R to clear it.');
    return true;
  }
  const p = jamChance(conditionOf(s) / (maxConditionOf(s.itemId) ?? 1));
  if (p > 0 && ctx.state.rng.chance(p)) {
    s.jammed = true;
    dryFire(ctx, h, '*click* Your gun jams! Press R to clear it — clean it with gun oil.');
    return true;
  }
  return false;
}

/** Called after a shot: wear the gun and eject a casing at the shooter's feet. */
export function afterShot(ctx: SimContext, h: Human): void {
  const s = equippedStack(h);
  if (!s || !isCartridgeGun(s.itemId)) return;
  const max = maxConditionOf(s.itemId) ?? 1;
  const before = conditionOf(s);
  s.condition = Math.max(0, before - 1);
  if (h === ctx.state.player && before / max >= JAM_THRESHOLD && s.condition / max < JAM_THRESHOLD) {
    const name = ITEMS.get(s.itemId)?.name ?? s.itemId;
    message(ctx, `Your ${name.toLowerCase()} is fouled and may jam. Clean it with gun oil or a cleaning kit.`, 'warn');
  }
  const a = h.actor;
  dropOnGround(ctx.state, a.pos.x, a.pos.y, viewLevel(a), 'EmptyCasing', 1);
}

/** Finish clearing a jam (the stuck round is ejected and lost). */
export function finishClearJam(ctx: SimContext, h: Human): void {
  const s = equippedStack(h);
  if (!s?.jammed) return;
  delete s.jammed;
  if (h.loadedAmmo > 0) h.loadedAmmo--;
  if (h === ctx.state.player) message(ctx, 'Jam cleared. The stuck round is lost.', 'good');
}

/** Seconds to load the held weapon: nocking an arrow is quick, cranking a crossbow slow. */
export function reloadTimeFor(h: Human, fallback: number): number {
  switch (weaponOf(h.equipped).ammoItem) {
    case 'Arrow': return 0.9;
    case 'CrossbowBolt': return 2.2;
    case 'SpearDart': return 2.0;
    default: return fallback;
  }
}
