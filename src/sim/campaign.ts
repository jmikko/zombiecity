import type { SimContext } from './context';
import { emitSound, message } from './context';
import type { GameState } from './game_state';
import { getTimeOfDay } from '../core/clock';
import { countOf } from './entities/inventory';
import { countyPlan, SECTOR_SIZE, type Landmark } from './world/county/county_plan';
import { HELIPAD_LOCAL } from './world/county/sector_special';
import { isPowered } from './world/environment';
import { furnitureDef } from '../data/furniture_registry';
import { difficultyOf } from './settings';

/**
 * Campaign "Last Broadcast": find a radio, hear the dawn broadcast, restart
 * the WKNX transmitter, call Fort Halden, cross the county and hold out on
 * the helipad until the evacuation helicopter lands — before the deadline.
 */

export type CampaignStep =
  | 'FIND_RADIO' | 'LISTEN' | 'REACH_STATION' | 'POWER_STATION' | 'TRANSMIT'
  | 'REACH_BASE' | 'SIGNAL' | 'HOLD_OUT' | 'WON' | 'FAILED';

export interface CampaignState {
  step: CampaignStep;
  deadline: number;                    // game second the last flight leaves
  radioAt: { x: number; y: number } | null;
  consoleAt: { x: number; y: number; z: number } | null;
  heliAt: number;                      // game second the helicopter lands (HOLD_OUT)
  heliPulse: number;
  log: { t: number; text: string }[];
}

export const HELI_DELAY = 40 * 60;     // game seconds from the call to touchdown
export const HELI_WAIT = 20 * 60;      // how long it waits on the pad
const DEADLINE_DAY = { CASUAL: 10, SURVIVOR: 8, NIGHTMARE: 6 } as const;

export function createCampaign(state: GameState, radioAt: { x: number; y: number } | null): CampaignState {
  const day = DEADLINE_DAY[difficultyOf(state.settings).id];
  return { step: 'FIND_RADIO', deadline: (day - 1) * 86400 + 12 * 3600, radioAt, consoleAt: null, heliAt: 0, heliPulse: 0, log: [] };
}

function landmark(state: GameState, id: string): Landmark | undefined {
  return countyPlan(state.seed).landmarks.find((l) => l.id === id);
}

function inSector(l: Landmark | undefined, x: number, y: number): boolean {
  return !!l && Math.floor(x / SECTOR_SIZE) === l.sx && Math.floor(y / SECTOR_SIZE) === l.sy;
}

/** World rect of the helipad. */
export function helipadRect(state: GameState): { x0: number; y0: number; x1: number; y1: number } | null {
  const base = landmark(state, 'military');
  if (!base) return null;
  const ox = base.sx * SECTOR_SIZE;
  const oy = base.sy * SECTOR_SIZE;
  return { x0: ox + HELIPAD_LOCAL.x0, y0: oy + HELIPAD_LOCAL.y0, x1: ox + HELIPAD_LOCAL.x1, y1: oy + HELIPAD_LOCAL.y1 };
}

function onPad(state: GameState): boolean {
  const r = helipadRect(state);
  const p = state.player.actor.pos;
  return !!r && state.player.actor.level === 0 && p.x >= r.x0 - 1 && p.y >= r.y0 - 1 && p.x < r.x1 + 1 && p.y < r.y1 + 1;
}

function advance(ctx: SimContext, c: CampaignState, step: CampaignStep, text: string): void {
  c.step = step;
  c.log.push({ t: ctx.state.clock.totalSeconds, text });
  message(ctx, text, step === 'FAILED' ? 'danger' : 'good');
  ctx.bus.emit('CAMPAIGN', { step });
}

function dayName(deadline: number): string {
  return `day ${Math.floor(deadline / 86400) + 1} at noon`;
}

