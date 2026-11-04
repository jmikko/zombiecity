import { applyMods, validateMod, type ModApplyResult } from '../sim/mods';

/**
 * Installed mods, kept in localStorage (view only — the sim never reads
 * storage). Enabled mods are applied to the registries at boot and again
 * right before a game is started or loaded. Every storage access is guarded.
 */

const KEY = 'zc-mods-v1';
const MAX_MOD_BYTES = 1_000_000;

export interface InstalledMod {
  enabled: boolean;
  /** The manifest exactly as imported (re-validated whenever it is applied). */
  json: Record<string, unknown>;
}

let lastResult: ModApplyResult = { applied: [], rejected: [] };

export function installedMods(): InstalledMod[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as { list?: InstalledMod[] }).list : [];
    return Array.isArray(list) ? list.filter((m) => m && typeof m.json === 'object' && m.json !== null) : [];
  } catch {
    return [];
  }
}

function store(list: InstalledMod[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ list }));
    return true;
  } catch {
    return false;
  }
}

export const modIdOf = (m: InstalledMod): string => (typeof m.json.id === 'string' ? m.json.id : '?');

/** Apply every enabled mod (in list order) to the registries; remembers the result for the Mods screen. */
export function applyInstalledMods(): ModApplyResult {
  lastResult = applyMods(installedMods().filter((m) => m.enabled).map((m) => m.json));
  return lastResult;
}

export const lastApplyResult = (): ModApplyResult => lastResult;

/** Validate and install (or update, by id) a mod from JSON text. Returns errors, or [] on success. */
export function installModText(text: string): { errors: string[]; id?: string; updated?: boolean } {
  if (text.length > MAX_MOD_BYTES) return { errors: ['That file is too large for a mod (max 1 MB).'] };
  let json: unknown;
  try { json = JSON.parse(text); } catch (err) { return { errors: [`Not valid JSON: ${(err as Error).message}`] }; }
  const { mod, errors } = validateMod(json);
  if (!mod) return { errors };
  const list = installedMods();
  const i = list.findIndex((m) => modIdOf(m) === mod.id);
  const entry: InstalledMod = { enabled: i >= 0 ? list[i]!.enabled : true, json: json as Record<string, unknown> };
  if (i >= 0) list[i] = entry;
  else list.push(entry);
  if (!store(list)) return { errors: ['Could not save the mod: browser storage is full or blocked.'] };
  applyInstalledMods();
  return { errors: [], id: mod.id, updated: i >= 0 };
}

function edit(id: string, fn: (list: InstalledMod[], i: number) => void): void {
  const list = installedMods();
  const i = list.findIndex((m) => modIdOf(m) === id);
  if (i < 0) return;
  fn(list, i);
  store(list);
  applyInstalledMods();
}

export const setModEnabled = (id: string, on: boolean): void => edit(id, (l, i) => { l[i]!.enabled = on; });
export const removeMod = (id: string): void => edit(id, (l, i) => { l.splice(i, 1); });
/** Move a mod earlier (-1) or later (+1) in the load order. */
export const moveMod = (id: string, d: -1 | 1): void => edit(id, (l, i) => {
  const j = i + d;
  if (j < 0 || j >= l.length) return;
  [l[i], l[j]] = [l[j]!, l[i]!];
});
