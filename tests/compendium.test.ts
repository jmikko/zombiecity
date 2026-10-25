import { describe, it, expect } from 'vitest';
import { ZOMBIE_TYPES } from '../src/data/zombies_registry';
import { ITEMS } from '../src/data/items_registry';
import {
  getZombieGuide, getAllItemsList, searchItems, matchesGroup,
} from '../src/view/ui/compendium_data';

describe('Survival Field Guide & Compendium Data', () => {
  it('every zombie type has complete tactical dossier and guide lore', () => {
    expect(ZOMBIE_TYPES.length).toBe(9);
    for (const type of ZOMBIE_TYPES) {
      const g = getZombieGuide(type);
      expect(g.def).toBeDefined();
      expect(g.threatRating).toBeGreaterThanOrEqual(1);
      expect(g.threatRating).toBeLessThanOrEqual(5);
      expect(g.threatLabel.length).toBeGreaterThan(0);
      expect(g.tacticalRole.length).toBeGreaterThan(0);
      expect(g.primaryThreat.length).toBeGreaterThan(0);
      expect(g.fieldAdvice.length).toBeGreaterThan(0);
      expect(g.icon.length).toBeGreaterThan(0);
    }
  });

  it('all items in the registry are searchable and indexed', () => {
    const all = getAllItemsList();
    expect(all.length).toBe(ITEMS.size);
    expect(all.length).toBeGreaterThan(30);

    // Should be sorted alphabetically
    for (let i = 1; i < all.length; i++) {
      expect((all[i - 1]?.name ?? '').localeCompare(all[i]?.name ?? '')).toBeLessThanOrEqual(0);
    }
  });

  it('filters items accurately by category groups', () => {
    const weapons = searchItems('', 'WEAPONS');
    expect(weapons.some((i) => i.id === 'BaseballBat')).toBe(true);
    expect(weapons.some((i) => i.id === 'Pistol9mm')).toBe(true);
    expect(weapons.some((i) => i.id === 'Apple')).toBe(false);

    const armor = searchItems('', 'ARMOR');
    expect(armor.some((i) => i.wear !== undefined)).toBe(true);

    const medical = searchItems('', 'MEDICAL');
    expect(medical.some((i) => i.id === 'Bandage')).toBe(true);
    expect(medical.some((i) => i.id === 'Disinfectant')).toBe(true);
    expect(medical.some((i) => i.id === 'SutureNeedle')).toBe(true);

    const food = searchItems('', 'FOOD');
    expect(food.some((i) => i.id === 'CannedBeans')).toBe(true);
    expect(food.some((i) => i.id === 'WaterBottle')).toBe(true);

    const tools = searchItems('', 'TOOLS');
    expect(tools.some((i) => i.id === 'Hammer')).toBe(true);
    expect(tools.some((i) => i.id === 'WoodenPlank')).toBe(true);

    const books = searchItems('', 'BOOKS');
    expect(books.some((i) => i.category === 'LITERATURE')).toBe(true);
  });

  it('searches items by name or description', () => {
    const batSearch = searchItems('baseball', 'ALL');
    expect(batSearch.length).toBe(1);
    expect(batSearch[0]?.id).toBe('BaseballBat');

    const sutureSearch = searchItems('suture', 'ALL');
    expect(sutureSearch.length).toBeGreaterThanOrEqual(1);

    const emptySearch = searchItems('xyznonexistentitem12345', 'ALL');
    expect(emptySearch.length).toBe(0);
  });

  it('matchesGroup classifies item categories correctly', () => {
    const bat = ITEMS.get('BaseballBat')!;
    expect(matchesGroup(bat, 'WEAPONS')).toBe(true);
    expect(matchesGroup(bat, 'FOOD')).toBe(false);

    const apple = ITEMS.get('Apple')!;
    expect(matchesGroup(apple, 'FOOD')).toBe(true);
    expect(matchesGroup(apple, 'WEAPONS')).toBe(false);
  });
});
