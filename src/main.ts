import './style.css';
import { SIM_DT, getTimeOfDay } from './core/clock';
import { createGameState, type NewGameOptions } from './sim/spawn';
import { Simulation } from './sim/sim_loop';
import { nearestTalkableNpc } from './sim/ai/npc_trade';
import { campaignObjective } from './sim/campaign';
import type { MapKind } from './sim/game_state';
import { IsoRenderer } from './view/iso_renderer';
import { InputController } from './view/input';
import { HudOverlay } from './view/ui/hud_overlay';
import { BodyDiagramUi } from './view/ui/body_diagram_ui';
import { InventoryUi } from './view/ui/inventory_ui';
import { CharacterUi } from './view/ui/character_ui';
import { MenuUi } from './view/ui/menu_ui';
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
import { PhotoMode } from './view/photo_mode'; import { A11yLayer } from './view/a11y/a11y_layer'; import { HitStop } from './view/game_feel';
import type { ZombieType } from './data/zombies_registry';
import { loadPrefs, actionFor, keyName, type Prefs, type ActionId } from './view/prefs';
import type { SlotId } from './view/storage';
import { ReplayRecorder, type ReplayBase } from './sim/replay';
import { serializeGameState } from './sim/save_load';
import { saveSim, loadSim, endInfo, continueSurvivor } from './view/game_saves';
import { downloadReplay } from './view/save_files';
import { registerServiceWorker } from './view/pwa';
import { applyInstalledMods } from './view/mods_store';
import { activeStamps, modsMismatch } from './sim/mods';
import { t, i18nReport } from './i18n';

/** App entry point: fixed-step Sim -> View loop, input, UI, save slots and the menus. */

const MAX_STEPS_PER_FRAME = 8;
const SLEEP_TIME_SCALE = 40;
const SLEEP_STEPS_PER_FRAME = 120;
const UI_INTERVAL = 1 / 8;
const AUTOSAVE_HOUR = 6;

class Game {
  renderer = new IsoRenderer();
  audio = new SoundDirector(); hitStop = new HitStop();
  prefs: Prefs = loadPrefs();
  photo = new PhotoMode(this.renderer, () => this.prefs);
  settings = new SettingsForm(this.prefs, (p) => this.applyPrefs(p));
  sim: Simulation | null = null;
  input!: InputController; hud!: HudOverlay; body!: BodyDiagramUi; inv!: InventoryUi; placer!: PlacementMode;
  char!: CharacterUi; menu!: MenuUi; map!: WorldMapUi; pause!: PauseUi;
  journal!: JournalUi; hints!: HintsUi; tutorialRange!: TutorialRangeUi; guide!: CompendiumUi; ctxMenu!: ContextMenu; a11y!: A11yLayer;
  paused = false; private acc = 0; private uiTimer = 0; private mapRefresh = 0;
  private fps = 60; private endShown = false; private autosavedDay = 0;
  /** Input since the last new game / load / dawn autosave, for bug reports (pause menu, end screen). */
  replay: ReplayRecorder | null = null;

  async boot(): Promise<void> {
    applyInstalledMods(); // enabled mods register into the item / loot / recipe / zombie registries before any game exists
    const host = document.getElementById('game') as HTMLElement;
    const ui = document.getElementById('ui') as HTMLElement;
    await this.renderer.init(host);
    this.input = new InputController(this.renderer.app.canvas);
    const send = this.input.command.bind(this.input);
    this.hud = new HudOverlay(ui);
    this.body = new BodyDiagramUi(ui, send);
    this.inv = new InventoryUi(ui, send, (w) => this.placer.start(w), this.prefs);
    this.placer = new PlacementMode(this.input, send, () => this.inv.open || [this.body, this.char, this.map, this.journal, this.guide].some((p) => p.open), () => this.inv.close());
    this.char = new CharacterUi(ui, send);
    this.map = new WorldMapUi(ui, send);
    this.journal = new JournalUi(ui, () => this.guide.toggle());
    this.guide = new CompendiumUi(ui);
    this.hints = new HintsUi(ui, () => this.prefs); this.a11y = new A11yLayer(ui, this.renderer, () => this.sim, () => this.prefs);
    const replay = (): string | null => downloadReplay(this.sim, this.replay);
    this.pause = new PauseUi(ui, { save: (s) => this.saveTo(s), load: (s) => this.loadFrom(s), quit: () => this.quitToTitle(), settings: this.settings, replay });
    this.menu = new MenuUi(ui, { start: (o) => this.start(o), load: (s) => this.loadFrom(s), settings: this.settings, replay,
      survivor: () => { const ok = !!this.sim && continueSurvivor(this.sim); if (ok) this.endShown = false; return ok; },
      modsChanged: () => { if (this.sim?.state.gameOver) this.sim = null; } });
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
    applyInstalledMods();
    this.attach(new Simulation(createGameState(opts)), { kind: 'new', options: opts });
  }

