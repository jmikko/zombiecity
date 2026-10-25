import type { ItemDef } from './item_types';

/**
 * Bladed melee weapons: axes, knives, swords, polearms, and motorized cutting tools.
 */
export const EDGED_ITEMS: ItemDef[] = [
  {
    id: 'Katana', name: 'Katana', category: 'WEAPON', weight: 1.3, value: 45, stackable: false,
    weapon: { kind: 'BLADE', damage: 2.4, range: 1.4, arcDeg: 95, swingTime: 0.7, maxHits: 2, knockdown: 0.3, soundRadius: 8 },
    maxCondition: 55, description: 'Folded-steel single-edged sword requiring two hands to deliver clean, effortless bisections and decapitations.',
  },
  {
    id: 'TacticalTomahawk', name: 'Tactical Tomahawk', category: 'WEAPON', weight: 0.8, value: 24, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.4, range: 1.05, arcDeg: 75, swingTime: 0.55, maxHits: 1, knockdown: 0.25, soundRadius: 8 },
    maxCondition: 70, description: 'Modern breaching axe featuring an ultra-fast swing recovery and a reverse-side spike for skull piercing.',
  },
  {
    id: 'CrashAxe', name: 'Crash Axe', category: 'WEAPON', weight: 1.4, value: 28, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.8, range: 1.15, arcDeg: 80, swingTime: 0.8, maxHits: 1, knockdown: 0.4, soundRadius: 8 },
    maxCondition: 90, description: 'Aircraft emergency egress tool designed to chop through aluminum fuselage, biting deep into armored zombies.',
  },
  {
    id: 'LawnmowerBlade', name: 'Lawnmower Blade', category: 'WEAPON', weight: 2.6, value: 12, stackable: false,
    weapon: { kind: 'BLADE', damage: 2.0, range: 1.35, arcDeg: 95, swingTime: 1.05, maxHits: 2, knockdown: 0.45, soundRadius: 9 },
    maxCondition: 50, description: 'Heavy, sharpened rotary steel bar converted into a broad, brutal two-handed cleaving sword.',
  },
  {
    id: 'BowieKnife', name: 'Bowie Knife', category: 'WEAPON', weight: 0.6, value: 16, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.15, range: 1.0, arcDeg: 65, swingTime: 0.48, maxHits: 1, knockdown: 0.1, soundRadius: 6 },
    maxCondition: 65, description: 'Large clip-point hunting knife suited for both quick defensive slashes and skinning wildlife.',
  },
  {
    id: 'Kukri', name: 'Survival Machete (Kukri)', category: 'WEAPON', weight: 1.2, value: 22, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.7, range: 1.2, arcDeg: 85, swingTime: 0.7, maxHits: 2, knockdown: 0.3, soundRadius: 8 },
    maxCondition: 60, description: 'Forward-curved heavy blade designed for clearing thick brush that channels heavy kinetic force into chops.',
  },
  {
    id: 'Parang', name: 'Parang', category: 'WEAPON', weight: 1.1, value: 20, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.6, range: 1.25, arcDeg: 90, swingTime: 0.75, maxHits: 2, knockdown: 0.25, soundRadius: 8 },
    maxCondition: 65, description: 'Thick-bellied jungle blade optimized for heavy wood chopping without binding in flesh or bone.',
  },
  {
    id: 'Wakizashi', name: 'Wakizashi', category: 'WEAPON', weight: 0.9, value: 35, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.4, range: 1.05, arcDeg: 75, swingTime: 0.45, maxHits: 1, knockdown: 0.15, soundRadius: 7 },
    maxCondition: 50, description: 'Short, companion-length Japanese blade ideal for lightning-fast indoor slicing where longer weapons catch on doorframes.',
  },
  {
    id: 'BoningKnife', name: 'Boning Knife', category: 'WEAPON', weight: 0.35, value: 9, stackable: false,
    weapon: { kind: 'BLADE', damage: 0.85, range: 0.9, arcDeg: 55, swingTime: 0.4, maxHits: 1, knockdown: 0.05, soundRadius: 6 },
    maxCondition: 25, description: 'Flexible, razor-sharp kitchen blade designed for separating flesh from bone with rapid, pinpoint punctures.',
  },
  {
    id: 'BoxCutter', name: 'Box Cutter / Utility Knife', category: 'WEAPON', weight: 0.15, value: 5, stackable: false,
    weapon: { kind: 'BLADE', damage: 0.75, range: 0.85, arcDeg: 50, swingTime: 0.35, maxHits: 1, knockdown: 0.02, soundRadius: 4 },
    maxCondition: 15, description: 'Disposable sliding razor used for fast, silent throat slashes against unaware targets, breaking quickly under stress.',
  },
  {
    id: 'Scalpel', name: 'Scalpel', category: 'WEAPON', weight: 0.1, value: 12, stackable: false,
    weapon: { kind: 'BLADE', damage: 0.85, range: 0.8, arcDeg: 45, swingTime: 0.3, maxHits: 1, knockdown: 0.02, soundRadius: 2 },
    maxCondition: 20, description: 'Surgical precision instrument delivering extreme critical damage to soft weak points with zero noise.',
  },
  {
    id: 'StraightRazor', name: 'Straight Razor', category: 'WEAPON', weight: 0.15, value: 8, stackable: false,
    weapon: { kind: 'BLADE', damage: 0.8, range: 0.85, arcDeg: 50, swingTime: 0.32, maxHits: 1, knockdown: 0.02, soundRadius: 3 },
    maxCondition: 30, description: 'Vintage folding grooming blade capable of blistering, silent cutting speeds with negligible reach.',
  },
  {
    id: 'LinemanHookBlade', name: "Lineman's Hook Blade", category: 'WEAPON', weight: 0.3, value: 10, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.0, range: 0.9, arcDeg: 60, swingTime: 0.45, maxHits: 1, knockdown: 0.2, soundRadius: 6 },
    maxCondition: 40, description: 'Curved utility blade used for stripping high-voltage wire insulation, adapted for hooking and tearing tendons.',
  },
  {
    id: 'FellingAxe', name: 'Felling Axe', category: 'WEAPON', weight: 3.5, value: 26, stackable: false,
    weapon: { kind: 'BLADE', damage: 2.5, range: 1.45, arcDeg: 90, swingTime: 1.25, maxHits: 2, knockdown: 0.55, soundRadius: 9 },
    maxCondition: 70, description: 'Full-sized forestry timber axe delivering unmatched woodcutting and splitting blows that fell trees and zombies alike.',
  },
  {
    id: 'Hatchet', name: 'Hatchet', category: 'WEAPON', weight: 1.1, value: 15, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.35, range: 1.1, arcDeg: 75, swingTime: 0.65, maxHits: 1, knockdown: 0.25, soundRadius: 8 },
    maxCondition: 60, description: 'Compact one-handed wilderness axe used for gathering firewood, building shelters, and quick defensive chops.',
  },
  {
    id: 'Pulaski', name: 'Mattock / Pulaski', category: 'WEAPON', weight: 3.2, value: 24, stackable: false,
    weapon: { kind: 'BLADE', damage: 2.1, range: 1.35, arcDeg: 85, swingTime: 1.1, maxHits: 2, knockdown: 0.5, soundRadius: 8 },
    maxCondition: 80, description: 'Wildland firefighting tool combining an axe blade and an adze for trenching earth and splitting tough targets.',
  },
  {
    id: 'IceAxe', name: 'Ice Axe (Mountaineering)', category: 'WEAPON', weight: 0.9, value: 20, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.3, range: 1.05, arcDeg: 65, swingTime: 0.55, maxHits: 1, knockdown: 0.2, soundRadius: 7 },
    maxCondition: 75, description: 'Lightweight alloy climbing pick designed to bite into hard ice, piercing through helmets and craniums.',
  },
  {
    id: 'Longsword', name: 'Medieval Longsword', category: 'WEAPON', weight: 2.0, value: 50, stackable: false,
    weapon: { kind: 'BLADE', damage: 2.5, range: 1.5, arcDeg: 95, swingTime: 0.85, maxHits: 2, knockdown: 0.35, soundRadius: 8 },
    maxCondition: 100, description: 'Rare historical museum weapon designed for two-handed thrusting, sweeping, and half-swording techniques.',
  },
  {
    id: 'CavalrySaber', name: 'Cavalry Saber', category: 'WEAPON', weight: 1.2, value: 35, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.7, range: 1.35, arcDeg: 90, swingTime: 0.65, maxHits: 2, knockdown: 0.2, soundRadius: 8 },
    maxCondition: 80, description: 'Curved single-edged military sword crafted for slashing cuts from horseback or sprint momentum.',
  },
  {
    id: 'Gladius', name: 'Gladius', category: 'WEAPON', weight: 1.1, value: 30, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.45, range: 1.1, arcDeg: 65, swingTime: 0.5, maxHits: 1, knockdown: 0.2, soundRadius: 7 },
    maxCondition: 85, description: 'Double-edged Roman shortsword designed for ruthless, compact thrusts inside tight defensive formations.',
  },
  {
    id: 'RebarSpike', name: 'Sharpened Rebar Spike', category: 'WEAPON', weight: 2.4, value: 8, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.5, range: 1.4, arcDeg: 60, swingTime: 0.8, maxHits: 1, knockdown: 0.3, soundRadius: 8 },
    maxCondition: 150, description: 'Length of construction rebar ground down against concrete to form a crude, indestructible stabbing spear.',
  },
  {
    id: 'Pitchfork', name: 'Pitchfork', category: 'WEAPON', weight: 2.2, value: 14, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.3, range: 1.7, arcDeg: 70, swingTime: 0.9, maxHits: 2, knockdown: 0.45, soundRadius: 8 },
    maxCondition: 50, description: 'Four-tined agricultural tool with long reach that keeps zombies pinned at bay while inflicting puncture wounds.',
  },
  {
    id: 'Billhook', name: 'Billhook', category: 'WEAPON', weight: 1.1, value: 12, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.4, range: 1.2, arcDeg: 80, swingTime: 0.7, maxHits: 1, knockdown: 0.5, soundRadius: 8 },
    maxCondition: 65, description: 'Traditional forestry pruning hook that catches limbs and drags stumbling walkers onto the ground.',
  },
  {
    id: 'HayHook', name: 'Hay Hook', category: 'WEAPON', weight: 0.7, value: 8, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.1, range: 0.9, arcDeg: 60, swingTime: 0.5, maxHits: 1, knockdown: 0.25, soundRadius: 7 },
    maxCondition: 70, description: 'Heavy steel hand-hook used in barns for moving bales, lethal when driven into cranial seams at close quarters.',
  },
  {
    id: 'HedgeShears', name: 'Hedge Shears', category: 'WEAPON', weight: 1.8, value: 15, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.6, range: 1.25, arcDeg: 70, swingTime: 0.85, maxHits: 1, knockdown: 0.35, soundRadius: 8 },
    maxCondition: 55, description: 'Two-handed landscaping shears capable of clamping down and severing zombie fingers, arms, or necks.',
  },
  {
    id: 'PruningSaw', name: 'Pruning Saw', category: 'WEAPON', weight: 0.6, value: 10, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.05, range: 0.95, arcDeg: 65, swingTime: 0.6, maxHits: 1, knockdown: 0.1, soundRadius: 8 },
    maxCondition: 45, description: 'Coarse, aggressively toothed hand saw that snags and shreds meat rather than delivering clean cuts.',
  },
  {
    id: 'GardenHoe', name: 'Garden Hoe', category: 'WEAPON', weight: 1.6, value: 12, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.2, range: 1.5, arcDeg: 75, swingTime: 0.85, maxHits: 1, knockdown: 0.35, soundRadius: 8 },
    maxCondition: 50, description: 'Long-handled farming implement delivering downward chopping force while maintaining safety distances.',
  },
  {
    id: 'Broadsword', name: 'Broadsword', category: 'WEAPON', weight: 1.7, value: 40, stackable: false,
    weapon: { kind: 'BLADE', damage: 2.1, range: 1.35, arcDeg: 90, swingTime: 0.75, maxHits: 2, knockdown: 0.3, soundRadius: 8 },
    maxCondition: 90, description: 'Heavy double-edged basket-hilted blade offering sturdy hand protection while slicing through clusters.',
  },
  {
    id: 'Bayonet', name: 'Bayonet', category: 'WEAPON', weight: 0.5, value: 18, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.3, range: 1.15, arcDeg: 60, swingTime: 0.5, maxHits: 1, knockdown: 0.15, soundRadius: 7 },
    maxCondition: 65, description: 'Military blade locked onto rifle barrels, converting empty long guns into functional stabbing polearms.',
  },
  {
    id: 'Halberd', name: 'Halberd', category: 'WEAPON', weight: 3.8, value: 45, stackable: false,
    weapon: { kind: 'BLADE', damage: 2.6, range: 1.85, arcDeg: 95, swingTime: 1.25, maxHits: 3, knockdown: 0.6, soundRadius: 9 },
    maxCondition: 90, description: 'Pole weapon combining an axe blade, spear point, and rear beak for versatile crowd management.',
  },
  {
    id: 'PikePole', name: 'Fire Department Pike Pole', category: 'WEAPON', weight: 2.8, value: 25, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.5, range: 1.9, arcDeg: 65, swingTime: 0.95, maxHits: 2, knockdown: 0.45, soundRadius: 8 },
    maxCondition: 80, description: 'Long fiberglass pole with a steel hook used for pulling down ceilings and impaling zombies from rooftops.',
  },
  {
    id: 'Harpoon', name: 'Harpoon', category: 'WEAPON', weight: 2.6, value: 28, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.7, range: 1.75, arcDeg: 65, swingTime: 0.9, maxHits: 1, knockdown: 0.5, soundRadius: 8 },
    maxCondition: 70, description: 'Barbed nautical spear fitted with line rings, designed to hook deep and retrieve or anchor thrashing targets.',
  },
  {
    id: 'MasonryChisel', name: 'Masonry Chisel', category: 'WEAPON', weight: 0.8, value: 10, stackable: false,
    weapon: { kind: 'BLADE', damage: 0.85, range: 0.85, arcDeg: 55, swingTime: 0.45, maxHits: 1, knockdown: 0.1, soundRadius: 6 },
    maxCondition: 100, description: 'Hardened cold steel chisel driven manually or struck with a hammer to punch cleanly through locked hardware.',
  },
  {
    id: 'ShatteredBottle', name: 'Shattered Bottle (Shiv)', category: 'WEAPON', weight: 0.2, value: 1, stackable: false,
    weapon: { kind: 'BLADE', damage: 1.2, range: 0.85, arcDeg: 50, swingTime: 0.35, maxHits: 1, knockdown: 0.05, soundRadius: 5 },
    maxCondition: 3, description: 'Broken glass bottleneck serving as a frantic single-use throat-stabber that breaks permanently after impact.',
  },
  {
    id: 'Chainsaw', name: 'Chainsaw', category: 'WEAPON', weight: 6.2, value: 65, stackable: false,
    weapon: { kind: 'BLADE', damage: 3.5, range: 1.3, arcDeg: 100, swingTime: 0.25, maxHits: 3, knockdown: 0.7, soundRadius: 70, ammoItem: 'Gasoline', magazine: 25, auto: true },
    maxCondition: 80, description: 'Two-stroke gas-powered forestry saw with a roaring spinning chain that shreds hordes while drinking gasoline.',
  },
  {
    id: 'ConcreteSaw', name: 'Industrial Concrete Saw', category: 'WEAPON', weight: 8.5, value: 70, stackable: false,
    weapon: { kind: 'BLADE', damage: 3.2, range: 1.25, arcDeg: 95, swingTime: 0.3, maxHits: 2, knockdown: 0.65, soundRadius: 65, ammoItem: 'Gasoline', magazine: 20, auto: true },
    maxCondition: 90, description: 'Heavy circular blade saw that chews through rebar, steel padlocks, and infected torsos with showering sparks.',
  },
  {
    id: 'RotaryLawnEdger', name: 'Rotary Lawn Edger', category: 'WEAPON', weight: 5.5, value: 35, stackable: false,
    weapon: { kind: 'BLADE', damage: 2.2, range: 1.35, arcDeg: 90, swingTime: 0.35, maxHits: 2, knockdown: 0.85, soundRadius: 55, ammoItem: 'Gasoline', magazine: 15, auto: true },
    maxCondition: 60, description: 'Gas-powered steel wheeled blade used to trim turf lines, repurposed for low sweeping attacks to sever zombie ankles.',
  },
];
