import { tOr } from '../core/i18n';
import { ITEMS } from '../data/items_registry';
import { SKILLS } from '../data/skills_registry';
import { ZOMBIES, type ZombieType } from '../data/zombies_registry';
import { VEHICLES } from '../data/vehicles_registry';
import { STRUCTURES, type StructureId } from '../data/structures_registry';

/**
 * Display names for registry data. The registries keep their English text (the sim and
 * saves use it); translations live under `data.<kind>.<id>.<field>` and fall back to the
 * registry's English, so mod items and untranslated entries still read correctly.
 */

export type DataKind = 'items' | 'skills' | 'occ' | 'trait' | 'diff' | 'zombies' | 'vehicles' | 'structures' | 'recipes';

export function dataText(kind: DataKind, id: string, field: string, english: string): string {
  return tOr(`data.${kind}.${id}.${field}`, english);
}

export function itemName(id: string): string {
  return dataText('items', id, 'name', ITEMS.get(id)?.name ?? id);
}

export function itemDesc(id: string): string {
  return dataText('items', id, 'desc', ITEMS.get(id)?.description ?? '');
}

export function skillName(id: string): string {
  return dataText('skills', id, 'name', SKILLS.find((s) => s.id === id)?.name ?? id);
}

export function zombieName(type: ZombieType): string {
  return dataText('zombies', type, 'name', ZOMBIES[type]?.name ?? type);
}

export function vehicleName(type: string): string {
  return dataText('vehicles', type, 'name', (VEHICLES as Record<string, { name: string } | undefined>)[type]?.name ?? type);
}

export function structureName(id: StructureId): string {
  return dataText('structures', id, 'name', STRUCTURES[id]?.name ?? id);
}
