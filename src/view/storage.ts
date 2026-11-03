/**
 * Save slots in IndexedDB (saves of a big county run exceed localStorage
 * quotas), with a localStorage fallback. Each slot stores the serialized
 * GameState string plus a small metadata record for the load screen.
 */

export type SlotId = 'auto' | 'quick' | 'slot1' | 'slot2' | 'slot3' | 'import';
export const SLOTS: SlotId[] = ['auto', 'quick', 'slot1', 'slot2', 'slot3', 'import'];
export const SLOT_NAMES: Record<SlotId, string> = { auto: 'Autosave', quick: 'Quick save', slot1: 'Slot 1', slot2: 'Slot 2', slot3: 'Slot 3', import: 'Imported file' };

export interface SaveMeta {
  slot: SlotId;
  savedAt: number;       // Date.now()
  mode: string;
  difficulty: string;
  map: string;
  when: string;          // "Day 3 14:20"
  objective: string;
  size: number;          // characters
}

const DB = 'zombiecity';
const STORE = 'saves';
const LEGACY_KEY = 'zombiecity.quicksave.v1';

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeSave(meta: SaveMeta, json: string): Promise<boolean> {
  const ok = await tx<IDBValidKey>('readwrite', (s) => s.put({ meta, json }, meta.slot));
  if (ok !== null) return true;
  try {
    localStorage.setItem(`zombiecity.slot.${meta.slot}`, JSON.stringify({ meta, json }));
    return true;
  } catch {
    return false;
  }
}

interface SaveRecord { meta: SaveMeta; json: string; }

export async function readSave(slot: SlotId): Promise<string | null> {
  const r = await tx<SaveRecord>('readonly', (s) => s.get(slot));
  if (r?.json) return r.json;
  try {
    const raw = localStorage.getItem(`zombiecity.slot.${slot}`);
    if (raw) return (JSON.parse(raw) as SaveRecord).json;
    if (slot === 'quick') return localStorage.getItem(LEGACY_KEY);
  } catch { /* storage blocked */ }
  return null;
}

export async function listSaves(): Promise<SaveMeta[]> {
  const out: SaveMeta[] = [];
  for (const slot of SLOTS) {
    const r = await tx<SaveRecord>('readonly', (s) => s.get(slot));
    let meta = r?.meta ?? null;
    if (!meta) {
      try {
        const raw = localStorage.getItem(`zombiecity.slot.${slot}`);
        if (raw) meta = (JSON.parse(raw) as SaveRecord).meta;
        else if (slot === 'quick' && localStorage.getItem(LEGACY_KEY)) {
          meta = { slot, savedAt: 0, mode: 'SANDBOX', difficulty: 'SURVIVOR', map: 'neighborhood', when: 'older version', objective: '', size: 0 };
        }
      } catch { /* storage blocked */ }
    }
    if (meta) out.push(meta);
  }
  return out;
}

export async function deleteSave(slot: SlotId): Promise<void> {
  await tx('readwrite', (s) => s.delete(slot));
  try { localStorage.removeItem(`zombiecity.slot.${slot}`); } catch { /* storage blocked */ }
}

/** Sandbox hall of records (best survival times). */
export interface RunRecord { survived: number; day: number; kills: number; cause: string; difficulty: string; date: number; }
const RECORDS_KEY = 'zombiecity.records.v1';

export function loadRecords(): RunRecord[] {
  try { return JSON.parse(localStorage.getItem(RECORDS_KEY) ?? '[]') as RunRecord[]; } catch { return []; }
}

/** Add a run; returns its rank (1-based) or 0 when it did not make the top ten. */
export function addRecord(r: RunRecord): number {
  const list = [...loadRecords(), r].sort((a, b) => b.survived - a.survived).slice(0, 10);
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(list)); } catch { /* storage blocked */ }
  return list.indexOf(r) + 1;
}
