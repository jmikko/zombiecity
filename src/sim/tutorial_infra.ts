import type { StepDef } from './tutorial_steps';

/** Base-infrastructure pages of the tutorial: one page per system, each explained in full. */
export type InfraStep = 'PLUMBING_SINK' | 'GENERATOR_POWER' | 'SOLAR_POWER' | 'WIRE_GRID';

export const INFRA_STEP_DEFS: Record<InfraStep, StepDef> = {
  PLUMBING_SINK: {
    title: 'Plumbing — Running Water',
    category: 'Base Building',
    instruction: 'Take the supplies and walk East into the shelter to the kitchen sink on the North wall. Its rain barrel stands right above it on the top floor. Click [🚰 Plumb Facing Sink] (a copper pipe appears on the wall), then click [🫗 Fill Bottles at Sink].',
    hint: 'The city water is already off here, so the sink stays dry until you plumb it; the barrel upstairs starts full. Out in the county the taps run dry on day 4–8, and a barrel fills only while it rains, and only where rain can reach it.',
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
        'Stand next to the sink with Empty Bottles and press F (or click Fill on the Empty Bottle in your inventory). Every bottle becomes a clean Water Bottle: the sink filters the rainwater, so no boiling is needed. Bottles filled straight from a barrel are untreated and must be boiled.',
        'After the mains are off, each bottle takes one bottle of water from the barrel above, which holds up to 10. Press F at the barrel to see how much is left.',
        'Drinking leaves the Empty Bottle behind, so the same bottles can be refilled again and again.',
      ],
    },
  },
  GENERATOR_POWER: {
    title: 'Generators — Portable Power',
    category: 'Base Building',
    instruction: 'Walk to the yellow Generator just North-West of the shelter\'s front door. With Gasoline in your inventory press F to pour it in (repeat until it is nearly full), then press F again to start it.',
    hint: 'The city grid is already dead here, so lamps stay dark until a generator runs. Out in the county the power fails for good on day 3–6.',
    target: 1,
    guide: {
      what: 'A gasoline generator powers everything within 12 tiles of it, and every building that circle touches is powered throughout: lamps, fridges, freezers and electric stoves work as if the city grid were still on.',
      why: [
        'The county grid fails for good on day 3–6. After that a generator is how you get light, cooking and cold storage back.',
        'Lamps light powered rooms at night. Fridges slow food spoilage to ×0.25 and freezers to ×0.05. Electric stoves cook food and boil tainted water.',
        'Powered rooms are 6 degrees warmer indoors, which matters in the cold months.',
      ],
      build: [
        'Find a Generator in hardware stores, garages and workshops. It is heavy (22 kg).',
        'Click Set down in your inventory, then click a free floor tile near you. The yellow circle shows the 12 tiles it will power.',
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
    instruction: 'Take the supplies and click [☀️ Install Solar Panel]. A ghost panel follows your mouse with a yellow circle: that circle is the area it will power. Click a free spot near the shelter: as soon as the circle touches any part of it, the whole shelter has power.',
    hint: 'Power is not plugged in anywhere: whatever is inside the yellow 5-tile circle has electricity, and so does every building the circle touches, in every room and on every floor. Too far? Carry it further with Copper Wire (next page).',
    target: 1,
    guide: {
      what: 'A solar panel is a power source that never needs fuel. From 06:00 to 19:00 everything inside the 5-tile circle around it has electricity (lamps, fridges, freezers, electric stoves), any building that circle touches is powered throughout, and it feeds any Copper Wire node within 8 tiles.',
      why: [
        'Completely silent. Unlike a generator it never attracts zombies.',
        'No gasoline to find, carry or siphon. Ever.',
        'The catch: it only produces from 06:00 to 19:00 and stops in very heavy rain, so your lamps go dark at night unless a generator covers them.',
      ],
      build: [
        'Find Solar Panels in hardware stores (4.5 kg each).',
        'Click Install solar in your inventory, then click a free floor tile within reach. Green means it fits there, red says why not. Right-click or Esc cancels.',
        'The installation is permanent: it cannot be picked up again, so choose the spot carefully.',
      ],
      use: [
        'There is nothing to switch on. While the sun is up the 5-tile circle around the panel is powered, plus every building it touches.',
        'Face the panel to check it: the bottom bar says whether it is producing.',
        'Does the circle not reach the house? Lay Copper Wire from the panel toward it (next page).',
      ],
    },
  },
  WIRE_GRID: {
    title: 'Copper Wire — Power Lines',
    category: 'Base Building',
    instruction: 'Click [🔌 Lay Copper Wire Node] and click a tile within 8 tiles of your solar panel: a cable appears and glows yellow when power flows. Keep laying nodes, each within 8 tiles of the last, until a node’s yellow circle touches the shelter: from then on the whole shelter has power.',
    hint: 'You never wire into the house itself: as soon as the 5-tile circle of a live node touches any part of a building, the whole building has electricity, every room and every floor.',
    target: 1,
    guide: {
      what: 'Copper Wire carries power from a source to where you need it. Each spool installs one node, a relay post. Nodes link by cable to every source or node within 8 tiles, and a node with power lights up the 5-tile circle around it, exactly like a solar panel does. Any building that circle touches is powered throughout.',
      why: [
        'Carry power to places a generator or panel cannot reach: into a house, to another building or the far end of a large base.',
        'Keep the noisy generator in a shed far from your bed and still have lights at home.',
        'Combine sources: solar panels by day and a generator at night can feed the same line.',
      ],
      build: [
        'How to wire a house: 1) put a solar panel (or a running generator) outside. 2) Lay a node within 8 tiles of it: a cable appears between them. 3) Keep laying nodes toward the house, each within 8 tiles of the previous one. 4) Stop when a node’s circle touches the house: the bottom bar says "powers a building" while you place it. The node can stand outside, right by the wall.',
        'While placing, the ghost shows its 5-tile power circle and dashed cables to every node it will link to; yellow circles show what already has power.',
        'Copper Wire Spools come from hardware stores. They are light and stack, and one spool makes one node. Nodes are permanent.',
      ],
      use: [
        'There is nothing to switch on. While a source runs, power flows along the whole line at once and the cables glow.',
        'Face a node to check it: the bottom bar says "powered" or what it is missing.',
        'When the generator stops or the sun sets, the line goes dead with it.',
      ],
    },
  },
};
