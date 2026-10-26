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
  | 'PLUMBING_POWER'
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

export interface StepDef {
  title: string;
  category: TutorialCategory;
  instruction: string;
  hint: string;
  target: number;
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
  'PLUMBING_POWER',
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
    instruction: 'Open Inventory (I) to craft items (e.g. Spiked Bat, Splint, or Crate with hammer/nails/planks), and press G to lift and reposition furniture.',
    hint: 'You can lift crates, beds, and barricade doorways with heavy furniture to delay break-ins.',
    target: 1,
  },
  PLUMBING_POWER: {
    title: 'Plumbing & Electrical Grids',
    category: 'Base Building',
    instruction: 'Choose either method to complete this step:\n• Lay Wire (Instant): Click [🔌 Lay Copper Wire Node] to place electrical grid wiring!\n• Plumb Sink: Walk East into the shelter, stand by the North counter (under the upstairs rain barrel), and click [🚰 Plumb Facing Sink].',
    hint: 'Copper Wire links generators and solar panels to appliances up to 8 tiles away. Plumbing connects sinks to overhead rain barrels for endless clean water.',
    target: 1,
  },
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
    instruction: 'Use a trowel to till soil, sow seeds, and water plots. Place animal traps in grass to catch game.',
    hint: 'Farming and foraging provide renewable food for long-term survival when canned goods run dry.',
    target: 1,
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
