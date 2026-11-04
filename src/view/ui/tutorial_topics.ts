import type { ZombieType } from '../../data/zombies_registry';
import type { TutorialCategory } from '../../sim/tutorial_steps';

export interface DirectionOption {
  id: string;
  label: string;
  dx: number;
  dy: number;
}

export const TRAINING_DIRECTIONS: DirectionOption[] = [
  { id: 'AHEAD', label: 'Ahead (Top of screen — Crisp)', dx: -1, dy: -1 },
  { id: 'RIGHT', label: 'Right (East)', dx: 1, dy: -1 },
  { id: 'BEHIND', label: 'Behind (Bottom of screen — Muffled)', dx: 1, dy: 1 },
  { id: 'LEFT', label: 'Left (West)', dx: -1, dy: 1 },
  { id: 'WALL', label: 'Behind Test Wall (Occluded)', dx: 1, dy: 0 },
];

export const ZOMBIE_TIPS: Record<ZombieType, string> = {
  SHAMBLER: 'Hollow, dragging moan. Standard slow rotter.',
  SPRINTER: 'Frenzied rabid snarl & panting. High threat: run or draw weapon!',
  BRUTE: 'Subterranean sub-bass roar & chest growl. Heavy juggernaut.',
  SCREAMER: 'Shrill weeping banshee flutter. Alerts nearby hordes if not silenced!',
  CRAWLER: 'Low raspy floor scrape & choking wheeze. Lurks below sightlines.',
  RIOT: 'Muffled, hollow groan trapped in a helmet visor. Resistant to blunt/blades.',
  BLOATER: 'Disgusting wet bubbling bile gurgles. Explodes into infectious bile!',
  STALKER: 'Chittering throat clicks & icy shadow hiss. Stealth predator.',
  SOLDIER: 'Harsh, choked military combat bark. Tactical armor.',
};

export const CATEGORY_ICONS: Record<TutorialCategory, string> = {
  Movement: '🏃',
  Stealth: '🤫',
  Vision: '👁️',
  Scavenging: '🔍',
  World: '🚪',
  Inventory: '🎒',
  Survival: '🍞',
  Medical: '🩹',
  Combat: '⚔️',
  Carpentry: '🔨',
  'Base Building': '⚡',
  Vehicles: '🚗',
  Wilderness: '🌾',
  Sanitation: '⚰️',
  Survivors: '🤝',
  Dog: '🐕',
  Meta: '🗺️',
  Challenge: '🧟',
  Mastery: '🏆',
};

const KEY_REGEX = /\b(WASD|Shift|Space|LMB|Left-Click|Right Mouse Button|Q\/E|Q|E|C|X|V|F|H|I|B|G|L|M|J|U|R)\b/g;

export function formatInstructionKeys(text: string): string {
  return text.replace(KEY_REGEX, '<kbd>$1</kbd>');
}
