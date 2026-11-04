import { registerLocale } from '../core/i18n';
import { EN } from './en';

/**
 * View-side entry point for UI text (English only): registers the string table (importing this
 * module is enough) and re-exports the core API plus data-name helpers. Never imported
 * by src/sim — translation must not touch sim state or save hashes.
 */

registerLocale('en', EN);

export { t, tOr, tk, getLocale, setLocale, onLocaleChange, i18nReport } from '../core/i18n';
export { clockText } from './time_text';
export { itemName, itemDesc, dataText, skillName, zombieName, vehicleName, structureName } from './data_names';
