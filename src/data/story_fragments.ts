/**
 * Template fragments for the readable story items. A note is assembled from a
 * seeded pick of each list: who wrote it, what happened, and a hint that names
 * a real building near where it was read ({place} / {dir} filled in by the sim).
 */

export const NOTE_NAMES = [
  'Dana', 'Eli', 'Mom', 'Rick', 'Jo', 'Tomas', 'Grace', 'Pete', 'Lou', 'Anika', 'Walt', 'Bea', 'Sam', 'Iris', 'Hank', 'Mei',
];

export const NOTE_OPENINGS = [
  'If anyone finds this — {name} was here.',
  '{name}, if you come back: we waited as long as we could.',
  'To whoever reads this. My name is {name}.',
  'Day {day}. {name} writing. The phones are dead.',
  '{name} — I love you. Do not open the bedroom door.',
];

export const NOTE_EVENTS = [
  'The neighbours started banging on the windows at night. By morning they were not neighbours anymore.',
  'Dad got bitten carrying groceries in. He said it was a dog. It was not a dog.',
  'The radio said stay indoors. Then the radio stopped.',
  'We boarded the ground floor but they kept coming from the back yard.',
  'Gunfire downtown all night, then nothing. The nothing was worse.',
  'The fever took two days. I sat with her the whole time. I am so sorry.',
  'They are drawn to noise. Never run the car in the driveway.',
  'The army trucks drove past and did not stop.',
];

export const NOTE_HINTS = [
  'We heard the {place} to the {dir} still had supplies.',
  'Head for the {place} ({dir}). Somebody barricaded it well.',
  'Do NOT go near the {place} to the {dir}. It is full of them.',
  'I hid what I could not carry near the {place}, {dir} of here.',
  'The {place} to the {dir} — check the back rooms.',
];

export const LAST_MESSAGES = [
  'Tell my kids I tried.',
  'It is in my arm. I have maybe a day. Do not let me come back.',
  'They got in through the kitchen window. Board your windows.',
  'Out of water. Going for the river. If I am not back, I am not coming back.',
  'Forgive me.',
  'I can hear them on the stairs.',
];

export const DIARY_ENTRIES = [
  'Monday. Schools closed "as a precaution". Bought canned food, everyone else had the same idea.',
  'The TV shows the same map with more red on it every hour.',
  'Power flickered twice tonight. Filled every pot with water just in case.',
  'Saw Mr. Abernathy walking in circles in his yard. He did not answer when I called.',
  'Learned to sneak past them: slow, quiet, never in the open. Sprinting just rings the dinner bell.',
  'Ran out of bandages. Ripped up the bedsheets. Works, but keep them clean.',
  'Someone is shooting every night to the {dir}. The dead go toward it like moths.',
  'Found a stash of planks in the {place}. Boarded the windows. Two planks at least, or they see you.',
];

/** Contents of an annotated-map stash, picked by the map's seed. */
export const STASH_KITS: { itemId: string; count: number }[][] = [
  [{ itemId: 'Pistol9mm', count: 1 }, { itemId: 'Ammo9mm', count: 24 }, { itemId: 'Bandage', count: 3 }],
  [{ itemId: 'Shotgun', count: 1 }, { itemId: 'ShotgunShells', count: 14 }, { itemId: 'CannedBeans', count: 3 }],
  [{ itemId: 'HuntingRifle', count: 1 }, { itemId: 'RifleAmmo', count: 18 }, { itemId: 'MRE', count: 2 }],
  [{ itemId: 'Bandage', count: 5 }, { itemId: 'Disinfectant', count: 2 }, { itemId: 'SutureNeedle', count: 2 }, { itemId: 'Painkillers', count: 3 }],
  [{ itemId: 'HikingBag', count: 1 }, { itemId: 'WaterBottle', count: 4 }, { itemId: 'MRE', count: 3 }, { itemId: 'Crowbar', count: 1 }],
  [{ itemId: 'Hammer', count: 1 }, { itemId: 'Nails', count: 24 }, { itemId: 'WoodenPlank', count: 8 }, { itemId: 'Gasoline', count: 2 }],
];
