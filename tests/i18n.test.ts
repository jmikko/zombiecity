import { describe, it, expect, afterEach } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  format, placeholders, t, tOr, setLocale, getLocale, missingKeys, extraKeys, scanKeyUsage, unusedKeys, registerLocale, onLocaleChange,
} from '../src/core/i18n';
import { itemName, itemDesc } from '../src/i18n';
import { EN } from '../src/i18n/en';
import { ITEMS } from '../src/data/items_registry';
import { SKILLS, OCCUPATIONS, TRAITS } from '../src/data/skills_registry';
import { DIFFICULTIES } from '../src/sim/settings';
import { ZOMBIES } from '../src/data/zombies_registry';
import { VEHICLES } from '../src/data/vehicles_registry';
import { STRUCTURES } from '../src/data/structures_registry';
import { RANGED_RECIPES } from '../src/sim/entities/ranged_recipes';

const ROOT = join(__dirname, '..', 'src');
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

/** Namespaces whose keys only exist in non-English tables (English comes from registries / the sim text itself). */
const ENGLISH_KEYED = ['data.', 'prompt.', 'msg.'];
const isUiKey = (k: string): boolean => !ENGLISH_KEYED.some((p) => k.startsWith(p));

/** The game ships English only; a test locale proves the table checks still catch drift. */
const TEST_LOCALE: Record<string, string> = { 'menu.newGame': 'New game (test)', 'data.items.BaseballBat.name': 'Test Bat' };
registerLocale('qa', TEST_LOCALE);
const MISSING_ALLOWED: Record<string, readonly string[]> = { qa: Object.keys(EN).filter((k) => k !== 'menu.newGame') };
const TABLES: Record<string, Readonly<Record<string, string>>> = { qa: TEST_LOCALE };

afterEach(() => { setLocale('en'); });

describe('i18n core', () => {
  it('interpolates {name} params and leaves unknown ones verbatim', () => {
    expect(format('Hello {name}, {n} left', { name: 'Ana', n: 3 })).toBe('Hello Ana, 3 left');
    expect(format('Missing {who}', {})).toBe('Missing {who}');
    expect(format('No params')).toBe('No params');
    expect(format('{a}{a}', { a: 'x' })).toBe('xx');
  });

  it('selects plural branches with #, exact =N matches and nested params', () => {
    const tpl = '{n, plural, =0 {no items} one {# item for {who}} other {# items for {who}}}';
    expect(format(tpl, { n: 0, who: 'you' }, 'en')).toBe('no items');
    expect(format(tpl, { n: 1, who: 'you' }, 'en')).toBe('1 item for you');
    expect(format(tpl, { n: 5, who: 'you' }, 'en')).toBe('5 items for you');
    expect(placeholders(tpl)).toEqual(['n', 'who']);
  });

  it('falls back to English, then to the key; unknown locales fall back to English', () => {
    registerLocale('xx', { 'menu.newGame': 'X' });
    expect(setLocale('xx')).toBe('xx');
    expect(t('menu.newGame')).toBe('X');
    expect(t('menu.loadGame')).toBe(EN['menu.loadGame']);
    expect(t('no.such.key')).toBe('no.such.key');
    expect(tOr('data.items.Nope.name', 'Fallback')).toBe('Fallback');
    expect(setLocale('zz')).toBe('en');
    expect(getLocale()).toBe('en');
  });

  it('notifies listeners only on a real locale change', () => {
    let calls = 0;
    const off = onLocaleChange(() => calls++);
    setLocale('qa'); setLocale('qa'); setLocale('en');
    off();
    setLocale('qa');
    expect(calls).toBe(2);
  });

  it('the game is English: item names come from the registry', () => {
    expect(getLocale()).toBe('en');
    expect(t('menu.newGame')).toBe(EN['menu.newGame']);
    expect(itemName('BaseballBat')).toBe('Baseball Bat');
    expect(itemDesc('BaseballBat')).toBe(ITEMS.get('BaseballBat')!.description);
    expect(itemName('NotAnItem')).toBe('NotAnItem');
  });
});

