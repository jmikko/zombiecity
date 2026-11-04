import { BOOK_VOLUMES, skillBookId } from '../data/books_registry';
import type { SkillId } from '../data/skills_registry';

/** Suomi: skill books are generated from the skill names, like the registry does in English. */

const SKILL_FI: Record<SkillId, [string, string]> = {
  // [nominative, genitive] — "Kunto, osa 1" / "triples Kunnon XP"
  Fitness: ['Kunto', 'Kunnon'], Strength: ['Voima', 'Voiman'], Blunt: ['Lyömäaseet', 'Lyömäaseiden'],
  Blade: ['Teräaseet', 'Teräaseiden'], Firearms: ['Tuliaseet', 'Tuliaseiden'], Carpentry: ['Puusepäntyö', 'Puusepäntyön'],
  FirstAid: ['Ensiapu', 'Ensiavun'], Sneaking: ['Hiiviskely', 'Hiiviskelyn'], Mechanics: ['Mekaniikka', 'Mekaniikan'],
  Farming: ['Viljely', 'Viljelyn'], Foraging: ['Keräily', 'Keräilyn'], Trapping: ['Ansoitus', 'Ansoituksen'],
};

const LEVEL_FI = ['aloittelijoille', 'edistyneille', 'asiantuntijoille'];

export const FI_BOOKS: Record<string, readonly [string, string]> = Object.fromEntries(
  (Object.keys(SKILL_FI) as SkillId[]).flatMap((skill) => BOOK_VOLUMES.map(([lo, hi], i) => {
    const [nom, gen] = SKILL_FI[skill];
    return [skillBookId(skill, i + 1), [`${nom}, osa ${i + 1}`,
      `${nom} ${LEVEL_FI[i]}. Lukeminen (2 pelituntia) kolminkertaistaa ${gen} kokemuksen, kun taito on tasolla ${lo}–${hi}.`]] as const;
  })),
);
