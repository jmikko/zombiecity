import type { Simulation } from '../../sim/sim_loop';
import { campaignObjective } from '../../sim/campaign';
import { survivedSeconds } from '../../sim/stats';
import { difficultyOf } from '../../sim/settings';
import { countyPlan } from '../../sim/world/county/county_plan';
import { formatTime } from '../../core/clock';
import { fmtSurvived } from './menu_ui';
import { el, esc, setHtml, onAction } from './dom';
import { factionJournalHtml } from './faction_view';
import { t, dataText } from '../../i18n';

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
    const where = s.mapKind === 'county' ? countyPlan(s.seed).name : s.mapKind === 'neighborhood' ? t('journal.neighbourhood') : t('menu.mapTest');
    const story = (s.story?.log ?? []).slice(-12).reverse().map((e) => `<div class="entry"><span class="dim">${esc(formatTime({ totalSeconds: e.t }))} · ${e.kind === 'BROADCAST' ? t('journal.broadcast') : t('journal.note')}</span> ${esc(e.text)}</div>`).join('');
    const log = s.campaign ? [...s.campaign.log].reverse().map((e) => `<div class="entry"><span class="dim">${esc(formatTime({ totalSeconds: e.t }))}</span> ${esc(e.text)}</div>`).join('') : '';
    const row = (k: string, v: string): string => `<tr><td class="dim">${t(k)}</td><td>${v}</td></tr>`;
    setHtml(this.root, `<div class="panel-head"><span>${t('journal.title', { where: esc(where) })}</span><button data-action="close">✕</button></div>
      <div style="margin-bottom:8px"><button data-action="open-guide" style="width:100%;padding:6px;font-weight:600;background:#242a36;border-color:#4a5870">📖 ${t('journal.openGuide')}</button></div>
      ${obj ? `<h3>${t('journal.objective')}</h3><div class="objective"><b>${esc(obj.title)}</b><div class="dim">${esc(obj.detail)}</div></div>` : `<h3>${t('menu.mode.SANDBOX.name')}</h3><div class="dim">${t('journal.noRescue')}</div>`}
      ${log ? `<h3>${t('journal.log')}</h3>${log}` : ''}
      ${story ? `<h3>${t('journal.notes')}</h3>${story}` : ''}
      ${factionJournalHtml(s)}
      <h3>${t('journal.thisRun')}</h3><table class="records">
        ${row('stats.survived', fmtSurvived(survivedSeconds(s)))}${row('stats.kills', String(st.kills))}
        ${row('stats.distance', `${(st.distance / 1000).toFixed(2)} km`)}${row('stats.containers', String(st.containersSearched))}
        ${row('stats.wounds', t('stats.woundsValue', { wounds: st.wounds, bites: st.bites }))}
        ${row('stats.difficulty', `${esc(dataText('diff', s.settings.difficulty, 'name', difficultyOf(s.settings).name))}${s.settings.livingWorld ? ` · ${t('stats.livingWorld')}` : ''}`)}
      </table>`);
  }
}
