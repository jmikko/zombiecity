import type { StepDef } from './tutorial_steps';

/** World-system pages of the tutorial (vehicles, farming, corpses, survivors, your dog, map & radio), each explained in full. */
export type WorldStep = 'VEHICLES' | 'WILDERNESS' | 'CORPSE_SANITATION' | 'SURVIVORS' | 'DOG_COMPANION' | 'MAP_RADIO';

export const WORLD_STEP_DEFS: Record<WorldStep, StepDef> = {
  VEHICLES: {
    title: 'Vehicles, Driving & Logistics',
    category: 'Vehicles',
    instruction: 'Walk to the parking lot south of the dais (you carry the keys). Press F next to a car to open its panel, then Z to get in. W / S accelerate and reverse, A / D steer, X honks. Slow down, then press Z (or F) to get out.',
    hint: 'Engines are loud and zombies follow the noise. Ram single zombies at speed, but never stop in a crowd: below a crawl they surround the car and pound it.',
    target: 1,
    guide: {
      what: 'Cars, pickups, vans, police cruisers and army trucks carry you across the county fast, and their trunk is extra storage that never weighs you down. They need fuel, a working engine, tires and battery, and either the key or hotwiring.',
      why: [
        'Cross the county in minutes instead of hours, and outrun any zombie.',
        'The trunk holds far more than your back can carry: a moving stash.',
        'A police cruiser has a siren that can be heard 120 tiles away: a lure that pulls hordes off your base.',
      ],
      build: [
        'Press F next to any vehicle to open its panel: fuel, the condition of engine, tires, body and battery, whether it is locked, its trunk, and buttons for every action. Each button says what it needs.',
        'No key? Hotwire it: Mechanics 2 and a Screwdriver. A failed try sparks loudly.',
        'Refuel: +20 litres per Gasoline Can. Siphon: a Fuel Siphon Hose drains a parked car into an Empty Bottle.',
        'Repair (+35 %, needs a Wrench): Engine Parts for the engine, a Car Tire, Scrap Metal for the body, a Car Battery. A flat battery can be jump-started with Jumper Cables next to a running vehicle or generator.',
        'Armor (Wrench): a cowcatcher (4 Scrap Metal) takes the sting out of ramming and crashes; window bars (2 Scrap Metal + 2 Planks) keep a swarm from breaking in.',
      ],
      use: [
        'Z gets in or out. W / S accelerate and reverse (the engine starts by itself), A / D steer, V switches the engine off, X honks (or toggles a police siren).',
        'Hitting zombies at speed knocks them flat; very fast crashes into walls hurt the people inside.',
        'Do not stop in a crowd: at a crawl the zombies pound the body, then the windows, then the passengers.',
        'You cannot get out while moving fast: brake first.',
      ],
    },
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
    instruction: 'Take the supplies (Shovel, Lighter). Spawn a test zombie and kill it. Then stand next to the body and press F: with a Shovel you bury it, with only a Lighter you burn it. You do not need to equip anything.',
    hint: 'Corpses rot: after 5 game days two rotting bodies within 3.5 tiles make you sick (+2.5 sickness an hour) and, indoors, stressed. Clear bodies from around your base.',
    target: 1,
    guide: {
      what: 'Every zombie you kill leaves a body that decays: fresh for 2 game days, bloated until day 5, rotting until day 10, then a skeleton. Rotting bodies give off a sickening miasma.',
      why: [
        'Two or more rotting bodies within 3.5 tiles raise your sickness by 2.5 an hour; indoors they also add stress.',
        'A base you defend piles up bodies at its doors: clean up after every fight.',
        'Burying trains Farming.',
      ],
      build: [
        'Bury: carry a Shovel or a Garden Trowel. It is quiet.',
        'Burn: carry a Lighter or Matches (or stand at a lit campfire or powered stove). It makes a little fire noise.',
        'Neither needs to be equipped: having it in your inventory is enough.',
      ],
      use: [
        'Stand next to a body: the bottom bar says how far it has rotted and what F will do ("Bury the rotting corpse").',
        'Press F. With a Shovel or Trowel you bury it, otherwise you burn it. Either way it is gone for good.',
        'The bodies of dead survivors are containers named "Body of …": search them for their gear instead.',
      ],
    },
  },
  SURVIVORS: {
    title: 'Survivors, Barter & Orders',
    category: 'Survivors',
    instruction: 'Click [Spawn Friendly Survivor] and press T next to them. Offer items to trade, or gift them items worth 25 or more and click Recruit. Then press T again to give your companion orders.',
    hint: 'Companions eat and drink from their own pack: use Swap items to hand them food and water, or their morale drops until they leave you.',
    target: 1,
    guide: {
      what: 'A few people are still out there: traders, cautious survivors who might join you, and raider gangs who will not. Press T next to anyone friendly to barter, recruit, or give orders.',
      why: [
        'Traders sell what you cannot find: they want your offer to be worth a bit more than their goods (traders ×1.15, cautious survivors ×1.5).',
        'Up to 2 companions fight beside you, can carry for you and keep watch at night.',
        'Raiders hunt you and call in their gang within 30 tiles. Keep your distance or fight on your terms.',
      ],
      build: [
        'Trade: press T, click Offer on your items and Want on theirs. When your offer covers their price, Propose trade.',
        'Recruit (cautious survivors only): offer gifts worth 25 or more (food, medicine, weapons), take nothing, and click Recruit.',
        'Companions: Swap items moves anything between you for free. Keep food and water in their pack: they eat and drink from it when hungry or thirsty.',
      ],
      use: [
        'Follow me: stays close and fights. Hold this spot: waits where they stand. Guard here: guards the spot where you stand, fights anything within 6 tiles and comes back.',
        'Keep watch: stays put and shakes you awake if zombies come within 12 tiles while you sleep. Carry packs: follows you and gives you +15 kg carry capacity.',
        'Stash in crate: walks to the nearest crate and empties their pack into it. Swap them your loot first.',
        'Morale (80 to start) drops while they are hungry, thirsty or have untreated wounds. Below 20 they leave.',
      ],
    },
  },
  DOG_COMPANION: {
    title: 'Taming & Keeping a Dog',
    category: 'Dog',
    instruction: 'Click [Call a Stray Dog]: you get Dog Food and a stray trots over. Press F next to it to feed it, wait a few seconds, and feed it again: 3 meals and it is your dog. Then press C to sneak and F to pet it, or press F to tell it to stay.',
    hint: 'Out in the county a stray charges you: hold your ground with Dog Food or Raw Meat and press F as it arrives. Dogs in a pack never come to you.',
    target: 1,
    guide: {
      what: 'Lone stray dogs roam the county and wander near you every 8 game hours while you have none. Three meals turn one into your dog: it follows you, barks when the dead come near and bites anything that goes for you. You can keep one dog at a time.',
      why: [
        'An early warning: your dog barks when zombies come within 14 tiles, even while you look the other way.',
        'Company: a dog of yours within 15 tiles keeps loneliness away, and petting it eases stress, unhappiness and boredom.',
        'A hunter and tracker: it fetches rabbits and crows, harries deer, and sniffs out wounded game or a group of zombies.',
      ],
      build: [
        'Carry Canned Dog Food (barns, cabins) or Raw Meat, and find a lone stray (no other dog within 12 tiles).',
        'Press F next to it to feed it. Feed it 3 times, at least 10 seconds apart, within 4 minutes; otherwise it forgets you and you start over.',
        'Fed strays leave you alone while they learn to trust you.',
      ],
      use: [
        'F: stay / follow, or call it back from an order. F with food feeds it once it is hungry: it needs a meal every game day, or its morale drops and it runs away.',
        'Sneak + F (or the action menu, Tab) pets it: once a game hour, when it is fed and no zombie is within 10 tiles.',
        'Action menu (Tab) orders: Track leads you to wounded game, deer or rabbits, or a zombie group; Hunt chases small game and drops the kill at your feet. A hungry dog does neither.',
        'Get into a vehicle and a following dog runs over and jumps in with you (not while the car is moving); it hops out when you get out.',
        'Zombies can kill your dog. Losing it hurts like losing a friend.',
      ],
    },
  },
  MAP_RADIO: {
    title: 'Map Notes, Journal & Radio',
    category: 'Meta',
    instruction: 'Press M for the map and click anywhere on it to drop a note (click a note again to remove it; 📌 Note marks where you stand). Press J for the journal. Take the radio supplies and click Listen on the Emergency Radio in your inventory.',
    hint: 'Loud noises (gunshots, alarms, sirens) show on the map for a while: that is where the zombies are heading too.',
    target: 1,
    guide: {
      what: 'The map (M) shows the county road atlas and everything you have seen, your notes, and the last loud noises. The journal (J) keeps your objective, the campaign log and a field guide. The Emergency Radio picks up broadcasts and distress calls.',
      why: [
        'Mark safe houses, loot, cars and danger so you can find them again.',
        'The map shows recent loud noises: where gunfire or alarms just pulled every zombie in earshot.',
        'The radio brings missions: survivors calling for help, and in the campaign the evacuation broadcast.',
      ],
      build: [
        'Map: click an empty spot to add a note, click a note to remove it, 📌 Note marks your position. 1× / 2× / 4× zoom.',
        'Radio: find an Emergency Radio (houses, police, the military) and click Listen in your inventory.',
      ],
      use: [
        'Distress calls: now and then listening picks up a MAYDAY. A marker appears on the map where survivors are trapped by zombies. Clear the zombies around them to rescue them for medicine and ammo, and a new friend to trade with.',
        'Campaign: the emergency broadcast plays at dawn (06:00–09:00) from day 2 and tells you where to go next.',
        'Nothing but static? Try again later.',
      ],
    },
  },
};
