/**
 * Drivable vehicle definitions and statistics.
 */

export type VehicleType = 'SEDAN' | 'PICKUP' | 'VAN' | 'POLICE_CRUISER' | 'ARMY_TRUCK';

export interface VehicleDef {
  type: VehicleType;
  name: string;
  maxSpeed: number;        // forward tiles / sim second (10..14)
  reverseSpeed: number;    // reverse tiles / sim second (3..5)
  acceleration: number;    // tiles / sim second²
  turnSpeed: number;       // radians / sim second
  mass: number;            // kg
  trunkCapacity: number;   // extra carry weight in trunk
  fuelCapacity: number;    // liters / fuel units
  fuelConsumption: number; // fuel per tile traveled
  hasSiren: boolean;
  color: number;
  width: number;           // bounding box size in tiles
  length: number;
}

export const VEHICLES: Record<VehicleType, VehicleDef> = {
  SEDAN: {
    type: 'SEDAN',
    name: 'Sedan',
    maxSpeed: 12.0,
    reverseSpeed: 4.0,
    acceleration: 7.5,
    turnSpeed: 2.5,
    mass: 1400,
    trunkCapacity: 45,
    fuelCapacity: 50,
    fuelConsumption: 0.02,
    hasSiren: false,
    color: 0x3b5a82,
    width: 1.4,
    length: 2.4,
  },
  PICKUP: {
    type: 'PICKUP',
    name: 'Pickup Truck',
    maxSpeed: 11.0,
    reverseSpeed: 3.5,
    acceleration: 6.5,
    turnSpeed: 2.2,
    mass: 2000,
    trunkCapacity: 100,
    fuelCapacity: 70,
    fuelConsumption: 0.03,
    hasSiren: false,
    color: 0x8a3a30,
    width: 1.5,
    length: 2.6,
  },
  VAN: {
    type: 'VAN',
    name: 'Cargo Van',
    maxSpeed: 10.0,
    reverseSpeed: 3.0,
    acceleration: 5.5,
    turnSpeed: 2.0,
    mass: 2200,
    trunkCapacity: 140,
    fuelCapacity: 75,
    fuelConsumption: 0.035,
    hasSiren: false,
    color: 0xc8c8c4,
    width: 1.6,
    length: 2.8,
  },
  POLICE_CRUISER: {
    type: 'POLICE_CRUISER',
    name: 'Police Cruiser',
    maxSpeed: 14.0,
    reverseSpeed: 4.5,
    acceleration: 9.0,
    turnSpeed: 2.8,
    mass: 1600,
    trunkCapacity: 50,
    fuelCapacity: 55,
    fuelConsumption: 0.025,
    hasSiren: true,
    color: 0x1c1e24,
    width: 1.4,
    length: 2.5,
  },
  ARMY_TRUCK: {
    type: 'ARMY_TRUCK',
    name: 'Military Transport',
    maxSpeed: 10.5,
    reverseSpeed: 3.0,
    acceleration: 5.0,
    turnSpeed: 1.8,
    mass: 3500,
    trunkCapacity: 160,
    fuelCapacity: 100,
    fuelConsumption: 0.045,
    hasSiren: false,
    color: 0x4a5438,
    width: 1.8,
    length: 3.2,
  },
};