/** Find the WKNX console once the station sector exists. */
function findConsole(state: GameState): { x: number; y: number; z: number } | null {
  const l = landmark(state, 'radio');
  if (!l) return null;
  for (let y = l.sy * SECTOR_SIZE; y < (l.sy + 1) * SECTOR_SIZE; y++) {
    for (let x = l.sx * SECTOR_SIZE; x < (l.sx + 1) * SECTOR_SIZE; x++) {
      if (furnitureDef(state.world.get('furnitureId', x, y, 0))?.key === 'RADIO_CONSOLE') return { x, y, z: 0 };
    }
  }
  return null;
}

export function attachCampaign(ctx: SimContext): void {
  ctx.bus.on('RADIO_LISTEN', (e) => {
    const c = ctx.state.campaign;
    if (!c || e.actorId !== ctx.state.player.actor.id) return;
    const t = getTimeOfDay(ctx.state.clock);
    const dawn = t.hour >= 6 && t.hour < 9 && t.day >= 2;
    if (c.step === 'LISTEN' && dawn) {
      message(ctx, '“…this is the Fort Halden emergency net. Evacuation flights leave from the base helipad, south-east of the county.”', 'info');
      advance(ctx, c, 'REACH_STATION', `“The final flight departs ${dayName(c.deadline)}. The WKNX relay is off the air — restart its transmitter and call in so we can find you.”`);
    } else if (c.step === 'LISTEN') {
      message(ctx, 'Only static. Survivors say the emergency broadcast repeats every morning between 06:00 and 09:00.', 'info');
    } else {
      message(ctx, c.step === 'FIND_RADIO' ? 'Static.' : `The broadcast loops: “…final flight ${dayName(c.deadline)}…”`, 'info');
    }
  });
  ctx.bus.on('RADIO_CONSOLE', (e) => {
    const c = ctx.state.campaign;
    if (!c) return;
    if (c.step === 'TRANSMIT' && e.powered && inSector(landmark(ctx.state, 'radio'), e.x, e.y)) {
      advance(ctx, c, 'REACH_BASE', '“Fort Halden copies, WKNX. We have you. Get to the base and call us from headquarters — we will send the bird.”');
    } else if (c.step === 'SIGNAL' && inSector(landmark(ctx.state, 'military'), e.x, e.y)) {
      c.heliAt = ctx.state.clock.totalSeconds + HELI_DELAY;
      advance(ctx, c, 'HOLD_OUT', '“Bird is inbound, forty minutes. Hold the helipad.” Every dead thing in the county will hear it coming.');
    } else if (c.step !== 'TRANSMIT' && c.step !== 'SIGNAL' && e.powered) {
      message(ctx, 'You key the microphone. Nobody answers.', 'info');
    }
  });
}

