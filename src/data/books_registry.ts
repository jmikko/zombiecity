import type { ItemDef } from './item_types';
import type { LootEntry } from './rooms_registry';
import { SKILLS, type SkillId } from './skills_registry';

/**
 * Reading material: five magazine kinds (boredom relief) and skill books
 * (Vol. 1–3 per skill). A read skill book triples that skill's XP while its
 * level lies inside the volume's range.
 */

export const MAGAZINE_MINUTES = 30;      // game minutes to read a magazine
export const MAGAZINE_BOREDOM = 40;      // boredom removed
export const BOOK_MINUTES = 120;         // game minutes to read a skill book
export const BOOK_XP_MULT = 3;

/** Level range [min, max] each volume covers (index = volume − 1). */
export const BOOK_VOLUMES: readonly (readonly [number, number])[] = [[0, 3], [4, 6], [7, 10]];

const VOLUME_TITLE = ['for Beginners', 'for Intermediates', 'for Experts'];
const VOLUME_VALUE = [8, 12, 18];

export function skillBookId(skill: SkillId, volume: number): string {
  return `Book${skill}${volume}`;
}

export const SKILL_BOOKS: ItemDef[] = SKILLS.flatMap((s) => BOOK_VOLUMES.map(([lo, hi], i): ItemDef => ({
  id: skillBookId(s.id, i + 1), name: `${s.name} Vol. ${i + 1}`, category: 'LITERATURE', weight: 0.5,
  value: VOLUME_VALUE[i] as number, stackable: false,
  reading: { minutes: BOOK_MINUTES, boredom: 0, skill: s.id, minLevel: lo, maxLevel: hi },
  description: `${s.name} ${VOLUME_TITLE[i]}. Reading it (2 game hours) triples ${s.name} XP while the skill is level ${lo}–${hi}.`,
})));

const mag = (id: string, name: string, description: string): ItemDef => ({
  id, name, category: 'LITERATURE', weight: 0.2, value: 3, stackable: true,
  reading: { minutes: MAGAZINE_MINUTES, boredom: MAGAZINE_BOREDOM }, description: `${description} Read it to kill boredom (30 game minutes).`,
});

export const MAGAZINES: ItemDef[] = [
  mag('ComicBook', 'Comic Book', 'Caped heroes saving a world that no longer exists.'),
  mag('GossipMagazine', 'Gossip Magazine', 'Who is dating whom. Probably no one now.'),
  mag('CarMagazine', 'Car Magazine', 'Glossy photos of cars nobody will drive again.'),
  mag('OutdoorsMagazine', 'Outdoors Magazine', 'Fishing spots, camping tips and trail maps.'),
  mag('CrosswordBook', 'Crossword Book', 'Half the puzzles are already filled in.'),
];

export const BOOK_ITEMS: ItemDef[] = [...MAGAZINES, ...SKILL_BOOKS];

const entry = (itemId: string, weight: number): LootEntry => ({ itemId, weight, min: 1, max: 1 });

/** Loot entries for every magazine, `weight` each. */
export function magazineLoot(weight: number): LootEntry[] {
  return MAGAZINES.map((m) => entry(m.id, weight));
}

/** Loot entries for every skill book of a volume (1–3), `weight` each. */
export function skillBookLoot(volume: number, weight: number): LootEntry[] {
  return SKILLS.map((s) => entry(skillBookId(s.id, volume), weight));
}
