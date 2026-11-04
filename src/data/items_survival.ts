import type { ItemDef } from './item_types';

/** Survival gear for break-ins and escapes. */
export const SURVIVAL_ITEMS: ItemDef[] = [
  {
    id: 'Ladder', name: 'Wooden Ladder', category: 'TOOL', weight: 6, value: 10, stackable: false,
    description: 'Lean it on an outside wall (Use) to climb into an open window above. Zombies can\'t climb it.',
  },
];
