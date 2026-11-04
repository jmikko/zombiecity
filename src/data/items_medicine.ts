import type { ItemDef } from './item_types';

/** Medicines (pills taken with USE) and comfort items that lift the mood. */

export const MEDICINE_ITEMS: ItemDef[] = [
  { id: 'Antibiotics', name: 'Antibiotics', category: 'MEDICAL', weight: 0.05, value: 18, stackable: true, drug: 'ANTIBIOTICS',
    description: '12 h course: cures and prevents ordinary wound infection. Useless against the zombie virus.' },
  { id: 'SleepingPills', name: 'Sleeping Pills', category: 'MEDICAL', weight: 0.05, value: 8, stackable: true, drug: 'SLEEPING_PILLS',
    description: 'Lets you fall asleep even when barely tired, and sleep through noise. Groggy afterwards.' },
  { id: 'Vitamins', name: 'Vitamins', category: 'MEDICAL', weight: 0.05, value: 6, stackable: true, drug: 'VITAMINS',
    description: '24 h: tire a little slower, shake off sickness and wound dirt faster.' },
  { id: 'BetaBlockers', name: 'Beta Blockers', category: 'MEDICAL', weight: 0.05, value: 10, stackable: true, drug: 'BETA_BLOCKERS',
    description: '4 h: keeps panic in check. Slightly slower endurance recovery.' },
  { id: 'TeddyBear', name: 'Teddy Bear', category: 'MISC', weight: 0.3, value: 4, stackable: false,
    comfort: { joy: 6, boredom: 0, cooldownHours: 4, passive: 0.75 }, description: 'A worn little friend. Carrying it slowly eases unhappiness; hug it with Use.' },
  { id: 'PlayingCards', name: 'Playing Cards', category: 'MISC', weight: 0.1, value: 3, stackable: false,
    comfort: { joy: 8, boredom: 25, cooldownHours: 2 }, description: 'A round of solitaire passes the time (-boredom, -unhappiness).' },
  { id: 'Mp3Player', name: 'MP3 Player', category: 'MISC', weight: 0.15, value: 12, stackable: false,
    comfort: { joy: 12, boredom: 15, cooldownHours: 2 }, description: 'Still has charge and your old playlists. Music lifts the mood.' },
];

/** Extra loot rolls per room type (merged by rooms_registry's room helper). */
const ROOM_LOOT: Record<string, [string, number][]> = {
  BATHROOM: [['Vitamins', 1], ['SleepingPills', 0.8], ['BetaBlockers', 0.4], ['Antibiotics', 0.3]],
  CLINIC: [['Antibiotics', 1.5], ['BetaBlockers', 0.8], ['SleepingPills', 0.8], ['Vitamins', 0.8]],
  PHARMACY: [['Antibiotics', 2], ['SleepingPills', 1.5], ['Vitamins', 2], ['BetaBlockers', 1.2]],
  NURSE: [['Antibiotics', 0.8], ['Vitamins', 1]],
  KITCHEN: [['Vitamins', 0.6]],
  BEDROOM: [['TeddyBear', 0.6], ['Mp3Player', 0.4], ['PlayingCards', 0.6], ['SleepingPills', 0.3]],
  LIVING_ROOM: [['PlayingCards', 0.8], ['Mp3Player', 0.3]],
  CLASSROOM: [['TeddyBear', 0.3], ['Mp3Player', 0.3], ['PlayingCards', 0.4]],
  DORM: [['PlayingCards', 0.8], ['Mp3Player', 0.3], ['Vitamins', 0.4]],
  BREAK_ROOM: [['PlayingCards', 1], ['BetaBlockers', 0.3]],
  MOTEL_ROOM: [['PlayingCards', 0.5], ['SleepingPills', 0.6]],
  CABIN: [['PlayingCards', 0.6], ['TeddyBear', 0.3]],
};

export function medicineLootFor(roomType: string): { itemId: string; weight: number; min: number; max: number }[] {
  return (ROOM_LOOT[roomType] ?? []).map(([itemId, weight]) => ({ itemId, weight, min: 1, max: 1 }));
}