/** Once per game minute: check progress, deadline and the helicopter finale. */
export function updateCampaign(ctx: SimContext): void {
  const s = ctx.state;
  const c = s.campaign;
  if (!c || s.tick % 60 !== 0 || c.step === 'WON' || c.step === 'FAILED') return;
  const now = s.clock.totalSeconds;
  const p = s.player.actor.pos;
  if (c.step !== 'HOLD_OUT' && now >= c.deadline) {
    advance(ctx, c, 'FAILED', 'The last evacuation flight has left without you. You are on your own now.');
    return;
  }
  switch (c.step) {
    case 'FIND_RADIO':
      if (countOf(s.player.inventory.items, 'EmergencyRadio') > 0) {
        advance(ctx, c, 'LISTEN', 'You found a working emergency radio. Use it (inventory) to listen for broadcasts — they say it repeats at dawn.');
      }
      break;
    case 'REACH_STATION':
      if (inSector(landmark(s, 'radio'), p.x, p.y)) {
        c.consoleAt = findConsole(s);
        advance(ctx, c, 'POWER_STATION', 'WKNX is dark. Fuel the generator outside with gasoline and start it (E).');
      }
      break;
    case 'POWER_STATION':
      c.consoleAt ??= findConsole(s);
      if (c.consoleAt && isPowered(s, c.consoleAt.x + 0.5, c.consoleAt.y + 0.5)) advance(ctx, c, 'TRANSMIT', 'The transmitter hums. Use the radio console inside to call Fort Halden.');
      break;
    case 'REACH_BASE':
      if (inSector(landmark(s, 'military'), p.x, p.y) && p.x % SECTOR_SIZE > 8 && p.x % SECTOR_SIZE < 88 && p.y % SECTOR_SIZE > 8 && p.y % SECTOR_SIZE < 88) {
        advance(ctx, c, 'SIGNAL', 'You made it inside Fort Halden. Call the helicopter from the radio console in the headquarters.');
      }
      break;
    case 'HOLD_OUT': {
      const pad = helipadRect(s);
      c.heliPulse -= 60;
      if (pad && c.heliPulse <= 0) {
        c.heliPulse = 4 * 60;
        const at = { x: (pad.x0 + pad.x1) / 2, y: (pad.y0 + pad.y1) / 2, z: 0 };
        ctx.bus.emit('META_EVENT', { kind: 'HELICOPTER', origin: at });
        emitSound(ctx, at, 'META_EVENT', -1);
      }
      if (now >= c.heliAt && onPad(s)) {
        advance(ctx, c, 'WON', 'The helicopter touches down. Hands pull you aboard. You made it out of the county.');
        s.gameOver = 'Evacuated';
      } else if (now >= c.heliAt + HELI_WAIT) {
        advance(ctx, c, 'FAILED', 'The helicopter lifts off without you. You are on your own now.');
      } else if (now >= c.heliAt && now - 60 < c.heliAt) {
        message(ctx, 'The helicopter is circling the pad! Get on the helipad NOW.', 'danger');
      }
      break;
    }
    default:
      break;
  }
}

export interface Objective { title: string; detail: string; marker: { x: number; y: number } | null; }

/** Current objective for the HUD, journal and map. */
export function campaignObjective(state: GameState): Objective | null {
  const c = state.campaign;
  if (!c) return null;
  const centre = (id: string, dy = 48): { x: number; y: number } | null => {
    const l = landmark(state, id);
    return l ? { x: l.sx * SECTOR_SIZE + 48, y: l.sy * SECTOR_SIZE + dy } : null;
  };
  const pad = helipadRect(state);
  const padC = pad ? { x: (pad.x0 + pad.x1) / 2, y: (pad.y0 + pad.y1) / 2 } : null;
  const left = `Last flight: ${dayName(c.deadline)}`;
  switch (c.step) {
    case 'FIND_RADIO': return { title: 'Find an emergency radio', detail: 'Someone nearby kept one. Search the marked building.', marker: c.radioAt };
    case 'LISTEN': return { title: 'Listen to the dawn broadcast', detail: 'Use the radio between 06:00 and 09:00 (from day 2). Survive the night.', marker: null };
    case 'REACH_STATION': return { title: 'Reach the WKNX radio station', detail: left, marker: centre('radio', 30) };
    case 'POWER_STATION': return { title: 'Restore power at WKNX', detail: 'Fuel the generator with gasoline and start it.', marker: c.consoleAt ?? centre('radio', 30) };
    case 'TRANSMIT': return { title: 'Call Fort Halden', detail: 'Use the radio console while the generator runs.', marker: c.consoleAt };
    case 'REACH_BASE': return { title: 'Reach Fort Halden', detail: left, marker: centre('military') };
    case 'SIGNAL': return { title: 'Call the helicopter', detail: 'Use the radio console in the base headquarters.', marker: centre('military') };
    case 'HOLD_OUT': {
      const mins = Math.max(0, Math.ceil((c.heliAt - state.clock.totalSeconds) / 60));
      return { title: mins > 0 ? `Hold the helipad — touchdown in ${mins} min` : 'Get on the helipad!', detail: 'Stand on the H when it lands.', marker: padC };
    }
    case 'WON': return { title: 'Evacuated', detail: 'You made it out.', marker: null };
    case 'FAILED': return { title: 'Campaign failed', detail: 'The flights are gone. Survive as long as you can.', marker: null };
  }
}
