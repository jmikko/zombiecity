/**
 * The small whitelist of numeric constants a mod may scale. Difficulty
 * multipliers are folded into `difficultyOf()`; zombie multipliers are baked
 * into the zombie registry when the mod is applied. All default to 1 (vanilla).
 */

export const DIFFICULTY_TWEAKS = ['zombieDensity', 'lootMult', 'hordeMult', 'hungerMult', 'infectionMult', 'damageTakenMult'] as const;
export const ZOMBIE_TWEAKS = ['zombieSpeedMult', 'zombieHpMult', 'zombieHearingMult', 'zombieSightMult'] as const;
export type DifficultyTweak = typeof DIFFICULTY_TWEAKS[number];
export type ZombieTweak = typeof ZOMBIE_TWEAKS[number];
export type ModTweaks = Partial<Record<DifficultyTweak | ZombieTweak, number>>;

/** Allowed range per tweak (inclusive). */
export const TWEAK_RANGES: Record<DifficultyTweak | ZombieTweak, [number, number]> = {
  zombieDensity: [0.1, 5], lootMult: [0.1, 5], hordeMult: [0, 5], hungerMult: [0.1, 5], infectionMult: [0, 5], damageTakenMult: [0.1, 5],
  zombieSpeedMult: [0.25, 3], zombieHpMult: [0.25, 5], zombieHearingMult: [0, 3], zombieSightMult: [0, 3],
};

/** Product of every applied mod's difficulty tweaks (mutated only by the mod loader). */
export const DIFFICULTY_MULTS: Record<DifficultyTweak, number> = {
  zombieDensity: 1, lootMult: 1, hordeMult: 1, hungerMult: 1, infectionMult: 1, damageTakenMult: 1,
};

/** True while any difficulty multiplier differs from vanilla. */
export const difficultyTweaked = (): boolean => DIFFICULTY_TWEAKS.some((k) => DIFFICULTY_MULTS[k] !== 1);

export function resetTweaks(): void {
  for (const k of DIFFICULTY_TWEAKS) DIFFICULTY_MULTS[k] = 1;
}
