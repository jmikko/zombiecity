import './style.css';
import { SIM_DT, getTimeOfDay, formatTime } from './core/clock';
import { createGameState, type NewGameOptions } from './sim/spawn';
import { Simulation } from './sim/sim_loop';
import { serializeGameState, deserializeGameState } from './sim/save_load';
import { nearestTalkableNpc } from './sim/ai/npc_trade';
import { campaignObjective } from './sim/campaign';
import { survivedSeconds } from './sim/stats';
import { difficultyOf } from './sim/settings';
import type { MapKind } from './sim/game_state';
import { IsoRenderer } from './view/iso_renderer';
import { InputController } from './view/input';
import { HudOverlay } from './view/ui/hud_overlay';
import { BodyDiagramUi } from './view/ui/body_diagram_ui';
import { InventoryUi } from './view/ui/inventory_ui';
import { CharacterUi } from './view/ui/character_ui';
import { MenuUi, fmtSurvived } from './view/ui/menu_ui';
import { WorldMapUi } from './view/ui/world_map_ui';
import { PauseUi } from './view/ui/pause_ui';
import { JournalUi } from './view/ui/journal_ui';
import { CompendiumUi } from './view/ui/compendium_ui';
import { HintsUi } from './view/ui/hints_ui';
import { SettingsForm } from './view/ui/settings_ui';
import { PlacementMode } from './view/placement_mode';
import { ContextMenu } from './view/ui/context_menu';
import { TutorialRangeUi } from './view/ui/tutorial_ui';
import { SoundDirector } from './view/audio/sound_director';
import type { ZombieType } from './data/zombies_registry';
import { loadPrefs, actionFor, keyName, type Prefs, type ActionId } from './view/prefs';
import { writeSave, readSave, addRecord, type SlotId } from './view/storage';

/** App entry point: fixed-step Sim -> View loop, input, UI, save slots and the menus. */

const MAX_STEPS_PER_FRAME = 8;
const SLEEP_TIME_SCALE = 40;
const SLEEP_STEPS_PER_FRAME = 120;
const UI_INTERVAL = 1 / 8;
const AUTOSAVE_HOUR = 6;

class Game {
  renderer = new IsoRenderer();
  audio = new SoundDirector();
  prefs: Prefs = loadPrefs();
  settings = new SettingsForm(this.prefs, (p) => this.applyPrefs(p));
  sim: Simulation | null = null;
  input!: InputController; hud!: HudOverlay; body!: BodyDiagramUi; inv!: InventoryUi; placer!: PlacementMode;
  char!: CharacterUi; menu!: MenuUi; map!: WorldMapUi; pause!: PauseUi;
  journal!: JournalUi; hints!: HintsUi; tutorialRange!: TutorialRangeUi; guide!: CompendiumUi; ctxMenu!: ContextMenu;
  paused = false; private acc = 0; private uiTimer = 0; private mapRefresh = 0;
  private fps = 60; private endShown = false; private autosavedDay = 0;

