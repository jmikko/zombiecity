import type { StepDef } from './tutorial_steps';

/** Base-infrastructure pages of the tutorial: one page per system, each explained in full. */
export type InfraStep = 'PLUMBING_SINK' | 'GENERATOR_POWER' | 'SOLAR_POWER' | 'WIRE_GRID';

export const INFRA_STEP_DEFS: Record<InfraStep, StepDef> = {
  PLUMBING_SINK: {
    title: 'Plumbing — Running Water',
    category: 'Base Building',
    instruction: 'Take the supplies and walk East into the shelter to the kitchen sink on the North wall. Its rain barrel stands right above it on the top floor. Click [🚰 Plumb Facing Sink] (a copper pipe appears on the wall), then click [🫗 Fill Bottles at Sink].',
    hint: 'The tutorial barrel starts full and the tutorial mains never shut off. Out in the county a tap runs dry on day 4–8, and a barrel fills only while it rains, and only where rain can reach it.',
    target: 1,
    guide: {
      what: 'Every kitchen sink has a tap that runs clean water while the city water mains work. Once the mains shut off, a plumbed sink keeps running: a pipe connects it to a Rain Collector Barrel on the floor above, and gravity feeds the rainwater through the tap, clean and safe to drink.',
      why: [
        'Clean water with no boiling. Water taken straight from a barrel, river or lake is Tainted and must be boiled on a stove or campfire.',
        'Keeps working after the mains shut off (day 4–8), when a toilet tank holds just 2 more bottles.',
        'Needs no power or fuel and makes no ongoing noise. The barrel refills itself whenever it rains.',
      ],
      build: [
        'Tool: a Pipe Wrench, in your inventory or in your hand.',
        'Sink: a Kitchen Sink (a counter with a steel basin and tap), found in kitchens, break rooms and cafeterias. A plain counter has no tap and cannot be plumbed.',
        'Barrel: a Rain Collector Barrel on the floor directly above the sink, or one tile beside that spot. Build one with a Hammer, 4 Wooden Planks and 1 Garbage Bag (Carpentry 2).',
        'Rain must reach the barrel: under open sky, or on the top floor, where the roof gutters drain into it. A barrel with another storey above it stays dry. Press F on a barrel to check.',
        'Face the sink and Use the Pipe Wrench (or the button below). A copper pipe now runs from the tap up through the ceiling. It is permanent, makes a little hammering noise (8 tiles) and gives +35 Carpentry XP.',
      ],
      use: [
        'Stand next to the sink with Empty Bottles, open Inventory (I) and click Fill on the Empty Bottle. Every bottle becomes a clean Water Bottle.',
        'After the mains are off, each bottle takes one bottle of water from the barrel above, which holds up to 10. Press F at the barrel to see how much is left.',
        'Drinking leaves the Empty Bottle behind, so the same bottles can be refilled again and again.',
      ],
    },
  },
  GENERATOR_POWER: {
    title: 'Generators — Portable Power',
    category: 'Base Building',
    instruction: 'Walk to the yellow Generator just North-West of the shelter\'s front door. With Gasoline in your inventory press F to pour it in (repeat until it is nearly full), then press F again to start it.',
    hint: 'In this tutorial the city grid is still running, so the lights already work. The generator is here so you can practise fuelling and starting one before the power dies for real.',
    target: 1,
    guide: {
      what: 'A gasoline generator powers everything within 12 tiles of it: lamps, fridges, freezers and electric stoves work as if the city grid were still on.',
      why: [
        'The county grid fails for good on day 3–6. After that a generator is how you get light, cooking and cold storage back.',
        'Lamps light powered rooms at night. Fridges slow food spoilage to ×0.25 and freezers to ×0.05. Electric stoves cook food and boil tainted water.',
        'Powered rooms are 6 degrees warmer indoors, which matters in the cold months.',
      ],
      build: [
        'Find a Generator in hardware stores, garages and workshops. It is heavy (22 kg).',
        'Use it from your inventory to set it down on the free floor tile you are facing.',
        'Fuel it: press F on it with Gasoline in your inventory. Each can adds 50 % fuel.',
      ],
      use: [
        'Press F to start or stop it. A full tank runs for 12 game hours (12 real minutes).',
        'Warning: a running generator hums loudly (20 tiles) every 6 seconds and draws zombies. Place it outside, away from where you sleep, and switch it off when you do not need it.',
        'When it is out of fuel, F picks it back up so you can move it.',
      ],
    },
  },
  SOLAR_POWER: {
    title: 'Solar Panels — Silent Daytime Power',
    category: 'Base Building',
    instruction: 'Take the supplies, face the tile where you want the panel (next to the shelter kitchen is ideal) and click [☀️ Install Solar Panel], or Use the Solar Panel from your inventory.',
    hint: 'Mount a panel beside your kitchen: the fridge and stove stay powered all day for free, and nothing hears it.',
    target: 1,
    guide: {
      what: 'A solar panel is a power source that never needs fuel. While the sun is up it powers everything within 5 tiles, and it can feed a Copper Wire line to carry that power further.',
      why: [
        'Completely silent. Unlike a generator it never attracts zombies.',
        'No gasoline to find, carry or siphon. Ever.',
        'The catch: it only produces from 06:00 to 19:00 and stops in very heavy rain, so your lamps go dark at night unless a generator covers them.',
      ],
      build: [
        'Find Solar Panels in hardware stores (4.5 kg each).',
        'Face the tile where you want it and Use it from your inventory. The installation is permanent: it cannot be picked up again, so choose the spot carefully.',
      ],
      use: [
        'There is nothing to switch on. During daylight everything within 5 tiles is powered.',
        'Lay Copper Wire within 8 tiles of the panel to carry its power further (next page).',
      ],
    },
  },
  WIRE_GRID: {
    title: 'Copper Wire — Power Lines',
    category: 'Base Building',
    instruction: 'Stand within 8 tiles of your solar panel (or 12 tiles of the running generator), face a tile and click [🔌 Lay Copper Wire Node]. Walk up to 8 tiles further and lay another to extend the line.',
    hint: 'Keep the noisy generator in a shed far from your bed and wire its power home: the zombies its hum attracts gather at the shed, not at your door.',
    target: 1,
    guide: {
      what: 'Each Copper Wire Spool installs one wire node, a relay on a power line. A node is live when it is within 12 tiles of a running generator, or within 8 tiles of a solar panel or another live node. Every live node powers everything within 5 tiles around it.',
      why: [
        'Carry power to places a generator or panel cannot reach: another building or the far end of a large base.',
        'Keep the generator far from where you sleep and still have lights at home.',
        'Combine sources: solar panels by day and a generator at night can feed the same line.',
      ],
      build: [
        'Copper Wire Spools come from hardware stores. They are light and stack, and one spool makes one node.',
        'Face a tile and Use the spool from your inventory (or the button below). Nodes are permanent.',
        'Plan the chain: keep each node within 8 tiles of the previous one, and start the first one near a power source.',
      ],
      use: [
        'There is nothing to switch on. While a source runs, power flows along the whole chain at once.',
        'When the generator stops or the sun sets, the line goes dead with it.',
      ],
    },
  },
};
