import { INFRA_STEP_DEFS, type InfraStep } from './tutorial_infra';

export type TutorialStep =
  | 'SNEAK'
  | 'STEALTH_LURE'
  | 'CAMERA_VISION'
  | 'LOOT'
  | 'DOORS_WINDOWS'
  | 'STAIRS_CUTAWAY'
  | 'INVENTORY_GEAR'
  | 'VITALS_REST'
  | 'BANDAGE'
  | 'MELEE_COMBAT'
  | 'SHOVE_STOMP'
  | 'STEALTH_KILL'
  | 'FIREARMS'
  | 'THROWABLES'
  | 'BARRICADE'
  | 'CRAFTING_BUILDING'
  | InfraStep
  | 'VEHICLES'
  | 'WILDERNESS'
  | 'CORPSE_SANITATION'
  | 'SURVIVORS'
  | 'MAP_RADIO'
  | 'SURVIVE'
  | 'COMPLETED';

export type TutorialCategory =
  | 'Movement'
  | 'Stealth'
  | 'Vision'
  | 'Scavenging'
  | 'World'
  | 'Inventory'
  | 'Survival'
  | 'Medical'
  | 'Combat'
  | 'Carpentry'
  | 'Base Building'
  | 'Vehicles'
  | 'Wilderness'
  | 'Sanitation'
  | 'Survivors'
  | 'Meta'
  | 'Challenge'
  | 'Mastery';

/** Long-form explanation shown on a page: what the system is, why build it, how to build and use it. */
export interface StepGuide {
  what: string;
  why: string[];
  build: string[];
  use: string[];
}

export interface StepDef {
  title: string;
  category: TutorialCategory;
  instruction: string;
  hint: string;
  target: number;
  guide?: StepGuide;
}

export const TUTORIAL_STEP_ORDER: TutorialStep[] = [
  'SNEAK',
  'STEALTH_LURE',
  'CAMERA_VISION',
  'LOOT',
  'DOORS_WINDOWS',
  'STAIRS_CUTAWAY',
  'INVENTORY_GEAR',
  'VITALS_REST',
  'BANDAGE',
  'MELEE_COMBAT',
  'SHOVE_STOMP',
  'STEALTH_KILL',
  'FIREARMS',
  'THROWABLES',
  'BARRICADE',
  'CRAFTING_BUILDING',
  'PLUMBING_SINK',
  'GENERATOR_POWER',
  'SOLAR_POWER',
  'WIRE_GRID',
  'VEHICLES',
  'WILDERNESS',
  'CORPSE_SANITATION',
  'SURVIVORS',
  'MAP_RADIO',
  'SURVIVE',
  'COMPLETED',
];

