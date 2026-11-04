import { EN_MENU } from './en_menu';
import { EN_HUD } from './en_hud';
import { EN_PANELS } from './en_panels';
import { EN_GUIDE } from './en_guide';
import { EN_BODY } from './en_body';
import { EN_WORLD } from './en_world';

/**
 * English UI strings — the source of truth. Every other locale must carry the same
 * keys with the same `{placeholders}` (tests/i18n.test.ts). Data names (items, skills,
 * zombies ...) are NOT listed here: their English lives in the registries and the
 * `data.*` keys of other locales fall back to it (see i18n/data_names.ts).
 */
export const EN: Readonly<Record<string, string>> = { ...EN_MENU, ...EN_HUD, ...EN_PANELS, ...EN_BODY, ...EN_GUIDE, ...EN_WORLD };
