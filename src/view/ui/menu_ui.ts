import { OCCUPATIONS, TRAITS } from '../../data/skills_registry';
import { DIFFICULTIES, dailyChallengeSeed, type DifficultyId, type GameMode, type CustomSandboxOptions } from '../../sim/settings';
import type { NewGameOptions } from '../../sim/spawn';
import type { MapKind } from '../../sim/game_state';
import { listSaves, deleteSave, loadRecords, SLOT_NAMES, type SlotId } from '../storage';
import type { SettingsForm } from './settings_ui';
import { el, esc, onAction } from './dom';
import { exportSlot, importSaveFile } from '../save_files';
import { renderMods, modAction } from './mods_ui';
import { installedMods } from '../mods_store';

/** Title screen, new-game setup, load / settings / records screens and the end-of-run screen. */

export interface MenuHooks {
  start(o: NewGameOptions): void;
  load(slot: SlotId): Promise<boolean>;
  settings: SettingsForm;
  /** Download the finished run's input replay; returns an error message or null. */
  replay?(): string | null;
  /** Sandbox: continue as a new survivor in the same world; true when it worked. */
  survivor?(): boolean;
  /** The installed / enabled mods changed (the registries were re-applied). */
  modsChanged?(): void;
}

export interface EndInfo {
  won: boolean;
  title: string;
  cause: string;
  rows: [string, string][];
  rank: number;
  /** Last run-log entries, oldest first ("what led to your death"). */
  recap?: { when: string; text: string; kind: string }[];
  canContinue?: boolean;    // sandbox death: offer "Continue as a new survivor"
}

/** Timeline colours per run-log kind. */
const RECAP_COLORS: Record<string, string> = { BITE: '#ef4444', WOUND: '#f97316', INFECTED: '#a3e635', BLEEDING: '#dc2626', DEATH: '#ef4444', KILL: '#9ca3af', NEED: '#f59e0b', PANIC: '#c084fc' };

const MODES: { id: GameMode; name: string; text: string }[] = [
  { id: 'SANDBOX', name: 'Sandbox', text: 'No goal but one: survive as long as you can. Your best runs go on the records board.' },
  { id: 'CAMPAIGN', name: 'Campaign — Last Broadcast', text: 'Find a radio, restart the WKNX transmitter and reach the Fort Halden evacuation flight before it leaves.' },
  { id: 'DAILY_CHALLENGE', name: 'Daily Challenge', text: 'A unique deterministic seed and fixed conditions for today. Compete for the best survival time.' },
];

export class MenuUi {
  readonly root: HTMLElement;
  private defaults: { seed: number; map: MapKind } = { seed: 1, map: 'county' };

  constructor(parent: HTMLElement, private hooks: MenuHooks) {
    this.root = el('div', 'menu', parent);
    onAction(this.root, (action, data) => {
      switch (action) {
        case 'title': this.showTitle(); return;
        case 'new': this.showNewGame(); return;
        case 'load-screen': void this.showLoad(); return;
        case 'settings': this.showSettings(); return;
        case 'records': this.showRecords(); return;
        case 'tutorial': this.hooks.start({ seed: 42, map: 'tutorial', mode: 'SANDBOX', spawnZombies: false, spawnNpcs: false, hordes: 0 }); this.hide(); return;
        case 'start': this.start(); return;
        case 'load': void this.hooks.load(data.slot as SlotId).then((ok) => { if (ok) this.hide(); }); return;
        case 'delete': void deleteSave(data.slot as SlotId).then(() => this.showLoad()); return;
        case 'export': void exportSlot(data.slot as SlotId).then((err) => { if (err) void this.showLoad(err); }); return;
        case 'import': void this.importFile(); return;
        case 'end-replay': { const err = this.hooks.replay?.() ?? null; const n = this.root.querySelector('.end-note'); if (n) n.textContent = err ?? 'Replay downloaded.'; return; }
        case 'continue': void this.continueLatest(); return;
        case 'survivor': if (this.hooks.survivor?.()) this.hide(); return;
        case 'mods': this.showMods(); return;
        default:
          if (action.startsWith('mod-')) void modAction(action, data).then((r) => { if (r) { this.hooks.modsChanged?.(); this.showMods(...r); } });
      }
    });
  }

  private card(html: string, wide = false): void {
    this.root.innerHTML = `<div class="menu-card${wide ? ' wide' : ''}">${html}</div>`;
    this.root.classList.add('open');
  }

  async showTitle(defaults?: { seed: number; map: MapKind }): Promise<void> {
    if (defaults) this.defaults = defaults;
    const saves = await listSaves();
    const latest = saves.filter((s) => s.savedAt > 0).sort((a, b) => b.savedAt - a.savedAt)[0];
    const mods = installedMods().filter((m) => m.enabled).length;
    this.card(`<h1>ZOMBIE CITY</h1><div class="dim">An isometric survival simulation. This is how you died.</div>
      <div class="menu-buttons">
        ${latest ? `<button class="primary" data-action="continue">Continue <span class="dim small">${esc(SLOT_NAMES[latest.slot])} · ${esc(latest.when)}</span></button>` : ''}
        <button class="${latest ? '' : 'primary'}" data-action="new">New game</button>
        <button data-action="tutorial">Tutorial & Audio Training</button>
        <button data-action="load-screen">Load game</button>
        <button data-action="settings">Settings</button>
        <button data-action="mods">Mods${mods ? ` <span class="dim small">${mods} enabled</span>` : ''}</button>
        <button data-action="records">Records</button>
      </div>`);
  }

