import { formatTime, getTimeOfDay } from '../core/clock';
import { serializeGameState, deserializeGameState } from '../sim/save_load';
import { campaignObjective } from '../sim/campaign';
import { survivedSeconds } from '../sim/stats';
import { difficultyOf } from '../sim/settings';
import { Simulation } from '../sim/sim_loop';
import { writeSave, readSave, addRecord, type SlotId } from './storage';
import { fmtSurvived, type EndInfo } from './ui/menu_ui';

/** Save slots, save files and the end-of-run screen data (kept out of main.ts). */

export async function saveSim(sim: Simulation, slot: SlotId, quiet = false): Promise<boolean> {
  const s = sim.state;
  if (s.gameOver) return false;
  const json = serializeGameState(s);
  const ok = await writeSave({
    slot, savedAt: Date.now(), mode: s.settings.mode, difficulty: s.settings.difficulty, map: s.mapKind,
    when: formatTime(s.clock), objective: campaignObjective(s)?.title ?? '', size: json.length,
  }, json);
  if (!quiet || !ok) sim.bus.emit('MESSAGE', { text: ok ? (slot === 'auto' ? 'Autosaved.' : 'Game saved.') : 'Save failed (storage full or blocked).', tone: ok ? 'good' : 'danger' });
  return ok;
}

/** A Simulation restored from a slot, or an error message. */
export async function loadSim(slot: SlotId): Promise<Simulation | string> {
  const json = await readSave(slot);
  if (!json) return 'No save in that slot.';
  return simFromJson(json);
}

export function simFromJson(json: string): Simulation | string {
  try {
    return new Simulation(deserializeGameState(json));
  } catch (err) {
    return `Could not load: ${String(err)}`;
  }
}

/** End screen rows; records sandbox deaths on the local board. */
export function endInfo(sim: Simulation): EndInfo {
  const s = sim.state;
  const won = s.campaign?.step === 'WON';
  const survived = survivedSeconds(s);
  const st = s.stats;
  const rank = !won && s.settings.mode === 'SANDBOX'
    ? addRecord({ survived, day: getTimeOfDay(s.clock).day, kills: st.kills, cause: s.gameOver ?? '', difficulty: s.settings.difficulty, date: Date.now() })
    : 0;
  return {
    won,
    title: won ? 'EVACUATED' : 'YOU DIED',
    cause: won ? 'You reached the last flight out of the county.' : s.gameOver ?? '',
    rank,
    rows: [
      ['Survived', fmtSurvived(survived)], ['Until', formatTime(s.clock)], ['Zombies killed', String(st.kills)],
      ['Distance walked', `${(st.distance / 1000).toFixed(2)} km`], ['Containers searched', String(st.containersSearched)],
      ['Wounds taken', `${st.wounds} (${st.bites} bites)`], ['Mode', `${s.settings.mode.toLowerCase()} · ${difficultyOf(s.settings).name}`],
    ],
  };
}
