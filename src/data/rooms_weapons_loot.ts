import { RANGED_LOOT_BY_ROOM } from './items_ranged';

export interface WeaponLootEntry {
  itemId: string;
  weight: number;
  min: number;
  max: number;
}

const L = (itemId: string, weight: number, min = 1, max = 1): WeaponLootEntry => ({ itemId, weight, min, max });

/**
 * Loot table distribution for weapons, ammunition, projectile gear, and specialized tools.
 */
export const WEAPON_LOOT_BY_ROOM: Record<string, readonly WeaponLootEntry[]> = {
  KITCHEN: [
    L('RollingPin', 1.5), L('CastIronSkillet', 1.2), L('BoningKnife', 1.5), L('ShatteredBottle', 1.0),
  ],
  BEDROOM: [
    L('MagnumRevolver', 0.2), L('MagnumAmmo', 0.5, 4, 12), L('Snubnose22', 0.4), L('Ammo22', 0.8, 10, 30),
    L('CricketBat', 0.8), L('StraightRazor', 0.6),
  ],
  LIVING_ROOM: [
    L('WalkingCane', 0.8), L('FirePoker', 0.7), L('PoolCue', 0.6), L('BilliardBallSock', 0.5),
  ],
  HARDWARE: [
    L('PickaxeHandle', 1.2), L('PipeWrench', 1.5), L('ClawHammer', 2.0), L('NailGun', 0.8),
    L('HedgeShears', 1.0), L('PruningSaw', 1.2), L('MasonryChisel', 1.5), L('Chainsaw', 0.3),
    L('ConcreteSaw', 0.3), L('RotaryLawnEdger', 0.4), L('LeafBlower', 0.5), L('ScaffoldingPipe', 0.8),
    L('RivetGun', 0.6), L('SteelRivets', 1.0, 10, 25),
  ],
  WORKSHOP: [
    L('AnvilHammer', 1.2), L('WarMaul', 0.5), L('TrenchClub', 0.8), L('CrashAxe', 0.6),
    L('LawnmowerBlade', 1.0), L('Pulaski', 0.8), L('PebbleBottle', 1.5), L('ChloramineBomb', 0.5),
    L('PropaneBomb', 0.4),
  ],
  GARAGE: [
    L('TireIron', 2.0), L('ExhaustPipe', 1.5), L('CarBatteryShockWhip', 0.5), L('GasolineCanTrap', 0.8),
    L('ConcreteBlock', 1.2),
  ],
  ARMORY: [
    L('MachinePistol', 1.2), L('CombatShotgun', 0.8), L('RiotBaton', 2.0), L('PepperGun', 1.0),
    L('PepperCanister', 1.5, 2, 4), L('RiotGasGun', 0.6), L('GasCanister', 1.0, 2, 4),
    L('Flashbang', 1.5, 1, 3), L('TacticalTomahawk', 1.2), L('Bayonet', 1.5),
  ],
  ARSENAL: [
    L('MarksmanRifle', 1.0), L('LightMachineGun', 0.4), L('BullpupRifle', 1.2), L('HeavyCrossbow', 0.8),
    L('CrossbowBolt', 2.0, 5, 15), L('ThermiteGrenade', 1.0, 1, 2), L('Longsword', 0.3),
    L('Broadsword', 0.4), L('Halberd', 0.3),
  ],
  CABIN: [
    L('LeverActionRifle', 0.6), L('CompoundBow', 0.8), L('RecurveBow', 1.0), L('Slingshot', 1.2),
    L('Arrow', 2.0, 4, 12), L('SteelBearing', 1.5, 10, 25), L('BowieKnife', 1.5), L('Kukri', 1.0),
    L('FellingAxe', 0.8), L('Hatchet', 1.5), L('IceAxe', 0.8), L('DeadfallTrap', 0.6),
  ],
  BARN: [
    L('Pitchfork', 2.0), L('HayHook', 1.8), L('GardenHoe', 1.5), L('Billhook', 1.2),
    L('CattleProd', 0.8), L('Parang', 0.8),
  ],
  WAREHOUSE: [
    L('ElectrifiedGrid', 0.5), L('Speargun', 0.6), L('SpearDart', 1.2, 2, 5), L('PikePole', 0.8),
    L('Harpoon', 0.7), L('PuntGun', 0.3), L('RebarSpike', 1.5),
  ],
  MOTEL_ROOM: [
    L('SawedOffShotgun', 0.4), L('StunGun', 0.8), L('Bullwhip', 0.5), L('SpikedBat', 0.6),
  ],
  DORM: [
    L('CricketMallet', 0.7),
  ],
  LOCKER_ROOM: [
    L('HockeyStick', 1.5), L('AluminiumBat', 1.5), L('BoatOar', 1.0),
  ],
  GAS_SHOP: [
    L('SignalFlare', 1.5, 1, 3), L('FlareGun', 0.5), L('FlareAmmo', 1.0, 2, 6),
  ],
  OFFICE: [
    L('BoxCutter', 1.5), L('Scalpel', 0.8), L('LinemanHookBlade', 1.0),
  ],
  NAVE: [
    L('FlintlockPistol', 0.5), L('LeadBalls', 1.0, 5, 15), L('Katana', 0.3), L('Wakizashi', 0.4),
    L('Gladius', 0.4), L('CavalrySaber', 0.4),
  ],
};

export function weaponLootFor(roomType: string): readonly WeaponLootEntry[] {
  return [...(WEAPON_LOOT_BY_ROOM[roomType] ?? []), ...(RANGED_LOOT_BY_ROOM[roomType] ?? [])];
}
