import type { Simulation } from '../../sim/sim_loop';
import { campaignObjective } from '../../sim/campaign';
import { survivedSeconds } from '../../sim/stats';
import { difficultyOf } from '../../sim/settings';
import { countyPlan } from '../../sim/world/county/county_plan';
import { formatTime } from '../../core/clock';
import { fmtSurvived } from './menu_ui';
import { el, esc, setHtml, onAction } from './dom';
import { factionJournalHtml } from './faction_view';

/** J: journal — current objective, campaign log, field guide and the run so far. */
export class JournalUi {
  readonly root: HTMLElement;

  constructor(parent: HTMLElement, private onOpenGuide?: () => void) {
    this.root = el('div', 'panel journal-panel', parent);
    onAction(this.root, (a) => {
      if (a === 'close') this.toggle(false);
      if (a === 'open-guide') { this.toggle(false); this.onOpenGuide?.(); }
    });
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  toggle(force?: boolean): void {
    this.root.classList.toggle('open', force);
  }

  update(sim: Simulation): void {
    if (!this.open) return;
    const s = sim.state;
    const obj = campaignObjective(s);
    const st = s.stats;
    const where = s.mapKind === 'county' ? countyPlan(s.seed).name : s.mapKind === 'neighborhood' ? 'The neighbourhood' : 'Test house';
    const story = (s.story?.log ?? []).slice(-12).reverse().map((e) => `<div class="entry"><span class="dim">${esc(formatTime({ totalSeconds: e.t }))} · ${e.kind === 'BROADCAST' ? 'broadcast' : 'note'}</span> ${esc(e.text)}</div>`).join('');
    const log = s.campaign ? [...s.campaign.log].reverse().map((e) => `<div class="entry"><span class="dim">${esc(formatTime({ totalSeconds: e.t }))}</span> ${esc(e.text)}</div>`).join('') : '';
    setHtml(this.root, `<div class="panel-head"><span>Journal — ${esc(where)}</span><button data-action="close">✕</button></div>
      <div style="margin-bottom:8px"><button data-action="open-guide" style="width:100%;padding:6px;font-weight:600;background:#242a36;border-color:#4a5870">📖 Consult Field Guide: Bestiary & Items (U)</button></div>
      ${obj ? `<h3>Objective</h3><div class="objective"><b>${esc(obj.title)}</b><div class="dim">${esc(obj.detail)}</div></div>` : '<h3>Sandbox</h3><div class="dim">No rescue is coming. Survive as long as you can.</div>'}
      ${log ? `<h3>Log</h3>${log}` : ''}
      ${story ? `<h3>Notes &amp; broadcasts</h3>${story}` : ''}
      ${factionJournalHtml(s)}
      <h3>This run</h3><table class="records">
        <tr><td class="dim">Survived</td><td>${fmtSurvived(survivedSeconds(s))}</td></tr>
        <tr><td class="dim">Zombies killed</td><td>${st.kills}</td></tr>
        <tr><td class="dim">Distance walked</td><td>${(st.distance / 1000).toFixed(2)} km</td></tr>
        <tr><td class="dim">Containers searched</td><td>${st.containersSearched}</td></tr>
        <tr><td class="dim">Wounds taken</td><td>${st.wounds} (${st.bites} bites)</td></tr>
        <tr><td class="dim">Difficulty</td><td>${esc(difficultyOf(s.settings).name)}${s.settings.livingWorld ? ' · living world' : ''}</td></tr>
      </table>`);
  }
}
