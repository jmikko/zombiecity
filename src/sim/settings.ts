/**
 * New-game settings chosen on the menu and stored in the GameState: game mode,
 * difficulty preset, custom sandbox options and the living-world flag.
 */
import { DIFFICULTY_MULTS, difficultyTweaked } from './mods/tweaks';

export type GameMode = 'SANDBOX' | 'CAMPAIGN' | 'DAILY_CHALLENGE';
export type DifficultyId = 'CASUAL' | 'SURVIVOR' | 'NIGHTMARE';

export interface Difficulty {
  id: DifficultyId;
  name: string;
  description: string;
  zombieDensity: number;   // multiplier on generated zombies
  lootMult: number;        // multiplier on loot stack sizes (and loot chance when < 1)
  hordeMult: number;       // number / size of roaming hordes
  hungerMult: number;      // hunger & thirst rates
  infectionMult: number;   // speed of zombie infection
  damageTakenMult: number; // wound severity from zombies
}

export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  CASUAL: {
    id: 'CASUAL', name: 'Casual', description: 'Fewer zombies, more loot, slower hunger and infection.',
    zombieDensity: 0.6, lootMult: 1.4, hordeMult: 0.6, hungerMult: 0.75, infectionMult: 0.6, damageTakenMult: 0.75,
  },
  SURVIVOR: {
    id: 'SURVIVOR', name: 'Survivor', description: 'The intended experience.',
    zombieDensity: 1, lootMult: 1, hordeMult: 1, hungerMult: 1, infectionMult: 1, damageTakenMult: 1,
  },
  NIGHTMARE: {
    id: 'NIGHTMARE', name: 'Nightmare', description: 'Twice the dead, scarce loot, big hordes. Bites kill fast.',
    zombieDensity: 1.8, lootMult: 0.7, hordeMult: 1.8, hungerMult: 1.2, infectionMult: 1.5, damageTakenMult: 1.2,
  },
};

export interface CustomSandboxOptions {
  zombieDensity?: number;
  sprinterRatio?: number;
  respawnRate?: number;
  powerShutoffDay?: number;
  waterShutoffDay?: number;
  lootRarity?: number;
  startingSeason?: 'AUTUMN' | 'WINTER' | 'SPRING' | 'SUMMER';
  hordeFrequency?: number;
}

export interface GameSettings {
  mode: GameMode;
  difficulty: DifficultyId;
  livingWorld: boolean;
  custom?: CustomSandboxOptions;
}

export const DEFAULT_SETTINGS: GameSettings = { mode: 'SANDBOX', difficulty: 'SURVIVOR', livingWorld: true };

export function difficultyOf(s: GameSettings | undefined): Difficulty {
  const preset = DIFFICULTIES[s?.difficulty ?? 'SURVIVOR'] ?? DIFFICULTIES.SURVIVOR;
  const base = s?.custom ? {
    ...preset,
    zombieDensity: s.custom.zombieDensity ?? preset.zombieDensity,
    lootMult: s.custom.lootRarity ?? preset.lootMult,
    hordeMult: s.custom.hordeFrequency ?? preset.hordeMult,
  } : preset;
  if (!difficultyTweaked()) return base;
  const m = DIFFICULTY_MULTS;
  return {
    ...base, zombieDensity: base.zombieDensity * m.zombieDensity, lootMult: base.lootMult * m.lootMult, hordeMult: base.hordeMult * m.hordeMult,
    hungerMult: base.hungerMult * m.hungerMult, infectionMult: base.infectionMult * m.infectionMult, damageTakenMult: base.damageTakenMult * m.damageTakenMult,
  };
}

/** Deterministic seed computed from date string YYYY-MM-DD for daily challenges. */
export function dailyChallengeSeed(dateString: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < dateString.length; i++) {
    hash ^= dateString.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
