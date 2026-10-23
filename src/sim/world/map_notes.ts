import type { SoundType } from '../events';
import type { GameState } from '../game_state';
import { allocId } from '../game_state';

export type MapNoteIcon = 'HOUSE' | 'DANGER' | 'LOOT' | 'CAR' | 'NOTE';

export interface MapNote {
  id: number;
  x: number;
  y: number;
  text: string;
  icon: MapNoteIcon;
  color: string;
}

export interface MapNoiseRecord {
  x: number;
  y: number;
  radius: number;
  tick: number;
  type: SoundType;
}

export const MAX_NOISE_HISTORY = 10;
export const MIN_RECORD_NOISE_RADIUS = 30;

export function addMapNote(
  state: GameState,
  note: Omit<MapNote, 'id'>,
): MapNote {
  state.mapNotes ??= [];
  const fullNote: MapNote = {
    ...note,
    id: allocId(state),
  };
  state.mapNotes.push(fullNote);
  return fullNote;
}

export function removeMapNote(state: GameState, noteId: number): boolean {
  if (!state.mapNotes) return false;
  const idx = state.mapNotes.findIndex((n) => n.id === noteId);
  if (idx < 0) return false;
  state.mapNotes.splice(idx, 1);
  return true;
}

export function recordNoise(
  state: GameState,
  x: number,
  y: number,
  radius: number,
  type: SoundType,
): void {
  if (radius < MIN_RECORD_NOISE_RADIUS) return;
  state.noiseHistory ??= [];
  state.noiseHistory.unshift({ x, y, radius, tick: state.tick, type });
  if (state.noiseHistory.length > MAX_NOISE_HISTORY) {
    state.noiseHistory.length = MAX_NOISE_HISTORY;
  }
}

export function isBuildingLooted(state: GameState, buildingId: number): boolean {
  return state.lootedBuildings?.includes(buildingId) ?? false;
}

export function checkBuildingLooted(state: GameState, buildingId: number): boolean {
  const b = state.buildings.find((it) => it.id === buildingId);
  if (!b) return false;
  // Find containers in building bounding rect
  const inB = state.containers.filter(
    (c) => c.x >= b.rect.x0 && c.x < b.rect.x1 && c.y >= b.rect.y0 && c.y < b.rect.y1,
  );
  if (inB.length === 0) return false;
  const allSearched = inB.every((c) => c.searched);
  if (allSearched) {
    state.lootedBuildings ??= [];
    if (!state.lootedBuildings.includes(buildingId)) {
      state.lootedBuildings.push(buildingId);
    }
  }
  return allSearched;
}