  private attach(sim: Simulation, base?: ReplayBase): void {
    this.sim = sim;
    this.photo.exit();
    this.replay = new ReplayRecorder(base ?? { kind: 'save', json: serializeGameState(sim.state) });
    this.renderer.bind(sim);
    this.input.viewAngle = this.renderer.viewAngle;
    this.audio.viewAngle = this.renderer.viewAngle;
    this.audio.bind(sim); this.hitStop.attach(sim);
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
    return this.sim ? saveSim(this.sim, slot, quiet) : false;
  }

  async loadFrom(slot: SlotId): Promise<boolean> {
    applyInstalledMods();
    const sim = await loadSim(slot);
    if (typeof sim === 'string') { this.sim?.bus.emit('MESSAGE', { text: sim, tone: 'warn' }); return false; }
    this.attach(sim);
    this.menu.hide();
    this.pause.toggle(false);
    sim.bus.emit('MESSAGE', { text: t('saves.loaded'), tone: 'good' });
    const modWarning = modsMismatch(sim.state.mods, activeStamps());
    if (modWarning) sim.bus.emit('MESSAGE', { text: modWarning, tone: 'warn' });
    return true;
  }

  private rotateView(d: 1 | -1): void {
    this.renderer.rotate(d);
    this.input.viewAngle = this.renderer.viewAngle;
    this.audio.viewAngle = this.renderer.viewAngle;
    this.sim?.bus.emit('MESSAGE', { text: t('main.view', { angle: this.renderer.viewAngleName }), tone: 'info' });
  }

  private hotkey(code: string): boolean {
    if (this.settings.capturing) return this.settings.captureKey(code);
    if (this.menu.open) return false;
    if (!this.pause.open && this.photo.key(code, this.prefs.bindings.photo, this.sim)) return true;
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
      this.sim?.bus.emit('MESSAGE', { text: mode === 'clear' ? t('main.weatherOff') : t('main.weather', { mode: t(`main.weather.${mode}`) }), tone: 'info' });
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
        else this.sim?.bus.emit('MESSAGE', { text: t('main.nobody'), tone: 'info' });
        return true;
      }
      case 'debug': this.renderer.debug.enabled = !this.renderer.debug.enabled; return true;
      case 'quicksave': void this.saveTo('quick'); return true;
      case 'quickload': void this.loadFrom('quick'); return true;
      case 'pause': this.paused = !this.paused; return true;
      case 'mute': {
        this.prefs.muted = !this.prefs.muted;
        this.applyPrefs(this.prefs);
        this.sim?.bus.emit('MESSAGE', { text: this.prefs.muted ? t('main.muted') : t('main.soundOn'), tone: 'info' });
        return true;
      }
      case 'help': this.hud.showHelp = !this.hud.showHelp; return true;
      default: return this.inv.hotkey(code) || this.a11y.hotkey(code);
    }
  }

  private frame(dt: number): void {
    const sim = this.sim;
    this.fps = this.fps * 0.95 + (dt > 0 ? 1 / dt : 60) * 0.05;
    if (!sim) return;
    const running = !this.paused && !this.photo.active && !this.menu.open && !this.pause.open && !sim.state.gameOver;
    if (running) {
      const sleeping = sim.state.player.sleeping;
      this.acc += Math.min(dt, 0.25) * (sleeping ? SLEEP_TIME_SCALE : this.hitStop.scale(dt)); // hit-stop: hold the clock a few frames
      const cap = sleeping ? SLEEP_STEPS_PER_FRAME : MAX_STEPS_PER_FRAME;
      let steps = 0;
      while (this.acc >= SIM_DT && steps < cap) {
        const a = sim.state.player.actor;
        const m = this.input.mouseScreen;
        const curWorld = this.renderer.screenToWorldAt(m.x, m.y, a.pos.z);
        this.renderer.cursorWorld = curWorld;
        const intent = this.input.buildIntent(this.ctxMenu.aim(this.placer.aim(curWorld)));
        this.replay?.record(intent);
        sim.step(intent);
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
      this.replay = new ReplayRecorder({ kind: 'save', json: serializeGameState(sim.state) });
    }
  }

  private showEnd(sim: Simulation): void {
    this.endShown = true;
    this.menu.showEnd(endInfo(sim));
  }
}

const game = new Game();
(globalThis as unknown as { __zc: Game; __i18n?: typeof i18nReport }).__zc = game;
if (import.meta.env.DEV) (globalThis as unknown as { __i18n: typeof i18nReport }).__i18n = i18nReport; // dev: __i18n() lists missing keys
registerServiceWorker();
game.boot().catch((err) => {
  document.body.insertAdjacentHTML('beforeend', `<pre class="fatal">Failed to start: ${String(err)}</pre>`);
  throw err;
});