  async boot(): Promise<void> {
    const host = document.getElementById('game') as HTMLElement;
    const ui = document.getElementById('ui') as HTMLElement;
    await this.renderer.init(host);
    this.input = new InputController(this.renderer.app.canvas);
    const send = this.input.command.bind(this.input);
    this.hud = new HudOverlay(ui);
    this.body = new BodyDiagramUi(ui, send);
    this.inv = new InventoryUi(ui, send, (w) => this.placer.start(w));
    this.placer = new PlacementMode(this.input, send, () => this.inv.open || [this.body, this.char, this.map, this.journal, this.guide].some((p) => p.open), () => this.inv.close());
    this.char = new CharacterUi(ui);
    this.map = new WorldMapUi(ui, send);
    this.journal = new JournalUi(ui, () => this.guide.toggle());
    this.guide = new CompendiumUi(ui);
    this.hints = new HintsUi(ui, () => this.prefs);
    this.pause = new PauseUi(ui, { save: (s) => this.saveTo(s), load: (s) => this.loadFrom(s), quit: () => this.quitToTitle(), settings: this.settings });
    this.menu = new MenuUi(ui, { start: (o) => this.start(o), load: (s) => this.loadFrom(s), settings: this.settings });
    this.tutorialRange = new TutorialRangeUi(ui, send, (t, off) => this.playTutorialVoice(t, off), () => this.quitToTitle(), () => { this.body.toggle(true); send({ type: 'INSPECT_HEALTH' }); }, () => this.map.toggle(true), (w) => this.placer.start(w));
    this.ctxMenu = new ContextMenu(ui, { input: this.input, renderer: this.renderer, sim: () => this.sim, bindings: () => this.prefs.bindings, openTrade: (id) => this.inv.showTrade(id), blocked: () => this.menu.open || this.pause.open || this.settings.capturing || this.placer.what !== null }); this.input.onHotkey = (code) => this.ctxMenu.key(code) || this.hotkey(code);
    for (const ev of ['keydown', 'mousedown']) window.addEventListener(ev, () => this.audio.unlock());
    this.applyPrefs(this.prefs);
    this.input.onWheel = (d) => { this.renderer.zoom = Math.round(Math.max(0.5, Math.min(2.2, this.renderer.zoom * (d > 0 ? 0.9 : 1.1))) * 16) / 16; }; // 1/16 steps: tile edges land on whole pixels
    this.renderer.app.ticker.add((t) => this.frame(t.deltaMS / 1000));
    const params = new URLSearchParams(location.search);
    const seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e6);
    const mp = params.get('map');
    const map: MapKind = mp === 'test' || mp === 'neighborhood' || mp === 'tutorial' ? mp : 'county';
    const mode = params.get('mode') === 'campaign' ? 'CAMPAIGN' : 'SANDBOX';
    if (params.has('autostart')) this.start({ seed, map, mode, occupation: params.get('occupation') ?? 'unemployed', traits: params.get('traits')?.split(',').filter(Boolean) ?? [], livingWorld: params.get('living') !== '0' });
    else void this.menu.showTitle({ seed, map });
  }

  private applyPrefs(p: Prefs): void {
    this.input.bindings = p.bindings;
    this.input.viewAngle = this.renderer.viewAngle;
    this.audio.viewAngle = this.renderer.viewAngle;
    this.audio.spatialOrientation = p.spatialOrientation ?? 'screen';
    this.hud.key = (a) => keyName(p.bindings[a as ActionId] ?? a);
    this.audio.engine.setVolume(p.master);
    this.audio.engine.setMuted(p.muted);
    this.audio.sfxLevel = p.sfx;
    this.audio.ambienceLevel = p.ambience;
    this.audio.musicLevel = p.music;
  }

  start(opts: NewGameOptions): void {
    this.attach(new Simulation(createGameState(opts)));
  }

  private attach(sim: Simulation): void {
    this.sim = sim;
    this.renderer.bind(sim);
    this.input.viewAngle = this.renderer.viewAngle;
    this.audio.viewAngle = this.renderer.viewAngle;
    this.audio.bind(sim);
    this.inv.close();
    this.endShown = false;
    this.paused = false;
    this.autosavedDay = getTimeOfDay(sim.state.clock).day;
    this.inv.bind(sim);
    sim.bus.on('CAMPAIGN', (e) => { if (e.step !== 'WON' && e.step !== 'FAILED') void this.saveTo('auto', true); });
    if (sim.state.mapKind === 'tutorial') this.tutorialRange.show();
    else this.tutorialRange.hide();
    this.acc = 0;
  }

  private quitToTitle(): void {
    if (this.sim && !this.sim.state.gameOver) void this.saveTo('auto', true);
    this.sim = null;
    this.tutorialRange.hide();
    for (const p of [this.body, this.char, this.map, this.journal, this.guide]) p.toggle(false);
    this.inv.close();
    void this.menu.showTitle();
  }

  private playTutorialVoice(type: ZombieType, offset: { x: number; y: number }): void {
    const a = this.sim?.state.player.actor;
    if (a) this.audio.playDirectVoice(type, { x: a.pos.x + offset.x, y: a.pos.y + offset.y, z: a.pos.z });
  }

  async saveTo(slot: SlotId, quiet = false): Promise<boolean> {
    const sim = this.sim;
    if (!sim || sim.state.gameOver) return false;
    const s = sim.state;
    const json = serializeGameState(s);
    const ok = await writeSave({
      slot, savedAt: Date.now(), mode: s.settings.mode, difficulty: s.settings.difficulty, map: s.mapKind,
      when: formatTime(s.clock), objective: campaignObjective(s)?.title ?? '', size: json.length,
    }, json);
    if (!quiet || !ok) sim.bus.emit('MESSAGE', { text: ok ? (slot === 'auto' ? 'Autosaved.' : 'Game saved.') : 'Save failed (storage full or blocked).', tone: ok ? 'good' : 'danger' });
    return ok;
  }

  async loadFrom(slot: SlotId): Promise<boolean> {
    const json = await readSave(slot);
    if (!json) { this.sim?.bus.emit('MESSAGE', { text: 'No save in that slot.', tone: 'warn' }); return false; }
    try {
      this.attach(new Simulation(deserializeGameState(json)));
    } catch (err) {
      this.sim?.bus.emit('MESSAGE', { text: `Could not load: ${String(err)}`, tone: 'danger' });
      return false;
    }
    this.menu.hide();
    this.pause.toggle(false);
    this.sim?.bus.emit('MESSAGE', { text: 'Game loaded.', tone: 'good' });
    return true;
  }

  private rotateView(d: 1 | -1): void {
    this.renderer.rotate(d);
    this.input.viewAngle = this.renderer.viewAngle;
    this.audio.viewAngle = this.renderer.viewAngle;
    this.sim?.bus.emit('MESSAGE', { text: `View: ${this.renderer.viewAngleName}`, tone: 'info' });
  }

  private hotkey(code: string): boolean {
    if (this.settings.capturing) return this.settings.captureKey(code);
    if (this.menu.open) return false;
    if (code === 'Escape') {
      if (this.placer.cancel()) return true;
      const panels = [this.body, this.char, this.map, this.journal, this.guide];
      if (panels.some((p) => p.open) || this.inv.open) { for (const p of panels) p.toggle(false); this.inv.close(); }
      else this.pause.toggle();
      return true;
    }
    if (this.pause.open) return true;
    if (code === 'F4') {
      const mode = this.renderer.weather.cycle();
      this.sim?.bus.emit('MESSAGE', { text: mode === 'clear' ? 'Weather preview off (F4).' : `Weather preview: ${mode} (F4).`, tone: 'info' });
      return true;
    }
    if (code === this.prefs.bindings.rotateLeft || code === 'KeyQ') { this.rotateView(-1); return true; }
    if (code === this.prefs.bindings.rotateRight || code === 'KeyE') { this.rotateView(1); return true; }
    switch (actionFor(this.prefs, code)) {
      case 'health': this.body.toggle(); if (this.body.open) this.input.command({ type: 'INSPECT_HEALTH' }); return true;
      case 'inventory': if (this.inv.open) this.inv.close(); else this.inv.show(null); return true;
      case 'character': this.char.toggle(); return true;
      case 'map': this.map.toggle(); this.mapRefresh = 0; return true;
      case 'journal': this.journal.toggle(); return true;
      case 'guide': this.guide.toggle(); return true;
      case 'trade': {
        const npc = this.sim && nearestTalkableNpc(this.sim.state);
        if (npc) this.inv.showTrade(npc.actor.id);
        else this.sim?.bus.emit('MESSAGE', { text: 'Nobody to talk to nearby.', tone: 'info' });
        return true;
      }
      case 'debug': this.renderer.debug.enabled = !this.renderer.debug.enabled; return true;
      case 'quicksave': void this.saveTo('quick'); return true;
      case 'quickload': void this.loadFrom('quick'); return true;
      case 'pause': this.paused = !this.paused; return true;
      case 'mute': {
        this.prefs.muted = !this.prefs.muted;
        this.applyPrefs(this.prefs);
        this.sim?.bus.emit('MESSAGE', { text: this.prefs.muted ? 'Sound muted.' : 'Sound on.', tone: 'info' });
        return true;
      }
      case 'help': this.hud.showHelp = !this.hud.showHelp; return true;
      default: return false;
    }
  }

  private frame(dt: number): void {
    const sim = this.sim;
    this.fps = this.fps * 0.95 + (dt > 0 ? 1 / dt : 60) * 0.05;
    if (!sim) return;
    const running = !this.paused && !this.menu.open && !this.pause.open && !sim.state.gameOver;
    if (running) {
      const sleeping = sim.state.player.sleeping;
      this.acc += Math.min(dt, 0.25) * (sleeping ? SLEEP_TIME_SCALE : 1);
      const cap = sleeping ? SLEEP_STEPS_PER_FRAME : MAX_STEPS_PER_FRAME;
      let steps = 0;
      while (this.acc >= SIM_DT && steps < cap) {
        const a = sim.state.player.actor;
        const m = this.input.mouseScreen;
        const curWorld = this.renderer.screenToWorldAt(m.x, m.y, a.pos.z);
        this.renderer.cursorWorld = curWorld;
        sim.step(this.input.buildIntent(this.ctxMenu.aim(this.placer.aim(curWorld))));
        this.acc -= SIM_DT;
        steps++;
      }
      if (steps === cap) this.acc = 0;
      this.maybeAutosave(sim);
      this.placer.update(sim, this.renderer.cursorWorld);
    } else {
      this.input.clearLatched();
    }
    this.renderer.placing = this.placer.view;
    this.hud.placingHint = this.placer.hint;
    this.renderer.render(sim, dt);
    this.audio.update(dt);
    this.uiTimer -= dt;
    if (this.uiTimer <= 0) {
      this.uiTimer = UI_INTERVAL;
      const debug = this.renderer.debug.enabled;
      this.hud.update(sim, { debug, renderer: this.renderer.rendererName, fps: this.fps, paused: this.paused, viewAngleName: this.renderer.viewAngleName, perf: debug ? this.renderer.perfLine() : undefined });
      this.body.update(sim);
      this.inv.update(sim);
      this.char.update(sim);
      this.journal.update(sim);
      this.hints.update(sim, UI_INTERVAL);
      this.tutorialRange.update(sim);
      this.ctxMenu.update(sim);
      this.mapRefresh -= UI_INTERVAL;
      const obj = campaignObjective(sim.state);
      this.map.markers = obj?.marker ? [{ ...obj.marker, label: obj.title, color: '#e8c050' }] : [];
      this.map.update(sim, this.mapRefresh <= 0);
      if (this.mapRefresh <= 0) this.mapRefresh = 2;
      if (sim.state.gameOver && !this.endShown) this.showEnd(sim);
    }
  }

  private maybeAutosave(sim: Simulation): void {
    const t = getTimeOfDay(sim.state.clock);
    if (t.day > this.autosavedDay && t.hour >= AUTOSAVE_HOUR && !sim.state.player.sleeping) {
      this.autosavedDay = t.day;
      void this.saveTo('auto', true);
    }
  }

  private showEnd(sim: Simulation): void {
    this.endShown = true;
    const s = sim.state;
    const won = s.campaign?.step === 'WON';
    const survived = survivedSeconds(s);
    const st = s.stats;
    const rank = !won && s.settings.mode === 'SANDBOX'
      ? addRecord({ survived, day: getTimeOfDay(s.clock).day, kills: st.kills, cause: s.gameOver ?? '', difficulty: s.settings.difficulty, date: Date.now() })
      : 0;
    this.menu.showEnd({
      won,
      title: won ? 'EVACUATED' : 'YOU DIED',
      cause: won ? 'You reached the last flight out of the county.' : s.gameOver ?? '',
      rank,
      rows: [
        ['Survived', fmtSurvived(survived)], ['Until', formatTime(s.clock)], ['Zombies killed', String(st.kills)],
        ['Distance walked', `${(st.distance / 1000).toFixed(2)} km`], ['Containers searched', String(st.containersSearched)],
        ['Wounds taken', `${st.wounds} (${st.bites} bites)`], ['Mode', `${s.settings.mode.toLowerCase()} · ${difficultyOf(s.settings).name}`],
      ],
    });
  }
}

const game = new Game();
(globalThis as unknown as { __zc: Game }).__zc = game;
game.boot().catch((err) => {
  document.body.insertAdjacentHTML('beforeend', `<pre class="fatal">Failed to start: ${String(err)}</pre>`);
  throw err;
});
