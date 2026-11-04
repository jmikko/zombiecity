import { ZOMBIES, type ZombieType, type ZombieDef } from '../../data/zombies_registry';
import { ITEMS } from '../../data/items_registry';
import type { ItemDef } from '../../data/item_types';
import { itemName, itemDesc, tOr } from '../../i18n';

/**
 * Tactical knowledge & field data for the Field Guide & Survival Almanac.
 */

export interface ZombieFieldGuide {
  def: ZombieDef;
  threatRating: number;      // 1 to 5 stars
  threatLabel: string;
  tacticalRole: string;
  primaryThreat: string;
  fieldAdvice: string;
  icon: string;
}

export const ZOMBIE_LORE: Record<ZombieType, Omit<ZombieFieldGuide, 'def'>> = {
  SHAMBLER: {
    threatRating: 1,
    threatLabel: 'Common / Low',
    tacticalRole: 'Basic infected vector. Slow, relentless wanderer.',
    primaryThreat: 'Dangerous when grouped or cornering players in tight hallways.',
    fieldAdvice: 'Maintain walking pace. Shove to knockdown and finish with head stomp.',
    icon: '🧟',
  },
  SPRINTER: {
    threatRating: 5,
    threatLabel: 'Extreme / Lethal',
    tacticalRole: 'Apex pursuit predator. Sprints at 4.2 tiles/s.',
    primaryThreat: 'Outpaces normal walking speed. Acute hearing detects sprinting from afar.',
    fieldAdvice: 'Never turn your back. Face them with high-knockdown weapons or firearms. Sneak to avoid detection.',
    icon: '⚡',
  },
  BRUTE: {
    threatRating: 4,
    threatLabel: 'Severe / Heavy',
    tacticalRole: 'Massive hulking mutation with dense muscle and bone.',
    primaryThreat: 'Massive health pool (7.5 HP), 3× barricade damage, immune to single shove.',
    fieldAdvice: 'Requires 2 shoves within 4 seconds to knock down. Use firearms, fireaxes or fire.',
    icon: '🦍',
  },
  SCREAMER: {
    threatRating: 4,
    threatLabel: 'High / Alarm Vector',
    tacticalRole: 'Early warning siren of the horde.',
    primaryThreat: 'Emits an unoccluded 65-tile shriek that awakens every dormant zombie in the district.',
    fieldAdvice: 'Eliminate immediately before it shrieks. Use ranged weapons or sneak up quietly.',
    icon: '📢',
  },
  CRAWLER: {
    threatRating: 2,
    threatLabel: 'Moderate / Ambush',
    tacticalRole: 'Mutilated infected dragging itself along the ground.',
    primaryThreat: 'Hard to spot in grass and under furniture. Attacks feet and legs exclusively.',
    fieldAdvice: 'Check floor clearance when entering rooms. Easy to stomp when detected.',
    icon: '🐛',
  },
  RIOT: {
    threatRating: 3,
    threatLabel: 'Armored / Tough',
    tacticalRole: 'Fallen police officer clad in full riot gear.',
    primaryThreat: 'Heavily resistant to bladed attacks and gunfire. Immune to single shove.',
    fieldAdvice: 'Use heavy blunt weapons (Crowbar, Baseball Bat) to crush through riot armor.',
    icon: '🛡️',
  },
  BLOATER: {
    threatRating: 4,
    threatLabel: 'Hazardous / Chemical',
    tacticalRole: 'Decomposing corpse engorged with volatile septic gas and bile.',
    primaryThreat: 'Bursts on death into a 1.8-tile cloud of toxic infectious bile (35% infection risk).',
    fieldAdvice: 'NEVER kill in melee range without face protection. Shoot from distance.',
    icon: '☣️',
  },
  STALKER: {
    threatRating: 4,
    threatLabel: 'High / Shadow Hunter',
    tacticalRole: 'Nocturnal ambush predator that hunts light sources.',
    primaryThreat: 'Spots flashlight beams from 2.2× distance from any angle. Fast and quiet.',
    fieldAdvice: 'Switch off flashlights when hearing footsteps at night. Keep ears open.',
    icon: '👁️',
  },
  SOLDIER: {
    threatRating: 4,
    threatLabel: 'Armored / Veteran',
    tacticalRole: 'Military casualty equipped with tactical ballistic kevlar.',
    primaryThreat: '50% bullet resistance, 4.5 HP, high melee attack damage.',
    fieldAdvice: 'Aim for the legs or use heavy blunt weapons to knock down.',
    icon: '🎖️',
  },
};

/** Guide entry with its texts in the active language (`data.zlore.<type>.<field>`, English fallback). */
export function getZombieGuide(type: ZombieType): ZombieFieldGuide {
  const lore = ZOMBIE_LORE[type];
  const tr = (f: 'threatLabel' | 'tacticalRole' | 'primaryThreat' | 'fieldAdvice'): string => tOr(`data.zlore.${type}.${f}`, lore[f]);
  return {
    def: ZOMBIES[type],
    ...lore,
    threatLabel: tr('threatLabel'), tacticalRole: tr('tacticalRole'), primaryThreat: tr('primaryThreat'), fieldAdvice: tr('fieldAdvice'),
  };
}

export type ItemFilterGroup = 'ALL' | 'WEAPONS' | 'ARMOR' | 'MEDICAL' | 'FOOD' | 'TOOLS' | 'BOOKS';

export const ITEM_FILTER_LABELS: Record<ItemFilterGroup, string> = {
  ALL: 'All Items',
  WEAPONS: '⚔️ Weapons & Ammo',
  ARMOR: '🛡️ Clothing & Armor',
  MEDICAL: '🩹 Medical Supplies',
  FOOD: '🥫 Food & Drink',
  TOOLS: '🔨 Tools & Materials',
  BOOKS: '📖 Books & Literature',
};

export function matchesGroup(item: ItemDef, group: ItemFilterGroup): boolean {
  if (group === 'ALL') return true;
  switch (group) {
    case 'WEAPONS':
      return item.category === 'WEAPON' || item.category === 'FIREARM' || item.category === 'AMMO' || !!item.throwable;
    case 'ARMOR':
      return item.category === 'CLOTHING' || item.category === 'BAG' || !!item.wear;
    case 'MEDICAL':
      return item.category === 'MEDICAL' || !!item.medical;
    case 'FOOD':
      return item.category === 'FOOD' || item.category === 'DRINK';
    case 'TOOLS':
      return item.category === 'TOOL' || item.category === 'MATERIAL' || item.category === 'MISC';
    case 'BOOKS':
      return item.category === 'LITERATURE';
  }
}

export function getAllItemsList(): ItemDef[] {
  return Array.from(ITEMS.values()).sort((a, b) => itemName(a.id).localeCompare(itemName(b.id)));
}

export function searchItems(query: string, group: ItemFilterGroup): ItemDef[] {
  const q = query.trim().toLowerCase();
  return getAllItemsList().filter((it) => {
    if (!matchesGroup(it, group)) return false;
    if (!q) return true;
    return itemName(it.id).toLowerCase().includes(q) || itemDesc(it.id).toLowerCase().includes(q) || it.id.toLowerCase().includes(q);
  });
}
