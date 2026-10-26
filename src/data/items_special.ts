import type { ItemDef } from './item_types';

/**
 * Throwables, chemical devices, improvised perimeter traps, and specialized power tools.
 */
export const SPECIAL_ITEMS: ItemDef[] = [
  {
    id: 'PropaneBomb', name: 'Propane Tank Bomb', category: 'THROWABLE', weight: 9.0, value: 25, stackable: false,
    throwable: { kind: 'MOLOTOV', range: 7 },
    description: 'Portable 20lb gas bottle rigged with road flares, creating a devastating concussive shockwave when shot.',
  },
  {
    id: 'GasolineCanTrap', name: 'Gasoline Can Trap', category: 'TOOL', weight: 2.0, value: 15, stackable: false,
    description: 'Sloshing fuel container punctured along doorways to coat the floor in volatile liquid awaiting an ignition spark.',
  },
  {
    id: 'Flashbang', name: 'Flashbang Grenade', category: 'THROWABLE', weight: 0.4, value: 20, stackable: true,
    throwable: { kind: 'FIRECRACKER', range: 14 },
    description: 'Non-lethal stun grenade delivering intense decibels and flash to incapacitate human marauders and stun specials.',
  },
  {
    id: 'ThermiteGrenade', name: 'Thermite Grenade', category: 'THROWABLE', weight: 0.8, value: 30, stackable: true,
    throwable: { kind: 'MOLOTOV', range: 12, heat: 2.5 },
    description: 'Military incendiary device burning at extreme temperatures to melt steel doors, engine blocks, and bio-hazards.',
  },
  {
    id: 'ChloramineBomb', name: 'Bleach & Ammonia Bomb', category: 'THROWABLE', weight: 0.7, value: 15, stackable: true,
    throwable: { kind: 'FIRECRACKER', range: 9 },
    description: 'Improvised chemical jar producing toxic chloramine vapor that forces living hostiles out of sealed structures.',
  },
  {
    id: 'ElectrifiedGrid', name: 'Electrified Fence Grid', category: 'TOOL', weight: 4.0, value: 35, stackable: false,
    description: 'Scavenged copper cabling linked to a gas generator that fries approaching zombies attempting to breach a perimeter.',
  },
  {
    id: 'DeadfallTrap', name: 'Deadfall Log Trap', category: 'TOOL', weight: 8.0, value: 20, stackable: false,
    description: 'Suspended heavy timber tied to a tripwire, crushing any group passing through narrow forest trails.',
  },
  {
    id: 'LeafBlower', name: 'Leaf Blower (Dust/Ash Blaster)', category: 'TOOL', weight: 4.5, value: 25, stackable: false,
    weapon: { kind: 'BLUNT', damage: 0.8, range: 1.4, arcDeg: 90, swingTime: 0.7, maxHits: 2, knockdown: 0.5, soundRadius: 40 },
    maxCondition: 50,
    description: 'Two-stroke utility blower modified to project blinding dry cement powder or hot ash into pursuing hordes.',
  },
  {
    id: 'SignalFlare', name: 'Emergency Signal Flare', category: 'TOOL', weight: 0.3, value: 10, stackable: true,
    description: 'Handheld magnesium road flare used to fend off infected afraid of open flame or illuminate blackouts.',
  },
  {
    id: 'PebbleBottle', name: 'Glass Bottle with Pebbles', category: 'THROWABLE', weight: 0.4, value: 4, stackable: true,
    throwable: { kind: 'FIRECRACKER', range: 12 },
    description: 'Low-cost throwable distraction that shatters loudly on concrete to guide wandering zombies toward traps.',
  },
];
