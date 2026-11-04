import type { SimContext } from '../context';
import { settleCold } from './utilities';
import { emitSound, message } from '../context';
import type { Human, TimedAction } from '../game_state';
import type { BodyRegionId } from '../../core/types';
import {
  applyBandage, applySplint, disinfect, stitch, removeBandage, region, REGION_NAMES, type MedicalAction,
} from './body_health';
import { countOf, removeItem, SCAVENGE_TIME, SCAVENGE_SOUND_RADIUS } from './inventory';
import { addPlank, canBarricade, BARRICADE_TIME } from '../world/construction';
import { finishReload, RELOAD_TIME, reloadAmount } from '../combat/firearms';
import { weaponOf } from '../../data/items_registry';
import { skillLevel } from './skills_tracker';
import { skillsOf } from '../combat/combat_resolver';
import { finishBuildCrate } from './carpentry';
import { finishCook } from './food';
import { finishForce, forcingSound } from './locks';
import { finishReading, canSeeZombie } from './reading';
import { finishPlaceTrap } from './traps';
import { finishBuildStructure } from './building';
import { finishTill } from './farming';
import { vehicleNear, finishHotwire } from './vehicle';
import { finishButcher } from './animals';
import { finishFishing } from './fishing';
import { finishForage } from './foraging';
import { CLEAR_JAM, CLEAR_JAM_TIME, finishClearJam, isJammed, reloadTimeFor } from '../combat/gun_condition';
import { finishExercise } from './exercise';
import { finishEscapeAction } from './escape';

/** Timed actions: scavenging, barricading, reloading, medical treatment, reading, trap building. */

export const MEDICAL_TIME = 2.5;

export function startAction(h: Human, action: Omit<TimedAction, 'elapsed' | 'soundTimer'>): void {
  h.action = { ...action, elapsed: 0, soundTimer: 0 };
}

export function startLoot(h: Human, containerId: number): void {
  startAction(h, { kind: 'LOOT', duration: SCAVENGE_TIME, containerId });
}

export function startBarricade(h: Human, edge: TimedAction['edge']): void {
  const time = BARRICADE_TIME * (1 - 0.06 * skillLevel(skillsOf(h), 'Carpentry'));
  startAction(h, { kind: 'BARRICADE', duration: time, edge });
}

export function startReload(ctx: SimContext, h: Human): boolean {
  const w = weaponOf(h.equipped);
  if (isJammed(h)) {
    startAction(h, { kind: 'RELOAD', duration: CLEAR_JAM_TIME, itemId: CLEAR_JAM });
    if (h === ctx.state.player) message(ctx, 'Clearing the jam…');
    return true;
  }
  if (reloadAmount(h) <= 0) {
    if (h === ctx.state.player) {
      message(ctx, w.ammoItem === 'Gasoline' ? 'No gasoline to refuel.' : 'No ammunition to load.', 'warn');
    }
    return false;
  }
  startAction(h, { kind: 'RELOAD', duration: reloadTimeFor(h, RELOAD_TIME) });
  if (h === ctx.state.player && w.ammoItem === 'Gasoline') message(ctx, 'Refueling with gasoline…');
  return true;
}

/** Item consumed by a medical action (null = none needed). */
export function medicalItemFor(action: MedicalAction, items: Human['inventory']['items']): string | null | undefined {
  switch (action) {
    case 'BANDAGE': return countOf(items, 'Bandage') > 0 ? 'Bandage' : undefined;
    case 'DIRTY_BANDAGE': return countOf(items, 'RippedSheet') > 0 ? 'RippedSheet' : undefined;
    case 'DISINFECT': return countOf(items, 'Disinfectant') > 0 ? 'Disinfectant' : undefined;
    case 'STITCH': return countOf(items, 'SutureNeedle') > 0 ? 'SutureNeedle' : undefined;
    case 'SPLINT': return countOf(items, 'Splint') > 0 ? 'Splint' : undefined;
    case 'REMOVE_BANDAGE': return null;
  }
}

