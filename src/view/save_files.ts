import { deserializeGameState, hashState } from '../sim/save_load';
import type { Simulation } from '../sim/sim_loop';
import type { ReplayRecorder } from '../sim/replay';
import type { GameState } from '../sim/game_state';
import { formatTime } from '../core/clock';
import { campaignObjective } from '../sim/campaign';
import { readSave, writeSave, type SaveMeta, type SlotId } from './storage';
import { t } from '../i18n';

/**
 * Save files on disk: export a slot as a .zcsave (gzip when the browser has CompressionStream,
 * else the plain JSON), import one back into the "Imported" slot, and download input replays.
 * Every function returns an error message (string) or null on success.
 */

export const SAVE_EXT = '.zcsave';

/** Load-screen metadata for a save of `state` in `slot`. */
export function saveMeta(s: GameState, slot: SlotId, json: string): SaveMeta {
  return {
    slot, savedAt: Date.now(), mode: s.settings.mode, difficulty: s.settings.difficulty, map: s.mapKind,
    when: formatTime(s.clock), objective: campaignObjective(s)?.title ?? '', size: json.length,
  };
}
/** Refuse absurd files before reading them into memory. */
const MAX_FILE_BYTES = 256 * 1024 * 1024;

/** "20261103-1742" for file names. */
export function fileStamp(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Opens the browser's file picker; resolves null when cancelled. */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

async function encodeSave(json: string): Promise<Blob> {
  const raw = new Blob([json], { type: 'application/json' });
  if (typeof CompressionStream === 'undefined') return raw;
  try {
    return await new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  } catch {
    return raw;
  }
}

/** Plain JSON or gzip (detected by its 1f 8b magic bytes). */
export async function decodeSave(file: Blob): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (head[0] !== 0x1f || head[1] !== 0x8b) return file.text();
  if (typeof DecompressionStream === 'undefined') throw new Error('this browser cannot read compressed save files');
  return new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

export async function exportSlot(slot: SlotId): Promise<string | null> {
  const json = await readSave(slot);
  if (!json) return t('saves.slotEmpty', { slot: t(`slot.${slot}`) });
  try {
    downloadBlob(`zombiecity-${slot}-${fileStamp(new Date())}${SAVE_EXT}`, await encodeSave(json));
    return null;
  } catch (err) {
    return t('saves.exportFailed', { err: String(err) });
  }
}

/** Ask for a file, check it is a loadable save and store it into `slot`. */
export async function importSaveFile(slot: SlotId = 'import'): Promise<string | null | 'cancelled'> {
  const file = await pickFile(`${SAVE_EXT},.json,application/json,application/gzip`);
  if (!file) return 'cancelled';
  if (file.size > MAX_FILE_BYTES) return t('saves.tooLarge');
  let json: string;
  try {
    json = await decodeSave(file);
  } catch (err) {
    return t('saves.readFailed', { file: file.name, err: String(err) });
  }
  try {
    const state = deserializeGameState(json);
    const ok = await writeSave(saveMeta(state, slot, json), json);
    return ok ? null : t('saves.importFailed');
  } catch (err) {
    return `${file.name} is not a valid save (${String(err)}).`;
  }
}

/** `zc-replay-<seed>-<date>.json` */
export function replayFileName(seed: number, d: Date): string {
  return `zc-replay-${seed}-${fileStamp(d)}.json`;
}

/** Download the input replay since the last new game / load / dawn rebase, with the current hash. */
export function downloadReplay(sim: Simulation | null, rec: ReplayRecorder | null): string | null {
  if (!sim || !rec || rec.ticks === 0) return t('saves.nothingRecorded');
  // A full recorder stopped early, so the current state is past its end: no hash to check.
  const replay = rec.finish(rec.full ? undefined : hashState(sim.state));
  downloadBlob(replayFileName(sim.state.seed, new Date()), new Blob([JSON.stringify(replay)], { type: 'application/json' }));
  return null;
}
