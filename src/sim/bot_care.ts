import type { PlayerState, GameState } from './game_state';
import type { UiCommand } from './intent';
import type { WearSlot } from '../data/item_types';
import { effectiveBleed } from './entities/body_health';
import { wearStats } from './entities/wearables';
import { isBed } from './entities/rest_and_light';
import type { Tile } from './bot_nav';

/**
 * SurvivorBot's first aid, one command at a time, most urgent first: stop bleeding (bandage, rag,
 * or tear clothing into rags), stitch, change dirty bandages, disinfect, splint.
 */
export function careCommand(p: PlayerState): UiCommand | null {
  const has = (id: string): boolean => p.inventory.items.some((st) => st.itemId === id && st.count > 0);
  const find = (want: (w: PlayerState['body']['regions'][number]['wounds'][number]) => boolean) =>
    p.body.regions.find((r) => r.wounds.some(want))?.id;
  const open = find((w) => effectiveBleed(w) > 0 && !w.isBandaged);
  if (open) {
    if (has('Bandage')) return { type: 'MEDICAL', action: 'BANDAGE', region: open };
    if (has('RippedSheet')) return { type: 'MEDICAL', action: 'DIRTY_BANDAGE', region: open };
    const rag = p.inventory.items.find((st) => wearStats(st.itemId)?.tearable);
    if (rag) return { type: 'TEAR', itemId: rag.itemId };
    // Nothing to tear in the bag: take off a cloth piece (the next command tears it).
    const slot = (Object.keys(p.worn) as WearSlot[]).find((k) => k !== 'FEET' && wearStats(p.worn[k]?.itemId ?? '')?.tearable);
    if (slot) return { type: 'UNWEAR', slot };
  }
  const stitch = find((w) => (w.type === 'DEEP_WOUND' || w.type === 'LACERATION') && !w.isStitched && effectiveBleed(w) > 0);
  if (stitch && has('SutureNeedle')) return { type: 'MEDICAL', action: 'STITCH', region: stitch };
  const dirty = find((w) => w.isBandaged && w.bandageDirty);
  if (dirty && has('Bandage')) return { type: 'MEDICAL', action: 'REMOVE_BANDAGE', region: dirty };
  const germs = find((w) => w.type !== 'FRACTURE' && w.type !== 'SCRATCH' && !w.isDisinfected);
  if (germs && has('Disinfectant')) return { type: 'MEDICAL', action: 'DISINFECT', region: germs };
  const broken = find((w) => w.type === 'FRACTURE' && !w.isSplinted);
  if (broken && has('Splint')) return { type: 'MEDICAL', action: 'SPLINT', region: broken };
  return null;
}

/** Put on carried clothing, armour or a bag for an empty slot (keeps warm, blocks bites). */
export function dressCommand(p: PlayerState): UiCommand | null {
  for (const st of p.inventory.items) {
    const ws = wearStats(st.itemId);
    if (ws && !p.worn[ws.slot]) return { type: 'WEAR', itemId: st.itemId };
  }
  return null;
}

/** The nearest bed within `r` tiles on the player's floor (indoors), as a tile beside it to stand on. */
export function nearestBed(s: GameState, r: number): { bed: Tile; stand: Tile[] } | null {
  const a = s.player.actor;
  const px = Math.floor(a.pos.x);
  const py = Math.floor(a.pos.y);
  let best: Tile | null = null;
  let bd = Infinity;
  for (let y = py - r; y <= py + r; y++) {
    for (let x = px - r; x <= px + r; x++) {
      if (!isBed(s.world.get('furnitureId', x, y, a.level))) continue;
      const d = (x - px) ** 2 + (y - py) ** 2;
      if (d < bd) { bd = d; best = { x, y, z: a.level }; }
    }
  }
  if (!best) return null;
  const b = best;
  return { bed: b, stand: [{ x: b.x, y: b.y + 1, z: b.z }, { x: b.x + 1, y: b.y, z: b.z }, { x: b.x, y: b.y - 1, z: b.z }, { x: b.x - 1, y: b.y, z: b.z }] };
}