describe('string tables', () => {
  for (const [code, table] of Object.entries(TABLES)) {
    it(`${code}: same UI keys as English (missing only via the allowlist, no extras)`, () => {
      const allowed = new Set(MISSING_ALLOWED[code] ?? []);
      expect(missingKeys(code).filter((k) => !allowed.has(k))).toEqual([]);
      expect(extraKeys(code).filter(isUiKey)).toEqual([]);
      for (const k of allowed) expect(k in EN, `allowlisted ${k} is not an English key`).toBe(true);
      expect(Object.keys(table).length).toBeGreaterThan(0);
    });

    it(`${code}: every key keeps the English {placeholders}`, () => {
      const bad = Object.keys(table).filter((k) => k in EN)
        .filter((k) => placeholders(EN[k] as string).join() !== placeholders(table[k] as string).join());
      expect(bad).toEqual([]);
    });

    it(`${code}: English-keyed entries point at real data / sim texts`, () => {
      const ids: Record<string, Set<string>> = {
        items: new Set(ITEMS.keys()), skills: new Set(SKILLS.map((s) => s.id)), occ: new Set(OCCUPATIONS.map((o) => o.id)),
        trait: new Set(TRAITS.map((x) => x.id)), diff: new Set(Object.keys(DIFFICULTIES)), zombies: new Set(Object.keys(ZOMBIES)),
        vehicles: new Set(Object.keys(VEHICLES)), structures: new Set(Object.keys(STRUCTURES)), recipes: new Set(RANGED_RECIPES.map((r) => r.id)), zlore: new Set(Object.keys(ZOMBIES)),
      };
      const bad = Object.keys(table).filter((k) => k.startsWith('data.')).filter((k) => {
        const [, kind, id, field] = k.split('.');
        return !ids[kind as string]?.has(id as string) || !field;
      });
      expect(bad).toEqual([]);
      for (const k of Object.keys(table).filter((k) => k.startsWith('prompt.') || k.startsWith('msg.'))) {
        expect(k.split('.').slice(1).join('.').length).toBeGreaterThan(0);
      }
    });
  }

  it('no English key is unused (literal t()/tk() keys or dynamic t(`prefix.${...}`) prefixes)', () => {
    const keys = new Set<string>();
    const direct = new Set<string>();
    const prefixes: string[] = [];
    // The string tables themselves list every key, so they never count as a use.
    const isTable = (p: string): boolean => p.includes(join('src', 'i18n')) && /[\\/][a-z]{2}(_\w+)?\.ts$/.test(p);
    for (const f of files(ROOT).filter((p) => !isTable(p))) {
      const src = readFileSync(f, 'utf8');
      const u = scanKeyUsage(src);
      u.keys.forEach((k) => keys.add(k));
      prefixes.push(...u.prefixes);
      for (const m of src.matchAll(/\bt\(\s*'([\w.\-]+)'/g)) direct.add(m[1] as string);
    }
    expect(unusedKeys(keys, prefixes)).toEqual([]);
    // ... and every literal t('key') exists in English (a typo would show the raw key).
    expect([...direct].filter((k) => !(k in EN))).toEqual([]);
  });
});

describe('i18n boundaries', () => {
  it('the sim, core and data never import the translation layer', () => {
    const headless = ['core', 'data', 'sim'].flatMap((d) => files(join(ROOT, d)));
    const bad = headless.filter((f) => /from\s+['"][^'"]*(\/i18n['"/]|core\/i18n|\.\/i18n['"])/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });

  it('view UI has no obviously hard-coded English labels in templates', () => {
    const ALLOW: readonly RegExp[] = [/^ZOMBIE CITY$/, /^Esc$/, /^W\/S$/, /^A\/D$/, /^LMB$/];
    const pats: RegExp[] = [
      /<(?:button|h[1-6]|th|label|option|summary|b)\b[^>]*>\s*([A-Z][a-z]+(?: [A-Za-z][a-z]+)*)\s*</g,
      /\b(?:title|placeholder)="([A-Z][a-z]+ [a-z][^"$]*)"/g,
      /\bbtn\(\s*'[\w-]+',\s*'([A-Z][^']*)'/g,
    ];
    const dir = join(ROOT, 'view', 'ui');
    const hits: string[] = [];
    for (const f of [...files(dir), join(ROOT, 'view', 'a11y', 'a11y_prefs.ts')]) {
      const src = readFileSync(f, 'utf8');
      for (const re of pats) {
        for (const m of src.matchAll(re)) {
          const text = (m[1] as string).trim();
          if (!ALLOW.some((a) => a.test(text))) hits.push(`${f.slice(ROOT.length + 1)}: ${text}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
