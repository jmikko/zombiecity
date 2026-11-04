import type { ItemStack } from '../sim/entities/inventory';

export type AnimalType = 'DEER' | 'RABBIT' | 'FERAL_DOG' | 'CROW';

export interface AnimalDef {
  type: AnimalType;
  name: string;
  maxHealth: number;
  speed: number;
  radius: number;
  fleeRadius?: number;
  aggroRadius?: number;
  attackDamage?: number;
  soundRadius?: number;
  loot: ItemStack[];
}

export const ANIMALS: Record<AnimalType, AnimalDef> = {
  DEER: {
    type: 'DEER',
    name: 'White-tailed Deer',
    maxHealth: 30,
    speed: 4.4,
    radius: 0.4,
    fleeRadius: 14,
    loot: [
      { itemId: 'RawVenison', count: 2 },
      { itemId: 'AnimalHide', count: 1 },
    ],
  },
  RABBIT: {
    type: 'RABBIT',
    name: 'Wild Rabbit',
    maxHealth: 10,
    speed: 3.5,
    radius: 0.25,
    fleeRadius: 8,
    loot: [
      { itemId: 'RawRabbit', count: 1 },
      { itemId: 'AnimalHide', count: 1 },
    ],
  },
  FERAL_DOG: {
    type: 'FERAL_DOG',
    name: 'Feral Dog',
    maxHealth: 25,
    speed: 3.8,
    radius: 0.3,
    aggroRadius: 10,
    attackDamage: 12,
    loot: [
      { itemId: 'RawMeat', count: 1 },
      { itemId: 'AnimalHide', count: 1 },
    ],
  },
  CROW: {
    type: 'CROW',
    name: 'Crow',
    maxHealth: 5,
    speed: 5.0,
    radius: 0.2,
    fleeRadius: 6,
    soundRadius: 10,
    loot: [{ itemId: 'RawMeat', count: 1 }],   // only a crow your dog brings back can be butchered
  },
};