  private async continueLatest(): Promise<void> {
    const saves = (await listSaves()).sort((a, b) => b.savedAt - a.savedAt);
    if (saves[0] && (await this.hooks.load(saves[0].slot))) this.hide();
  }

  showNewGame(): void {
    const modes = MODES.map((m, i) => `<label class="choice"><input type="radio" name="mode" value="${m.id}" ${i === 0 ? 'checked' : ''}>
      <b>${esc(m.name)}</b><span class="dim small">${esc(m.text)}</span></label>`).join('');
    const diffs = Object.values(DIFFICULTIES).map((d) => `<label class="choice"><input type="radio" name="diff" value="${d.id}" ${d.id === 'SURVIVOR' ? 'checked' : ''}>
      <b>${esc(d.name)}</b><span class="dim small">${esc(d.description)}</span></label>`).join('');
    const occ = OCCUPATIONS.map((o) => `<option value="${o.id}">${esc(o.name)} — ${esc(o.description)}</option>`).join('');
    const traits = TRAITS.map((t) => `<label class="trait"><input type="checkbox" value="${t.id}"> ${esc(t.name)} <span class="dim">${esc(t.description)}</span></label>`).join('');
    this.card(`<h2>New game</h2>
      <div class="choices">${modes}</div>
      <h3>Difficulty</h3><div class="choices three">${diffs}</div>
      <label class="choice inline"><input type="checkbox" id="m-living" checked> <b>Living world</b>
        <span class="dim small">Weather, cold nights, and the power and water shutting off after a few days.</span></label>
      <label>Occupation <select id="m-occ">${occ}</select></label>
      <div class="traits">${traits}</div>
      <details><summary class="dim">Advanced</summary><div class="row">
        <label>Map <select id="m-map"><option value="county">The county (huge, streamed)</option><option value="neighborhood">Classic neighbourhood</option><option value="test">Test house</option></select></label>
        <label>Seed <input id="m-seed" type="number" value="${this.defaults.seed}"></label></div>
        <div class="row">
          <label>Sprinters (%) <input id="m-sprinters" type="number" min="0" max="100" placeholder="Default"></label>
          <label>Starting Season <select id="m-season"><option value="">Default (Autumn)</option><option value="AUTUMN">Autumn</option><option value="WINTER">Winter</option><option value="SPRING">Spring</option><option value="SUMMER">Summer</option></select></label>
          <label>Power Off (day) <input id="m-power" type="number" min="-1" max="60" placeholder="Default"></label>
          <label>Water Off (day) <input id="m-water" type="number" min="-1" max="60" placeholder="Default"></label>
        </div></details>
      <div class="buttons"><button data-action="start" class="primary">Start</button><button data-action="title">Back</button></div>`, true);
    (this.root.querySelector('#m-map') as HTMLSelectElement).value = this.defaults.map;
  }

  private async importFile(): Promise<void> {
    const err = await importSaveFile('import');
    if (err === 'cancelled') return;
    if (err) { void this.showLoad(err); return; }
    if (await this.hooks.load('import')) this.hide();
    else void this.showLoad('The imported save is stored as "Imported file" but could not be started.');
  }

  async showLoad(error = ''): Promise<void> {
    const saves = await listSaves();
    const rows = saves.map((s) => `<div class="item"><span class="iname"><span class="itop"><b>${esc(SLOT_NAMES[s.slot])}</b> · ${esc(s.when)}</span>
      <span class="inote dim">${esc(s.mode.toLowerCase())} · ${esc(s.difficulty.toLowerCase())} · ${esc(s.map)}${s.objective ? ` · ${esc(s.objective)}` : ''}${s.savedAt ? ` · saved ${new Date(s.savedAt).toLocaleString()}` : ''}</span></span>
      <span class="ib"><button class="primary" data-action="load" data-slot="${s.slot}">Load</button><button data-action="export" data-slot="${s.slot}" title="Download as a .zcsave file">Export</button><button data-action="delete" data-slot="${s.slot}">Delete</button></span></div>`).join('');
    this.card(`<h2>Load game</h2>${error ? `<div class="warn">${esc(error)}</div>` : ''}${rows || '<div class="dim">No saves yet.</div>'}
      <div class="buttons"><button data-action="import" title="Load a .zcsave file from disk">Import save file…</button><button data-action="title">Back</button></div>`, true);
  }

  showSettings(): void {
    const draw = (): void => {
      this.card(`<h2>Settings</h2>${this.hooks.settings.render()}<div class="buttons"><button data-action="title">Back</button></div>`, true);
      this.hooks.settings.attach(this.root, draw);
    };
    draw();
  }

