/** Public API of the headless mod loader (format: mods/README.md). */
export { validateMod, MOD_ID, CAR_ROOM } from './validate';
export { applyMods, resetMods, activeMods, activeStamps, type ModApplyResult } from './apply';
export { modsFingerprint, modStamp, modsMismatch, stampsFingerprint, canonicalJson, hashText } from './fingerprint';
export type { ModManifest, ModItem, ModRecipe, ModLoot, ModStamp, ModValidation, ModZombieStats } from './mod_types';
export type { ModTweaks } from './tweaks';
