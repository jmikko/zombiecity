import type { GameState, NpcState } from '../../sim/game_state';
import { factionById, stanceLabel, REST_STANCE, HOSTILE_STANCE, type FactionState } from '../../sim/ai/factions';
import { inTerritory } from '../../sim/ai/faction_bases';
import { jobComplete, jobProgress } from '../../sim/ai/faction_jobs';
import { stancePriceFactor } from '../../sim/ai/faction_trade';
import { esc } from './dom';
import { btn } from './item_rows';
import { t, tOr } from '../../i18n';

/** Faction bits of the UI: talk-panel buttons, the journal section and map territories. */

const stance = (v: number): string => { const en = stanceLabel(v); return tOr(`fac.stance.${en}`, en); };

export function stanceColor(stance: number): string {
  return stance <= HOSTILE_STANCE ? '#e05a4a' : stance < 0 ? '#e0a040' : stance < REST_STANCE ? '#d8d0a8' : '#7fd07a';
}

/** "Ask for work" / "Turn in" and "Rest at camp" for a faction member in the T panel. */
export function factionButtons(state: GameState, npc: NpcState): string[] {
  const f = factionById(state, npc.factionId);
  if (!f || npc.companion || f.kind === 'RAIDERS') return [];
  const out: string[] = [];
  const job = f.job;
  const label = !job ? t('fac.askWork') : jobComplete(state, job) ? `<b>${t('fac.turnIn')}</b>` : t('fac.job', { job: jobProgress(state, job) });
  out.push(btn('fjob', label, '', 1, true, job ? job.title : t('fac.askTip', { name: f.name })));
  const p = state.player.actor.pos;
  if (inTerritory(f, p.x, p.y)) {
    out.push(btn('frest', t('fac.rest'), '', 1, f.stance >= REST_STANCE,
      f.stance >= REST_STANCE ? t('fac.restTip') : t('fac.trust', { stance: f.stance, need: REST_STANCE })));
  }
  return out;
}

function factionRow(state: GameState, f: FactionState): string {
  const price = f.kind === 'RAIDERS' ? '' : ` · ${t('fac.prices', { mult: stancePriceFactor(f.stance).toFixed(2) })}`;
  const base = f.base && f.discovered ? ` · ${esc(f.base.name)}` : f.base ? ` · ${t('fac.baseUnknown')}` : '';
  const job = f.job ? `<div class="dim small">${t('fac.job', { job: `${esc(f.job.title)} — ${esc(jobProgress(state, f.job))}` })}${jobComplete(state, f.job) ? ` <span class="good">${t('fac.reportBack')}</span>` : ''}</div>` : '';
  const siege = f.siege ? `<div class="bad small">${t(`fac.siege.${f.siege.phase}`)}</div>` : '';
  return `<div class="entry"><b style="color:${stanceColor(f.stance)}">${esc(f.name)}</b> <span class="dim">${stance(f.stance)} (${f.stance})${base}${price} · ${t('fac.jobsDone', { n: f.jobsDone ?? 0 })}</span>${job}${siege}</div>`;
}

/** Journal section: standing with each faction, their bases and any active job. */
export function factionJournalHtml(state: GameState): string {
  const fs = state.factions ?? [];
  if (fs.length === 0 || !fs.some((f) => f.base || f.job || f.discovered)) return '';
  return `<h3>${t('fac.title')}</h3>${fs.map((f) => factionRow(state, f)).join('')}`;
}

type ToMap = (x: number, y: number) => [number, number];
type Label = (x: number, y: number, text: string, color: string, dy?: number) => void;

/** Discovered faction territories on the map (M), outlined and labelled in their stance colour. */
export function drawFactionTerritories(g: CanvasRenderingContext2D, state: GameState, toMap: ToMap, label: Label): void {
  for (const f of state.factions ?? []) {
    const b = f.base;
    if (!b || !f.discovered) continue;
    const col = stanceColor(f.stance);
    const [x0, y0] = toMap(b.x0, b.y0);
    const [x1, y1] = toMap(b.x1, b.y1);
    g.save();
    g.strokeStyle = col;
    g.lineWidth = 2;
    g.setLineDash([6, 4]);
    g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    g.globalAlpha = 0.12;
    g.fillStyle = col;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.restore();
    label(b.x, b.y, `${b.name} (${stance(f.stance)})`, col, -30);
  }
  for (const f of state.factions ?? []) {
    const sg = f.siege;
    if (!sg || sg.phase === 'INCOMING') continue;
    label(sg.x, sg.y, t('fac.raid'), '#e05a4a', -42);
  }
}