export const STEP_DEFS: Record<TutorialStep, StepDef> = {
  SNEAK: {
    title: 'Silent Movement & Stances',
    category: 'Movement',
    instruction: 'Use WASD to move. Press C to enter sneak stance and move silently for 2 seconds. Hold Shift to sprint.',
    hint: 'Sneaking reduces your footstep sound radius to 2 tiles and halves zombie sight detection.',
    target: 2.0,
  },
  STEALTH_LURE: {
    title: 'Whisper & Whistle Acoustic Lure',
    category: 'Stealth',
    instruction: 'Press X while standing to whistle (radius 6), or press X while sneaking to whisper (radius 3). Whistle 3 times to complete.',
    hint: 'Use whistles to draw single zombies away from crowds, or whispers to pull them around corners.',
    target: 3,
  },
  CAMERA_VISION: {
    title: 'Camera, Aim Stance & Flashlight',
    category: 'Vision',
    instruction: 'Press Q/E to rotate the camera. Hold Right Mouse Button to enter Aim Stance and sweep your vision cone. Press V for flashlight.',
    hint: 'Rotating the isometric view reveals blind spots behind walls. Flashlights pierce darkness but alert zombies.',
    target: 1.5,
  },
  LOOT: {
    title: 'Scavenge Supplies',
    category: 'Scavenging',
    instruction: 'Walk up to the wooden Supply Chest crate on the central platform and press F to search and loot items.',
    hint: 'All tutorial gear, weapons, ammo, and survival tools are stocked in this Supply Chest. Always clear the area first.',
    target: 1,
  },
  DOORS_WINDOWS: {
    title: 'Doors, Windows & Navigation',
    category: 'World',
    instruction: 'Approach a window or door frame; press F to open or close it. Press L to lock a door.',
    hint: 'Open windows can be vaulted through. Closed doors and windows muffle sound and block sightlines.',
    target: 1,
  },
  STAIRS_CUTAWAY: {
    title: 'Multi-Floor Stairs & Cutaway',
    category: 'World',
    instruction: 'Enter the shelter and climb the stairs along the east wall to the second floor (z=1).',
    hint: 'Upper storeys cut away when you enter the ground floor, and restore when you ascend the stairs.',
    target: 1,
  },
  INVENTORY_GEAR: {
    title: 'Inventory, Weapons & Armor',
    category: 'Inventory',
    instruction: 'Take items from the Supply Chest (press F on crate). Press I to open inventory; click an item to equip or wear.',
    hint: 'Backpacks add carry capacity. Armored jackets and helmets reduce scratch and bite severity.',
    target: 1,
  },
  VITALS_REST: {
    title: 'Survival Vitals & Rest',
    category: 'Survival',
    instruction: 'Inspect Hunger, Thirst, and Fatigue. Eat food or drink water from inventory, or press F on a bed to sleep.',
    hint: 'High fatigue lowers combat swing speed and endurance. Sleeping fast-forwards time and restores energy.',
    target: 1,
  },
  BANDAGE: {
    title: 'Anatomical Health & Medicine',
    category: 'Medical',
    instruction: 'Press H or click below to inspect your 12 body regions. (Medical supplies are in the Supply Chest; press F to loot).',
    hint: 'Untreated lacerations bleed rapidly. Bites have a 95% zombie infection rate; disinfect wounds immediately.',
    target: 1,
  },
  MELEE_COMBAT: {
    title: 'Tactical Melee Combat',
    category: 'Combat',
    instruction: 'Spawn a test zombie below. Grab a melee weapon from the Supply Chest (press F), hold Right Mouse to enter Aim Stance, and Left-Click to hit the zombie!',
    hint: 'All weapons are stocked in the central Supply Chest. Aim Stance (RMB) directs attacks. Melee hits consume stamina.',
    target: 1,
  },
  SHOVE_STOMP: {
    title: 'Shove, Knockdown & Ground Stomp',
    category: 'Combat',
    instruction: 'Spawn a test zombie below. Walk up and press Space to shove it down to the ground (PRONE), then press Space over its head to stomp!',
    hint: 'Shoving (Space) knocks zombies down for crowd control. Space over a prone zombie stomps the head for 3.0x lethal damage.',
    target: 1,
  },
  STEALTH_KILL: {
    title: 'Silent Knife Assassination',
    category: 'Combat',
    instruction: 'Spawn a test zombie below. Equip a knife from the Supply Chest (press F), press C to sneak behind the unaware zombie, and Left-Click for an instant kill!',
    hint: 'Silent knife kills from behind deal massive execution damage and produce almost zero noise (radius 2 tiles).',
    target: 1,
  },
  FIREARMS: {
    title: 'Firearms, Aim Settle & Reload',
    category: 'Combat',
    instruction: 'Spawn a test zombie below. Grab a firearm and ammo from the Supply Chest (press F), hold Right Mouse to steady aim, and Left-Click to shoot! Press R to reload.',
    hint: 'Aim settle narrows your scatter cone for pinpoint accuracy. Gunshots pull hordes; craft a Suppressed Pistol for quiet shooting.',
    target: 1,
  },
  THROWABLES: {
    title: 'Acoustic Distractions & Ordnance',
    category: 'Combat',
    instruction: 'Spawn a test zombie below. Grab an alarm clock, firecracker, or Molotov from the Supply Chest (press F), hold Right Mouse to aim, and Left-Click to throw!',
    hint: 'Alarm clocks and firecrackers distract zombies with loud noise; Molotov cocktails ignite approaching swarms.',
    target: 1,
  },
  BARRICADE: {
    title: 'Carpentry & Barricading',
    category: 'Carpentry',
    instruction: 'Grab a Hammer, Nails, and Wooden Planks from the Supply Chest (press F on crate) or click the button below. Face a window or door and press B to nail a plank.',
    hint: 'Each plank adds 25 HP. Two or more planks (>= 30 HP) completely block zombie vision through windows.',
    target: 1,
  },
  CRAFTING_BUILDING: {
    title: 'Crafting & Moving Furniture',
    category: 'Carpentry',
    instruction: 'Open Inventory (I) to craft items (Spiked Bat, Splint) or build: pick a Crate or anything in the Build list, then click a green spot (walls and fences snap to tile edges). Press G to lift furniture and click where to put it down.',
    hint: 'You can lift crates, beds, and barricade doorways with heavy furniture to delay break-ins.',
    target: 1,
  },
  ...INFRA_STEP_DEFS,
  VEHICLES: {
    title: 'Vehicles, Driving & Logistics',
    category: 'Vehicles',
    instruction: 'Approach a vehicle with its key and press F to enter. Use WASD to steer and drive, and X for horn/siren.',
    hint: 'Vehicles provide fast travel and massive trunk storage. Install cowcatchers and window armor to survive swarms.',
    target: 1,
  },
  WILDERNESS: {
    title: 'Farming, Trapping & Foraging',
    category: 'Wilderness',
    instruction: 'Take the supplies. 1) Use the Trowel and click grass or dirt: each click tills ONE tile, so till 5 tiles for your 5 seeds. 2) Press F on a tilled tile to sow it. 3) Press F on the plant to water it. 4) When the vegetables show, press F to harvest.',
    hint: 'One tilled tile grows one plant from one seed packet. Potatoes ripen in 10 game days (a game day is 24 real minutes); water them once a day unless it rains.',
    target: 1,
    guide: {
      what: 'Farming turns seed packets into food that keeps coming after the canned goods run out. Every tilled tile grows exactly one plant from one seed packet, and you can watch it grow: sprout, leaves, flowers, then the vegetables.',
      why: [
        'Renewable food: each harvest gives 3 or more vegetables (more with Farming skill), and the tile stays tilled for the next seed.',
        'Potatoes, carrots and cabbage store well and go into stews and soups on a stove or campfire.',
        'Traps and foraging cover meat and wild food when you have no garden yet.',
      ],
      build: [
        '1) Till: Use a Garden Trowel (or Shovel) from your inventory, then click grass or dirt within reach. One click tills one tile in 4 seconds. Keep clicking to till more; the ghost turns red on paths, floors and tiles already tilled.',
        '2) Sow: press F on a tilled tile, or Use a seed packet and click the tile. One packet per tile: 10 seeds need 10 tilled tiles.',
        '3) Growing time: carrots 7 days, cabbage 8, potatoes 10, tomatoes 12. Spring grows 20 % faster, autumn 20 % slower, and nothing grows in winter.',
      ],
      use: [
        'Water: a plant uses 25 % of its water a day. Rain waters it; otherwise press F on it with a Watering Can (never runs out) or a Water Bottle (used up) for +50 %. A day at 0 % water, or 6 hours of frost, kills it.',
        'Check: stand next to a plant and the bottom bar shows its stage, the days until it is ripe and its water level.',
        'Harvest: press F on a ripe plant. Press F on a dead plant to clear it.',
        'Traps: Use a trap from your inventory and click a spot. Whatever steps on it gets caught or hurt.',
      ],
    },
  },
  CORPSE_SANITATION: {
    title: 'Corpse Ecology & Sanitation',
    category: 'Sanitation',
    instruction: 'Rotting corpses emit sickening miasma. Equip a shovel to bury corpses in graves, or burn them with a lighter.',
    hint: 'Living near rotting corpses causes sickness (+2.5/h) and stress. Keep your safe house sanitized.',
    target: 1,
  },
  SURVIVORS: {
    title: 'Survivors, Barter & Orders',
    category: 'Survivors',
    instruction: 'Approach friendly survivors and press T to trade. Recruit companions and issue orders (FOLLOW, STAY, GUARD, CARRY).',
    hint: 'Companions watch your back in combat and add +15 carry capacity when given the CARRY order.',
    target: 1,
  },
  MAP_RADIO: {
    title: 'Map Notes, Journal & Radio',
    category: 'Meta',
    instruction: 'Press M to open the Map and click to add custom notes. Press J for Journal and tune the radio at 06:00.',
    hint: 'The emergency radio broadcasts evacuation news, SOS survivor distress calls, and military supply air-drops.',
    target: 1,
  },
  SURVIVE: {
    title: 'Final Test — Night Defense',
    category: 'Challenge',
    instruction: 'Put your survival skills to the test! Defend against incoming zombies using combat, barricades, and tactics.',
    hint: 'Stay calm, keep your back to solid walls, manage your stamina, and prioritize eliminating fast Sprinters.',
    target: 20.0,
  },
  COMPLETED: {
    title: 'Master Survivor',
    category: 'Mastery',
    instruction: 'Tutorial complete! You have mastered all survival systems. You are ready to brave the apocalypse.',
    hint: 'Remember: death is only a matter of time. Survive as long as you can.',
    target: 1,
  },
};