export function startMedical(ctx: SimContext, h: Human, action: MedicalAction, regionId: BodyRegionId): boolean {
  const itemId = medicalItemFor(action, h.inventory.items);
  if (itemId === undefined) {
    if (h === ctx.state.player) message(ctx, 'You lack the supplies for that.', 'warn');
    return false;
  }
  if (region(h.body, regionId).wounds.length === 0) return false;
  const time = action === 'REMOVE_BANDAGE' ? 0.6 : MEDICAL_TIME * (1 - 0.08 * skillLevel(skillsOf(h), 'FirstAid'));
  startAction(h, { kind: 'MEDICAL', duration: time, medical: { action, region: regionId, itemId } });
  return true;
}

function applyMedical(ctx: SimContext, h: Human, a: TimedAction): void {
  const m = a.medical;
  if (!m) return;
  let ok = false;
  switch (m.action) {
    case 'BANDAGE': ok = applyBandage(h.body, m.region, false); break;
    case 'DIRTY_BANDAGE': ok = applyBandage(h.body, m.region, true); break;
    case 'DISINFECT': ok = disinfect(h.body, m.region); break;
    case 'STITCH': ok = stitch(h.body, m.region); break;
    case 'SPLINT': ok = applySplint(h.body, m.region); break;
    case 'REMOVE_BANDAGE': ok = removeBandage(h.body, m.region); break;
  }
  if (!ok) {
    if (h === ctx.state.player) message(ctx, 'That treatment does nothing here.', 'warn');
    return;
  }
  if (m.itemId) removeItem(h.inventory.items, m.itemId, 1);
  ctx.bus.emit('MEDICAL_APPLIED', { actorId: h.actor.id, action: m.action, region: m.region });
  if (h === ctx.state.player) message(ctx, `Treated ${REGION_NAMES[m.region].toLowerCase()} (${m.action.toLowerCase().replace('_', ' ')}).`, 'good');
}

function complete(ctx: SimContext, h: Human, a: TimedAction): void {
  switch (a.kind) {
    case 'LOOT': {
      const c = ctx.state.containers.find((it) => it.id === a.containerId);
      if (!c) return;
      settleCold(ctx.state, c);
      if (!c.searched && h === ctx.state.player) ctx.state.stats.containersSearched++;
      c.searched = true;
      ctx.bus.emit('CONTAINER_SEARCHED', { actorId: h.actor.id, containerId: c.id });
      return;
    }
    case 'BARRICADE': {
      if (!a.edge) return;
      const hp = addPlank(ctx.state.world, a.edge, h.inventory.items);
      if (hp === null) {
        if (h === ctx.state.player) message(ctx, `Cannot barricade: ${canBarricade(ctx.state.world, a.edge, h.inventory.items)}`, 'warn');
        return;
      }
      emitSound(ctx, h.actor.pos, 'HAMMERING', h.actor.id);
      ctx.bus.emit('PLANK_NAILED', { actorId: h.actor.id, edge: a.edge, hp });
      if (h === ctx.state.player) message(ctx, `Plank nailed (${hp / 25}/4).`, 'good');
      return;
    }
    case 'RELOAD': {
      if (a.itemId === CLEAR_JAM) { finishClearJam(ctx, h); return; }
      const w = weaponOf(h.equipped);
      const n = finishReload(h);
      if (h === ctx.state.player && n > 0) {
        if (w.ammoItem === 'Gasoline') message(ctx, `Refueled tank (+${n} fuel, ${h.loadedAmmo}/${w.magazine}).`, 'good');
        else message(ctx, `Reloaded ${n} rounds.`);
      }
      return;
    }
    case 'BUILD':
      if (h === ctx.state.player) {
        if (a.structureId) finishBuildStructure(ctx, ctx.state.player, a.structureId, { edge: a.edge, tile: a.tile });
        else if (a.tile && (a.itemId === 'Trowel' || a.itemId === 'Shovel')) finishTill(ctx, ctx.state.player, a.tile);
        else if (a.tile && a.itemId) finishPlaceTrap(ctx, h, a.tile, a.itemId);
        else if (a.tile) finishBuildCrate(ctx, ctx.state.player, a.tile);
      }
      return;
    case 'COOK':
      if (a.itemId) finishCook(ctx, h, a.itemId);
      return;
    case 'PRY':
    case 'PICK':
      finishForce(ctx, h, a);
      return;
    case 'MEDICAL':
      applyMedical(ctx, h, a);
      return;
    case 'READ':
      if (a.itemId) finishReading(ctx, h, a.itemId);
      return;
    case 'HOTWIRE':
      if (h === ctx.state.player) {
        const v = vehicleNear(ctx.state, h.actor.pos.x, h.actor.pos.y, 0, 3.0);
        if (v) finishHotwire(ctx, ctx.state.player, v);
      }
      return;
    case 'BUTCHER':
      if (a.animalId !== undefined) finishButcher(ctx, h, a.animalId);
      return;
    case 'FISH':
      finishFishing(ctx, h);
      return;
    case 'FORAGE':
      finishForage(ctx, h);
      return;
    case 'EXERCISE':
      finishExercise(ctx, h);
      return;
    case 'CLIMB': case 'TIE_ROPE': case 'DISARM': case 'SMEAR':
      finishEscapeAction(ctx, h, a);
      return;
    case 'VAULT':
      if (a.vault) {
        h.actor.pos.x = a.vault.to.x;
        h.actor.pos.y = a.vault.to.y;
      }
      h.actor.vel = { x: 0, y: 0 };
      emitSound(ctx, h.actor.pos, 'WALK_STEP', h.actor.id, 5);
      return;
  }
}

