import { BodyRegionId as R } from '../core/types';
import type { ItemDef } from './item_types';

/**
 * World-content items: work clothes stripped from the dead (scrubs, turnout
 * gear), identity tokens, bar stock and the readable story items — notes,
 * diaries, last messages and annotated maps that mark a real stash.
 */

const TORSO_ARMS = [R.TorsoUpper, R.TorsoLower, R.ArmLeft, R.ArmRight];

const story = (id: string, name: string, minutes: number, kind: 'NOTE' | 'DIARY' | 'LAST_MESSAGE' | 'MAP', description: string): ItemDef => ({
  id, name, category: 'LITERATURE', weight: 0.05, value: kind === 'MAP' ? 15 : 1, stackable: false,
  reading: { minutes, boredom: 0, story: kind }, description,
});

export const WORLD_ITEMS: ItemDef[] = [
  { id: 'Scrubs', name: 'Medical Scrubs', category: 'CLOTHING', weight: 0.4, value: 3, stackable: false,
    wear: { slot: 'TORSO', covers: TORSO_ARMS, bite: 0.05, scratch: 0.25, maxCondition: 30, tearable: true, insulation: 0.15 },
    description: 'Thin hospital cotton. Tears into clean-ish sheets.' },
  { id: 'TurnoutCoat', name: 'Turnout Coat', category: 'CLOTHING', weight: 2.6, value: 28, stackable: false,
    wear: { slot: 'TORSO', covers: TORSO_ARMS, bite: 0.55, scratch: 0.85, maxCondition: 110, insulation: 0.5, waterproof: true },
    description: 'Firefighter bunker coat. Shrugs off claws, rain and halves burns from fire.' },
  { id: 'FireHelmet', name: 'Fire Helmet', category: 'CLOTHING', weight: 1.4, value: 18, stackable: false,
    wear: { slot: 'HEAD', covers: [R.Head], bite: 0.7, scratch: 0.9, maxCondition: 110, faceGuard: true, insulation: 0.1 },
    description: 'Hard shell with a face shield.' },
  { id: 'IdBadge', name: 'ID Badge', category: 'MISC', weight: 0.01, value: 1, stackable: true,
    description: 'A laminated staff badge. The photo smiles back at you.' },
  { id: 'HouseKey', name: 'House Key', category: 'MISC', weight: 0.01, value: 1, stackable: false,
    description: 'A door key on a ring with a paper address tag. It opens one locked house — check your map.' },
  { id: 'DogTags', name: 'Dog Tags', category: 'MISC', weight: 0.02, value: 2, stackable: true,
    description: 'Stamped name, number and blood type of a soldier who did not make it.' },
  { id: 'Whiskey', name: 'Bottle of Whiskey', category: 'DRINK', weight: 0.8, value: 9, stackable: true,
    food: { hunger: 0, thirst: -10 }, stressRelief: 25, emptyInto: 'EmptyBottle', description: 'Takes the edge off (-25 stress). Leaves an empty bottle.' },
  story('Note', 'Handwritten Note', 2, 'NOTE', 'A folded scrap of paper. Someone wanted this found.'),
  story('Diary', 'Diary', 10, 'DIARY', 'A worn diary. The last entries are hurried.'),
  story('LastMessage', 'Last Message', 2, 'LAST_MESSAGE', 'Scrawled in a shaking hand.'),
  story('AnnotatedMap', 'Annotated Map', 5, 'MAP', 'A county road map covered in pencil marks. Read it to mark the circled spot on your map.'),
];
