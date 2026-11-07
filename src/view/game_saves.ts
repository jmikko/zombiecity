import { getTimeOfDay } from '../core/clock';
import { serializeGameState, deserializeGameState } from '../sim/save_load';
import { survivedSeconds } from '../sim/stats';
import { difficultyOf } from '../sim/settings';
import { Simulation } from '../sim/sim_loop';
import { writeSave, readSave, addRecord, type SlotId } from './storage';
import { fmtSurvived, type EndInfo } from './ui/menu_ui';
import { saveMeta } from './save_files';
import { recentRunLog } from '../sim/run_log';
import { respawnSurvivor } from '../sim/respawn';
import { obituary } from '../sim/obituary';
import { updateStreaming } from '../sim/world/streaming';
import { t, dataText, clockText } from '../i18n';

/** Save slots, save files and the end-of-run screen data (kept out of main.ts). */

export async function saveSim(sim: Simulation, slot: SlotId, quiet = false): Promise<boolean> {
  const s = sim.state;
  if (s.gameOver) return false;
  const json = serializeGameState(s);
  const ok = await writeSave(saveMeta(s, slot, json), json);
  if (!quiet || !ok) sim.bus.emit('MESSAGE', { text: ok ? (slot === 'auto' ? t('saves.autosaved') : t('saves.saved')) : t('saves.saveFailedFull'), tone: ok ? 'good' : 'danger' });
  return ok;
}

/** A Simulation restored from a slot, or an error message. */
export async function loadSim(slot: SlotId): Promise<Simulation | string> {
  const json = await readSave(slot);
  if (!json) return t('saves.noSave');
  return simFromJson(json);
}

export function simFromJson(json: string): Simulation | string {
  try {
    return new Simulation(deserializeGameState(json));
  } catch (err) {
    return t('saves.loadFailed', { err: String(err) });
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
    title: won ? t('end.evacuated') : t('end.died'),
    cause: won ? t('end.evacuatedText') : s.gameOver ?? '',
    rank,
    canContinue: !won && s.settings.mode === 'SANDBOX' && s.mapKind !== 'tutorial' && s.player.actor.dead,
    obituary: obituary(s),
    recap: recentRunLog(s, 10).map((e) => ({ when: clockText({ totalSeconds: e.t }), text: e.text, kind: e.kind })),
    rows: [
      [t('stats.survived'), fmtSurvived(survived)], [t('stats.until'), clockText(s.clock)], [t('stats.kills'), String(st.kills)],
      [t('stats.distance'), `${(st.distance / 1000).toFixed(2)} km`], [t('stats.containers'), String(st.containersSearched)],
      [t('stats.wounds'), t('stats.woundsValue', { wounds: st.wounds, bites: st.bites })], [t('stats.mode'), `${t(`menu.mode.${s.settings.mode}.name`)} · ${dataText('diff', s.settings.difficulty, 'name', difficultyOf(s.settings).name)}`],
    ],
  };
}

/** Sandbox "Continue as a new survivor": a fresh survivor in a safe house nearby, same world. */
export function continueSurvivor(sim: Simulation): boolean {
  if (!respawnSurvivor(sim.state)) return false;
  updateStreaming(sim, true);
  sim.refreshFov();
  sim.bus.emit('MESSAGE', { text: t('end.newSurvivorMsg'), tone: 'warn' });
  return true;
}