/** Advance the current timed action; emits periodic noise. */
export function updateAction(ctx: SimContext, h: Human, dt: number): void {
  const a = h.action;
  if (!a) return;
  if (a.kind === 'READ' && canSeeZombie(ctx.state, h)) {
    h.action = null;
    if (h === ctx.state.player) message(ctx, 'Reading interrupted by a zombie!', 'warn');
    return;
  }
  if (a.kind === 'VAULT' && a.vault) {
    const t = Math.min(1, a.elapsed / a.duration);
    h.actor.pos.x = a.vault.from.x + (a.vault.to.x - a.vault.from.x) * t;
    h.actor.pos.y = a.vault.from.y + (a.vault.to.y - a.vault.from.y) * t;
    h.actor.vel = {
      x: (a.vault.to.x - a.vault.from.x) / a.duration,
      y: (a.vault.to.y - a.vault.from.y) / a.duration,
    };
  }
  a.elapsed += dt;
  a.soundTimer -= dt;
  if (a.soundTimer <= 0) {
    if (a.kind === 'LOOT') {
      emitSound(ctx, h.actor.pos, 'RUMMAGE', h.actor.id, SCAVENGE_SOUND_RADIUS);
      a.soundTimer = 1.0;
    } else if ((a.kind === 'BARRICADE' || a.kind === 'BUILD') && a.elapsed > 0) {
      emitSound(ctx, h.actor.pos, 'HAMMERING', h.actor.id);
      a.soundTimer = 0.8;
    } else if ((a.kind === 'PRY' || a.kind === 'PICK') && a.elapsed > 0) {
      forcingSound(ctx, h, a);
      a.soundTimer = 1.0;
    } else a.soundTimer = 1.0;
  }
  if (a.elapsed >= a.duration) {
    h.action = null;
    complete(ctx, h, a);
  }
}

/** Movement cancels everything except reloading and vaulting. */
export function cancelOnMove(h: Human): void {
  if (h.action && h.action.kind !== 'RELOAD' && h.action.kind !== 'VAULT') h.action = null;
}
