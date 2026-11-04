/**
 * A tiny declarative schema checker for mod JSON: strict (unknown fields are
 * errors), with every message prefixed by the JSON path of the bad value.
 */

export type FieldSpec =
  | { t: 'num'; min: number; max: number; int?: boolean; req?: boolean }
  | { t: 'str'; max: number; re?: RegExp; hint?: string; req?: boolean }
  | { t: 'bool'; req?: boolean }
  | { t: 'enum'; values: readonly string[]; req?: boolean }
  | { t: 'item'; req?: boolean }                      // id of a known item
  | { t: 'obj'; spec: ObjSpec; req?: boolean }
  | { t: 'list'; of: FieldSpec; max: number; min?: number; req?: boolean }
  | { t: 'any'; req?: boolean };                      // checked by dedicated code
export type ObjSpec = Record<string, FieldSpec>;

export interface CheckCtx {
  errors: string[];
  knownItem(id: string): boolean;
}

export const fail = (c: CheckCtx, path: string, msg: string): void => { c.errors.push(`${path || '(root)'}: ${msg}`); };

export const join = (path: string, key: string | number): string =>
  typeof key === 'number' ? `${path}[${key}]` : path ? `${path}.${key}` : key;

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const describe = (v: unknown): string => v === null ? 'null' : Array.isArray(v) ? 'a list' : typeof v === 'string' ? `"${v.slice(0, 40)}"` : typeof v === 'object' ? 'an object' : String(v);

/** Edit distance, for "did you mean" hints on misspelt fields and ids. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1]!.toLowerCase() === b[j - 1]!.toLowerCase() ? 0 : 1));
      prev = cur;
    }
  }
  return d[b.length]!;
}

/** " (did you mean X?)" when a candidate is close enough, else "". */
export function suggest(word: string, candidates: Iterable<string>): string {
  let best = '';
  let bestD = Math.max(2, Math.floor(word.length / 4)) + 1;
  for (const c of candidates) { const dd = distance(word, c); if (dd < bestD) { bestD = dd; best = c; } }
  return best ? ` (did you mean "${best}"?)` : '';
}

/** Validate one value against a field spec. */
export function checkField(c: CheckCtx, v: unknown, f: FieldSpec, path: string): void {
  switch (f.t) {
    case 'any': return;
    case 'num':
      if (typeof v !== 'number' || !Number.isFinite(v)) fail(c, path, `must be a number, got ${describe(v)}`);
      else if (f.int && !Number.isInteger(v)) fail(c, path, `must be a whole number, got ${v}`);
      else if (v < f.min || v > f.max) fail(c, path, `must be between ${f.min} and ${f.max}, got ${v}`);
      return;
    case 'str':
      if (typeof v !== 'string') fail(c, path, `must be text, got ${describe(v)}`);
      else if (f.req && !v.trim()) fail(c, path, 'must not be empty');
      else if (v.length > f.max) fail(c, path, `is too long (max ${f.max} characters)`);
      else if (f.re && !f.re.test(v)) fail(c, path, `"${v}" ${f.hint ?? 'has an invalid format'}`);
      return;
    case 'bool':
      if (typeof v !== 'boolean') fail(c, path, `must be true or false, got ${describe(v)}`);
      return;
    case 'enum':
      if (typeof v !== 'string' || !f.values.includes(v)) {
        fail(c, path, `must be one of ${f.values.join(', ')}; got ${describe(v)}${typeof v === 'string' ? suggest(v, f.values) : ''}`);
      }
      return;
    case 'item':
      if (typeof v !== 'string') fail(c, path, `must be an item id, got ${describe(v)}`);
      else if (!c.knownItem(v)) fail(c, path, `unknown item "${v}" (not in the game or this mod)`);
      return;
    case 'obj':
      checkObject(c, v, f.spec, path);
      return;
    case 'list':
      if (!Array.isArray(v)) { fail(c, path, `must be a list, got ${describe(v)}`); return; }
      if (v.length < (f.min ?? 0)) fail(c, path, `needs at least ${f.min} entr${f.min === 1 ? 'y' : 'ies'}`);
      if (v.length > f.max) { fail(c, path, `has too many entries (max ${f.max})`); return; }
      v.forEach((it, i) => checkField(c, it, f.of, join(path, i)));
  }
}

/** Validate an object: required fields present, no unknown fields, each field valid. */
export function checkObject(c: CheckCtx, v: unknown, spec: ObjSpec, path: string): v is Record<string, unknown> {
  if (!isObj(v)) { fail(c, path, `must be an object, got ${describe(v)}`); return false; }
  const allowed = Object.keys(spec);
  for (const k of Object.keys(v)) {
    if (!(k in spec)) fail(c, join(path, k), `unknown field${suggest(k, allowed)} — allowed: ${allowed.join(', ')}`);
  }
  for (const k of allowed) {
    const f = spec[k]!;
    if (v[k] === undefined) { if (f.req) fail(c, join(path, k), 'is required'); continue; }
    checkField(c, v[k], f, join(path, k));
  }
  return true;
}
