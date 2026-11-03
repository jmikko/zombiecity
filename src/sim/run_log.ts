import type { Wound, WoundType } from '../core/types';
import type { SimContext } from './context';
import type { GameState, PlayerState } from './game_state';
import { REGION_NAMES, totalBleed } from './entities/body_health';
import { ZOMBIES } from '../data/zombies_registry';
import { ITEMS } from '../data/items_registry';

/**
 * Run log: a small ring buffer of the notable moments of a run (wounds and bites with their
 * source, kills, infection, heavy bleeding, hunger / thirst / cold thresholds, panic, death),
 * stamped with game time. The end screen shows the tail as "what led to your death".
 * Fed from the sim's event bus plus a cheap per-tick threshold poll; persisted on GameState.
 */
export type RunLogKind = 'WOUND' | 'BITE' | 'KILL' | 'INFECTED' | 'BLEEDING' | 'NEED' | 'PANIC' | 'DEATH';

export interface RunLogEntry {
  /** Game seconds (clock.totalSeconds) when it happened. */
  t: number;
  kind: RunLogKind;
  text: string;
  /** Merged repeats (kills in one fight). */
  n?: number;
}

export interface RunLog {
  entries: RunLogEntry[];
  /** Latched threshold bits (THRESHOLDS index), so each crossing logs once until it re-arms. */
  flags: number;
}

export const RUN_LOG_CAP = 60;
/** Kills this close together (game seconds) merge into one "Killed N zombies" entry. */
export const KILL_MERGE_WINDOW = 300;

const WOUND_LABEL: Record<WoundType, string> = {
  SCRATCH: 'Scratch', LACERATION: 'Laceration', DEEP_WOUND: 'Deep wound', BITE: 'Bite', FRACTURE: 'Fracture',
};

interface Threshold { kind: RunLogKind; text: string; on: number; off: number; read(p: PlayerState): number; }

/** Crossing `on` logs the entry; dropping back below `off` re-arms it. */
const THRESHOLDS: Threshold[] = [
  { kind: 'NEED', text: 'Very hungry', on: 60, off: 50, read: (p) => p.vitals.hunger },
  { kind: 'NEED', text: 'Starving', on: 85, off: 75, read: (p) => p.vitals.hunger },
  { kind: 'NEED', text: 'Very thirsty', on: 60, off: 50, read: (p) => p.vitals.thirst },
  { kind: 'NEED', text: 'Parched', on: 85, off: 75, read: (p) => p.vitals.thirst },
  { kind: 'NEED', text: 'Freezing', on: 40, off: 30, read: (p) => p.vitals.cold },
  { kind: 'NEED', text: 'Hypothermia set in', on: 85, off: 70, read: (p) => p.vitals.cold },
  { kind: 'NEED', text: 'Very sick', on: 50, off: 35, read: (p) => p.vitals.sickness },
  { kind: 'NEED', text: 'Exhausted', on: 85, off: 60, read: (p) => p.vitals.fatigue },
  { kind: 'PANIC', text: 'Panicking', on: 60, off: 25, read: (p) => p.vitals.panic },
  { kind: 'INFECTED', text: 'Feverish: the infection is spreading', on: 50, off: 1, read: (p) => p.vitals.zombieInfection },
  { kind: 'BLEEDING', text: 'Bleeding heavily', on: 0.25, off: 0.02, read: (p) => totalBleed(p.body) },
  { kind: 'BLEEDING', text: 'Critically injured', on: 75, off: 60, read: (p) => 100 - p.body.health },
];
/** Latched bit for "infected" (after the thresholds). */
const INFECTED_BIT = 1 << THRESHOLDS.length;

/** Transient per-Simulation bookkeeping: which wound objects were already logged. */
const trackers = new WeakMap<SimContext, WeakSet<Wound>>();

function logOf(state: GameState): RunLog {
  return (state.runLog ??= { entries: [], flags: 0 });
}

export function pushRunLog(state: GameState, kind: RunLogKind, text: string): RunLogEntry {
  const log = logOf(state);
  const e: RunLogEntry = { t: state.clock.totalSeconds, kind, text };
  log.entries.push(e);
  if (log.entries.length > RUN_LOG_CAP) log.entries.splice(0, log.entries.length - RUN_LOG_CAP);
  return e;
}

