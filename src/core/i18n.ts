/**
 * PURE, dependency-free i18n core (headless-safe: no DOM, no clocks, no randomness).
 * The sim never calls it — translation is a view concern and must never touch sim state.
 *
 * Tables are flat `key → template` maps registered per locale; English ('en') is the
 * source of truth and the fallback for any missing key. Template syntax:
 *  - `{name}` interpolates `params.name` (left verbatim when the param is missing);
 *  - plurals use an ICU subset: `{count, plural, =0 {no items} one {# item} other {# items}}`
 *    where `#` is the number; categories come from Intl.PluralRules for the active locale
 *    (en / fi: one | other). Branches may contain `{name}` placeholders.
 * Keys that are looked up dynamically are marked with `tk('literal.key')` (identity) so the
 * unused-key check (`scanKeyUsage` + `unusedKeys`) can still see them.
 */

export type Params = Readonly<Record<string, string | number>>;
export type StringTable = Readonly<Record<string, string>>;

export const FALLBACK_LOCALE = 'en';

const tables = new Map<string, StringTable>();
const listeners = new Set<(locale: string) => void>();
const requested = new Set<string>();
let current = FALLBACK_LOCALE;

export function registerLocale(code: string, table: StringTable): void {
  tables.set(code, table);
}

export function availableLocales(): string[] {
  return [...tables.keys()];
}

export function getLocale(): string {
  return current;
}

/** Switch locale (unknown codes fall back to English); listeners run only on a real change. */
export function setLocale(code: string): string {
  const next = tables.has(code) ? code : FALLBACK_LOCALE;
  if (next !== current) {
    current = next;
    for (const cb of listeners) cb(next);
  }
  return current;
}