  showMods(note = '', errors: string[] = []): void {
    this.card(renderMods(note, errors), true);
  }

  private showRecords(): void {
    const recs = loadRecords();
    const rows = recs.map((r, i) => `<tr><td>${i + 1}</td><td>${fmtSurvived(r.survived)}</td><td>${r.kills}</td><td>${esc(r.difficulty.toLowerCase())}</td>
      <td>${esc(r.cause)}</td><td class="dim">${new Date(r.date).toLocaleDateString()}</td></tr>`).join('');
    this.card(`<h2>Sandbox records</h2>${recs.length ? `<table class="records"><tr><th>#</th><th>Survived</th><th>Kills</th><th>Difficulty</th><th>Fate</th><th></th></tr>${rows}</table>`
      : '<div class="dim">No runs yet. Every sandbox death is ranked here by how long you lasted.</div>'}<div class="buttons"><button data-action="title">Back</button></div>`, true);
  }

  showEnd(info: EndInfo): void {
    const rows = info.rows.map(([k, v]) => `<tr><td class="dim">${esc(k)}</td><td>${esc(v)}</td></tr>`).join('');
    const rank = info.rank > 0 ? `<div class="good">New record board entry: #${info.rank}</div>` : '';
    const recap = info.recap?.length ? `<h3>${info.won ? 'The last stretch' : 'What led to your death'}</h3>
      <ol style="list-style:none;margin:0;padding:0 0 0 10px;border-left:2px solid rgba(255,255,255,0.15);font-size:12px">${info.recap.map((e) =>
        `<li style="margin:3px 0 3px -12px;padding-left:8px;border-left:3px solid ${RECAP_COLORS[e.kind] ?? '#9ca3af'}"><span class="dim">${esc(e.when)}</span> · ${esc(e.text)}</li>`).join('')}</ol>` : '';
    this.card(`<h1 class="${info.won ? 'won' : ''}">${esc(info.title)}</h1><div>${esc(info.cause)}</div>${rank}
      <table class="records">${rows}</table>${recap}
      <div class="buttons">${info.canContinue && this.hooks.survivor ? '<button class="primary" data-action="survivor">Continue as a new survivor</button>' : ''}<button class="${info.canContinue ? '' : 'primary'}" data-action="new">New game</button><button data-action="load-screen">Load a save</button><button data-action="title">Main menu</button>
        ${this.hooks.replay ? '<button data-action="end-replay" title="Input replay of this run, for bug reports">Download replay</button>' : ''}</div><div class="end-note dim small"></div>`, true);
  }

  hide(): void {
    this.root.classList.remove('open');
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  private start(): void {
    const q = <T extends HTMLElement>(sel: string): T => this.root.querySelector(sel) as T;
    const radio = (name: string): string => (this.root.querySelector(`input[name="${name}"]:checked`) as HTMLInputElement | null)?.value ?? '';
    const traits = [...this.root.querySelectorAll<HTMLInputElement>('.trait input:checked')].map((i) => i.value);
    const mode = (radio('mode') || 'SANDBOX') as GameMode;
    const seed = mode === 'DAILY_CHALLENGE'
      ? dailyChallengeSeed(new Date().toISOString().slice(0, 10))
      : (Number(q<HTMLInputElement>('#m-seed')?.value) || 1);
    const sprVal = q<HTMLInputElement>('#m-sprinters')?.value;
    const ssnVal = (q<HTMLSelectElement>('#m-season')?.value || undefined) as any;
    const pwrVal = q<HTMLInputElement>('#m-power')?.value;
    const wtrVal = q<HTMLInputElement>('#m-water')?.value;
    const custom: CustomSandboxOptions | undefined = (sprVal || ssnVal || (pwrVal !== undefined && pwrVal !== '') || (wtrVal !== undefined && wtrVal !== '')) ? {
      sprinterRatio: sprVal ? Number(sprVal) / 100 : undefined,
      startingSeason: ssnVal,
      powerShutoffDay: pwrVal !== undefined && pwrVal !== '' ? Number(pwrVal) : undefined,
      waterShutoffDay: wtrVal !== undefined && wtrVal !== '' ? Number(wtrVal) : undefined,
    } : undefined;
    const opts: NewGameOptions = {
      seed,
      map: q<HTMLSelectElement>('#m-map').value as MapKind,
      occupation: q<HTMLSelectElement>('#m-occ').value,
      traits,
      mode,
      difficulty: (radio('diff') || 'SURVIVOR') as DifficultyId,
      livingWorld: q<HTMLInputElement>('#m-living').checked,
      custom,
    };
    // Show progress first: planning the county and generating the home sectors takes a moment.
    this.card(`<h2>${opts.map === 'county' ? 'Generating the county…' : 'Generating…'}</h2><div class="dim">Seed ${opts.seed}</div>`);
    setTimeout(() => { this.hooks.start(opts); this.hide(); }, 40);
  }
}

/** "3 days 4 h" from game seconds. */
export function fmtSurvived(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d} day${d > 1 ? 's' : ''} ${h} h` : h > 0 ? `${h} h ${m} min` : `${m} min`;
}