/** The newest `n` entries, oldest first. */
export function recentRunLog(state: GameState, n = 10): RunLogEntry[] {
  return state.runLog ? state.runLog.entries.slice(-n) : [];
}

function markAll(seen: WeakSet<Wound>, p: PlayerState): void {
  for (const r of p.body.regions) for (const w of r.wounds) seen.add(w);
}

function setFlag(state: GameState, bit: number, on: boolean): void {
  const log = logOf(state);
  log.flags = on ? log.flags | bit : log.flags & ~bit;
}

export function attachRunLog(ctx: SimContext): void {
  const seen = new WeakSet<Wound>();
  trackers.set(ctx, seen);
  markAll(seen, ctx.state.player);
  const isPlayer = (id: number): boolean => id === ctx.state.player.actor.id;

  ctx.bus.on('WOUND_INFLICTED', (e) => {
    if (!isPlayer(e.victimId)) return;
    const s = ctx.state;
    const wounds = s.player.body.regions.find((r) => r.id === e.region)?.wounds;
    const w = wounds?.[wounds.length - 1];
    if (w) seen.add(w);
    const where = REGION_NAMES[e.region].toLowerCase();
    pushRunLog(s, e.type === 'BITE' ? 'BITE' : 'WOUND', `${WOUND_LABEL[e.type]} on the ${where}${e.source ? ` (${e.source})` : ''}`);
    if (e.infectious && !((s.runLog?.flags ?? 0) & INFECTED_BIT)) {
      setFlag(s, INFECTED_BIT, true);
      pushRunLog(s, 'INFECTED', `The ${WOUND_LABEL[e.type].toLowerCase()} on the ${where} carried the infection`);
    }
  });

  ctx.bus.on('ZOMBIE_KILLED', (e) => {
    if (!isPlayer(e.killerId)) return;
    const s = ctx.state;
    const z = s.zombies.find((it) => it.actor.id === e.zombieId);
    const last = s.runLog?.entries[s.runLog.entries.length - 1];
    if (last && last.kind === 'KILL' && s.clock.totalSeconds - last.t <= KILL_MERGE_WINDOW) {
      last.n = (last.n ?? 1) + 1;
      last.text = `Killed ${last.n} zombies`;
      return;
    }
    const weapon = s.player.equipped ? ITEMS.get(s.player.equipped)?.name : undefined;
    pushRunLog(s, 'KILL', `Killed a ${z ? ZOMBIES[z.type].name.toLowerCase() : 'zombie'}${weapon ? ` (${weapon})` : ''}`);
  });

  ctx.bus.on('ACTOR_DIED', (e) => {
    if (isPlayer(e.actorId)) pushRunLog(ctx.state, 'DEATH', e.cause);
  });
}

/** Per-tick poll: wounds that arrived without a bus event, infection onset and vital thresholds. */
export function updateRunLog(ctx: SimContext): void {
  const s = ctx.state;
  const p = s.player;
  if (p.actor.dead && s.runLog?.entries.at(-1)?.kind === 'DEATH') return;
  const seen = trackers.get(ctx);
  if (seen) {
    for (const r of p.body.regions) {
      for (const w of r.wounds) {
        if (seen.has(w)) continue;
        seen.add(w);
        pushRunLog(s, w.type === 'BITE' ? 'BITE' : 'WOUND', `${WOUND_LABEL[w.type]} on the ${REGION_NAMES[r.id].toLowerCase()}`);
      }
    }
  }
  const flags = s.runLog?.flags ?? 0;
  if (p.body.zombieInfected !== ((flags & INFECTED_BIT) !== 0)) {
    setFlag(s, INFECTED_BIT, p.body.zombieInfected);
    if (p.body.zombieInfected) pushRunLog(s, 'INFECTED', 'The zombie infection took hold');
  }
  for (let i = 0; i < THRESHOLDS.length; i++) {
    const th = THRESHOLDS[i]!;
    const bit = 1 << i;
    const v = th.read(p);
    const on = ((s.runLog?.flags ?? 0) & bit) !== 0;
    if (!on && v >= th.on) {
      setFlag(s, bit, true);
      pushRunLog(s, th.kind, th.text);
    } else if (on && v < th.off) {
      setFlag(s, bit, false);
    }
  }
}