/** Subscribe to locale changes; returns the unsubscribe function. */
export function onLocaleChange(cb: (locale: string) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** The raw template for `key` in `locale` (no fallback). */
export function lookup(key: string, locale = current): string | undefined {
  return tables.get(locale)?.[key];
}

/** Translate `key` (English fallback, then the key itself). */
export function t(key: string, params?: Params): string {
  requested.add(key);
  const tpl = lookup(key) ?? lookup(key, FALLBACK_LOCALE) ?? key;
  return format(tpl, params, current);
}

/** Translate a data key (item names ...) whose English text lives in a registry, not a table. */
export function tOr(key: string, fallback: string, params?: Params): string {
  const tpl = lookup(key) ?? lookup(key, FALLBACK_LOCALE) ?? fallback;
  return format(tpl, params, current);
}

/** Identity marker for a key looked up later (`t(def.labelKey)`), visible to `scanKeyUsage`. */
export function tk(key: string): string {
  return key;
}

export function pluralCategory(n: number, locale = current): string {
  try {
    return new Intl.PluralRules(locale).select(n);
  } catch {
    return n === 1 ? 'one' : 'other';
  }
}

/** Index of the `}` matching the `{` at `open`, or -1. */
function closing(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

const PLURAL_HEAD = /^\s*(\w+)\s*,\s*plural\s*,/;
const BRANCH = /^\s*(=\d+|zero|one|two|few|many|other)\s*\{/;

function branches(body: string): Map<string, string> {
  const out = new Map<string, string>();
  let rest = body;
  for (;;) {
    const m = BRANCH.exec(rest);
    if (!m) return out;
    const open = m[0].length - 1;
    const end = closing(rest, open);
    if (end < 0) return out;
    out.set(m[1] as string, rest.slice(open + 1, end));
    rest = rest.slice(end + 1);
  }
}

function expand(inner: string, params: Params | undefined, locale: string): string {
  const pm = PLURAL_HEAD.exec(inner);
  if (pm) {
    const raw = params?.[pm[1] as string];
    const n = Number(raw);
    const bs = branches(inner.slice(pm[0].length));
    const pick = bs.get(`=${n}`) ?? bs.get(pluralCategory(n, locale)) ?? bs.get('other') ?? '';
    return render(pick, params, locale, raw === undefined ? '#' : String(raw));
  }
  const name = inner.trim();
  const v = /^\w+$/.test(name) ? params?.[name] : undefined;
  return v === undefined ? `{${inner}}` : String(v);
}

function render(s: string, params: Params | undefined, locale: string, hash?: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (c === '{') {
      const end = closing(s, i);
      if (end < 0) return out + s.slice(i);
      out += expand(s.slice(i + 1, end), params, locale);
      i = end;
    } else if (c === '#' && hash !== undefined) out += hash;
    else out += c;
  }
  return out;
}

/** Fill a template: `{name}` params and `{n, plural, ...}` blocks. */
export function format(template: string, params?: Params, locale = current): string {
  return template.includes('{') ? render(template, params, locale) : template;
}

/** Sorted, de-duplicated parameter names a template uses (plural variables included). */
export function placeholders(template: string): string[] {
  const found = new Set<string>();
  const walk = (s: string): void => {
    for (let i = 0; i < s.length; i++) {
      if (s[i] !== '{') continue;
      const end = closing(s, i);
      if (end < 0) return;
      const inner = s.slice(i + 1, end);
      const pm = PLURAL_HEAD.exec(inner);
      if (pm) {
        found.add(pm[1] as string);
        for (const b of branches(inner.slice(pm[0].length)).values()) walk(b);
      } else if (/^\s*\w+\s*$/.test(inner)) found.add(inner.trim());
      i = end;
    }
  };
  walk(template);
  return [...found].sort();
}

/** English keys the locale lacks. */
export function missingKeys(locale: string): string[] {
  const own = tables.get(locale) ?? {};
  return Object.keys(tables.get(FALLBACK_LOCALE) ?? {}).filter((k) => !(k in own)).sort();
}

/** Keys the locale has that English does not (typos, stale keys). */
export function extraKeys(locale: string): string[] {
  const en = tables.get(FALLBACK_LOCALE) ?? {};
  return Object.keys(tables.get(locale) ?? {}).filter((k) => !(k in en)).sort();
}

/**
 * Keys a source file may use: every quoted dotted literal (`'menu.newGame'`, also inside
 * `t(cond ? 'a.b' : 'a.c')` or `tk('a.b')`) and the static prefix of dynamic lookups
 * (`t(\`menu.mode.${id}.name\`)` → 'menu.mode.'). Heuristic by design: stray dotted
 * literals that are not keys are harmless.
 */
export function scanKeyUsage(source: string): { keys: string[]; prefixes: string[] } {
  const keys = new Set<string>();
  const prefixes = new Set<string>();
  for (const m of source.matchAll(/['"]([a-z][\w-]*(?:\.[\w-]+)+)['"]/g)) keys.add(m[1] as string);
  for (const m of source.matchAll(/\b(?:t|tk|tOr)\(\s*`([\w.\-]*)\$\{/g)) prefixes.add(m[1] as string);
  return { keys: [...keys], prefixes: [...prefixes] };
}

/** English keys neither used literally nor covered by a dynamic prefix. */
export function unusedKeys(used: Iterable<string>, prefixes: readonly string[] = []): string[] {
  const u = new Set(used);
  return Object.keys(tables.get(FALLBACK_LOCALE) ?? {})
    .filter((k) => !u.has(k) && !prefixes.some((p) => p.length > 0 && k.startsWith(p))).sort();
}

/** Keys requested through `t()` this session (dev aid). */
export function requestedKeys(): ReadonlySet<string> {
  return requested;
}

/** Dev check: what the active locale is missing / has extra, and English keys not yet requested. */
export function i18nReport(locale = current): { locale: string; missing: string[]; extra: string[]; unrequested: string[] } {
  return { locale, missing: missingKeys(locale), extra: extraKeys(locale), unrequested: unusedKeys(requested) };
}
