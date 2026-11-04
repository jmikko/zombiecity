import { registerLocale } from '../core/i18n';
import { EN } from './en';
import { FI } from './fi';

/**
 * View-side entry point for translations: registers the string tables (importing this
 * module is enough) and re-exports the core API plus data-name helpers. Never imported
 * by src/sim — translation must not touch sim state or save hashes.
 */

registerLocale('en', EN);
registerLocale('fi', FI);

export interface Language { id: string; name: string; }

/** Languages offered in Settings, each named in its own language. */
export const LANGUAGES: readonly Language[] = [
  { id: 'en', name: 'English' },
  { id: 'fi', name: 'Suomi' },
];

export { t, tOr, tk, getLocale, setLocale, onLocaleChange, i18nReport } from '../core/i18n';
export { clockText } from './time_text';
export { itemName, itemDesc, dataText, skillName, zombieName, vehicleName, structureName } from './data_names';
