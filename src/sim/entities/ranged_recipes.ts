import type { SimContext } from '../context';
import type { Human } from '../game_state';
import type { Recipe } from './crafting';
import { furnitureByKey, furnitureDef } from '../../data/furniture_registry';
import { viewLevel } from './actor';
import { grantXp, skillLevel, type SkillsState } from './skills_tracker';

const skillsOf = (h: Human): SkillsState | null => ('skills' in h ? (h as { skills: SkillsState }).skills : null);

/** Primitive weapons, crude arrows and hand-loaded ammunition (reloading bench). */

export type RangedRecipeId = 'CRUDE_ARROWS' | 'SPEAR' | 'STONE_SPEAR' | 'RELOAD_9MM' | 'RELOAD_SHELLS';

/** Furniture key every ammo recipe has to be crafted next to. */
export const RELOADING_BENCH = 'RELOADING_BENCH';
export const BENCH_REACH = 2;

export const RANGED_RECIPES: readonly Recipe[] = [
  {
    id: 'CRUDE_ARROWS', name: 'Crude Arrows (×2)',
    inputs: [{ itemId: 'TreeBranch', count: 1 }, { itemId: 'SharpStone', count: 1 }, { itemId: 'Twine', count: 1 }],
    output: { itemId: 'Arrow', count: 2 },
  },
  {
    id: 'SPEAR', name: 'Spear',
    inputs: [{ itemId: 'TreeBranch', count: 1 }, { itemId: 'KitchenKnife', count: 1 }, { itemId: 'DuctTape', count: 1 }],
    output: { itemId: 'Spear', count: 1 },
  },
  {
    id: 'STONE_SPEAR', name: 'Crude Stone Spear',
    inputs: [{ itemId: 'TreeBranch', count: 1 }, { itemId: 'SharpStone', count: 1 }, { itemId: 'Twine', count: 1 }],
    output: { itemId: 'StoneSpear', count: 1 },
  },
  {
    id: 'RELOAD_9MM', name: 'Hand-load 9mm (×10)',
    inputs: [{ itemId: 'EmptyCasing', count: 10 }, { itemId: 'Gunpowder', count: 1 }, { itemId: 'ScrapMetal', count: 1 }],
    output: { itemId: 'Ammo9mm', count: 10 },
    bench: RELOADING_BENCH, skill: { id: 'Mechanics', level: 1 }, xp: 8,
  },
  {
    id: 'RELOAD_SHELLS', name: 'Hand-load shotgun shells (×6)',
    inputs: [{ itemId: 'EmptyCasing', count: 6 }, { itemId: 'Gunpowder', count: 1 }, { itemId: 'ScrapMetal', count: 1 }],
    output: { itemId: 'ShotgunShells', count: 6 },
    bench: RELOADING_BENCH, skill: { id: 'Mechanics', level: 2 }, xp: 10,
  },
];

/** Is furniture with this key within reach of the human (same floor)? */
export function nearFurniture(ctx: SimContext, h: Human, key: string, reach = BENCH_REACH): boolean {
  const a = h.actor;
  const z = viewLevel(a);
  const cx = Math.floor(a.pos.x);
  const cy = Math.floor(a.pos.y);
  for (let y = cy - reach; y <= cy + reach; y++) {
    for (let x = cx - reach; x <= cx + reach; x++) {
      if (furnitureDef(ctx.state.world.get('furnitureId', x, y, z))?.key === key) return true;
    }
  }
  return false;
}

/** Why this recipe cannot be made right now beyond its ingredients (null = it can). */
export function recipeBlocker(ctx: SimContext, h: Human, r: Recipe): string | null {
  if (r.skill) {
    const lvl = skillLevel(skillsOf(h), r.skill.id);
    if (lvl < r.skill.level) return `${r.name} needs ${r.skill.id} level ${r.skill.level} (you have ${lvl}).`;
  }
  if (r.bench && !nearFurniture(ctx, h, r.bench)) {
    return r.bench === RELOADING_BENCH ? `${r.name} must be made at a reloading bench (build one with a hammer).`
      : `${r.name} must be made next to a ${furnitureByKey(r.bench).name.toLowerCase()}.`;
  }
  return null;
}

/** Learn-by-doing XP for skilled recipes. */
export function recipeCrafted(h: Human, r: Recipe): void {
  const s = skillsOf(h);
  if (s && r.skill && r.xp) grantXp(s, r.skill.id, r.xp);
}
