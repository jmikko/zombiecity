import type { ModManifest, ModStamp } from './mod_types';

/**
 * Deterministic identity of a set of mods: id@version plus a content hash of
 * the validated manifest (canonical JSON: sorted keys, no whitespace).
 */

export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

/** 64-bit FNV-style hash of a string as 16 hex digits (same scheme as hashState). */
export function hashText(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export const modStamp = (m: ModManifest): ModStamp => ({ id: m.id, version: m.version, hash: hashText(canonicalJson(m)) });

/** "id@version#hash,..." in load order ("" = vanilla). */
export function modsFingerprint(mods: readonly ModManifest[]): string {
  return stampsFingerprint(mods.map(modStamp));
}

export const stampsFingerprint = (stamps: readonly ModStamp[]): string =>
  stamps.map((s) => `${s.id}@${s.version}#${s.hash}`).join(',');

const label = (s: ModStamp): string => `${s.id} ${s.version}`;

/** A friendly warning when a save was made with other mods than the ones active now (null = same set). */
export function modsMismatch(saved: readonly ModStamp[] | undefined, active: readonly ModStamp[]): string | null {
  const was = saved ?? [];
  if (stampsFingerprint(was) === stampsFingerprint(active)) return null;
  const missing = was.filter((s) => !active.some((a) => a.id === s.id));
  const extra = active.filter((a) => !was.some((s) => s.id === a.id));
  const changed = was.filter((s) => active.some((a) => a.id === s.id && (a.version !== s.version || a.hash !== s.hash)));
  const parts = [
    missing.length ? `saved with ${missing.map(label).join(', ')}, which ${missing.length > 1 ? 'are' : 'is'} not active now` : '',
    extra.length ? `${extra.map(label).join(', ')} ${extra.length > 1 ? 'are' : 'is'} active but the save did not use ${extra.length > 1 ? 'them' : 'it'}` : '',
    changed.length ? `${changed.map((s) => s.id).join(', ')} changed since it was saved` : '',
  ].filter(Boolean);
  if (!parts.length) parts.push('the same mods load in a different order');
  return `Mod mismatch: ${parts.join('; ')}. The game will load, but items or balance may differ.`;
}
